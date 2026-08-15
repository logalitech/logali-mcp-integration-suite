import { Agent } from "undici";
import type { Auth, Config } from "./config.js";
import { resolveAuth } from "./config.js";
import type { ToolContext } from "./types.js";

/**
 * Error raised when a tool is invoked but configuration is missing or invalid.
 * Tools translate this into a friendly MCP error response.
 */
export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

/**
 * Error raised when the CPI OData API returns a non 2xx response. Carries the
 * HTTP status and any error body text so tools can surface a precise message.
 */
export class CpiHttpError extends Error {
  readonly status: number;
  readonly bodyText: string;

  constructor(status: number, statusText: string, bodyText: string, url: string) {
    const detail = bodyText ? ` Response: ${truncate(bodyText, 2000)}` : "";
    super(`CPI request to ${url} failed with HTTP ${status} ${statusText}.${detail}`);
    this.name = "CpiHttpError";
    this.status = status;
    this.bodyText = bodyText;
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)} ...` : text;
}

/** A cached OAuth2 bearer token with its absolute expiry timestamp. */
interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

/**
 * Client for the Cloud Integration public OData API. Handles authentication
 * (OAuth2 client credentials with token caching, or HTTP Basic), JSON content
 * negotiation and robust error reporting.
 */
export class CpiClient {
  private readonly baseUrl: string;
  private readonly auth: Auth;
  private readonly timeoutMs: number;
  private readonly dispatcher?: Agent;
  private token?: CachedToken;
  private tokenPromise?: Promise<string>;

  constructor(config: Config, auth: Auth) {
    this.baseUrl = config.CPI_BASE_URL.replace(/\/+$/, "");
    this.auth = auth;
    this.timeoutMs = config.CPI_TIMEOUT_MS;
    if (config.CPI_ALLOW_INSECURE_TLS) {
      // Scope insecure TLS to this client's dispatcher rather than mutating
      // global Node TLS state (NODE_TLS_REJECT_UNAUTHORIZED).
      this.dispatcher = new Agent({ connect: { rejectUnauthorized: false } });
    }
  }

  /**
   * Perform an authenticated GET against a path relative to the API base
   * (for example "/IntegrationPackages") and parse the JSON response.
   */
  async getJson(path: string): Promise<unknown> {
    const url = this.baseUrl + (path.startsWith("/") ? path : `/${path}`);
    const res = await this.fetch(url, { accept: "application/json" });
    const text = await res.text();
    if (!res.ok) {
      throw new CpiHttpError(res.status, res.statusText, text, url);
    }
    if (text.trim() === "") return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(`CPI returned a non JSON response from ${url}: ${truncate(text, 500)}`);
    }
  }

  /**
   * Perform an authenticated GET returning the raw response text. Used for
   * value endpoints such as ErrorInformation/$value that return plain text.
   */
  async getText(path: string, accept = "text/plain"): Promise<string> {
    const url = this.baseUrl + (path.startsWith("/") ? path : `/${path}`);
    const res = await this.fetch(url, { accept });
    const text = await res.text();
    if (!res.ok) {
      throw new CpiHttpError(res.status, res.statusText, text, url);
    }
    return text;
  }

  private async fetch(url: string, opts: { accept: string }): Promise<Response> {
    const headers: Record<string, string> = { Accept: opts.accept };
    await this.applyAuth(headers);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const init: RequestInit & { dispatcher?: Agent } = {
        method: "GET",
        headers,
        signal: controller.signal,
      };
      if (this.dispatcher) init.dispatcher = this.dispatcher;
      return await fetch(url, init);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`CPI request to ${url} timed out after ${this.timeoutMs} ms.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private async applyAuth(headers: Record<string, string>): Promise<void> {
    if (this.auth.kind === "basic") {
      const encoded = Buffer.from(`${this.auth.username}:${this.auth.password}`).toString("base64");
      headers.Authorization = `Basic ${encoded}`;
      return;
    }
    const token = await this.getToken();
    headers.Authorization = `Bearer ${token}`;
  }

  /**
   * Return a valid OAuth2 access token, fetching a new one when the cache is
   * empty or close to expiry. Concurrent callers share a single in flight
   * request.
   */
  private async getToken(): Promise<string> {
    if (this.auth.kind !== "oauth") {
      throw new Error("getToken called without OAuth configuration.");
    }
    const now = Date.now();
    if (this.token && this.token.expiresAtMs - 30000 > now) {
      return this.token.accessToken;
    }
    if (!this.tokenPromise) {
      this.tokenPromise = this.fetchToken().finally(() => {
        this.tokenPromise = undefined;
      });
    }
    return this.tokenPromise;
  }

  private async fetchToken(): Promise<string> {
    if (this.auth.kind !== "oauth") {
      throw new Error("fetchToken called without OAuth configuration.");
    }
    const { tokenUrl, clientId, clientSecret } = this.auth;
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const init: RequestInit & { dispatcher?: Agent } = {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: "grant_type=client_credentials",
        signal: controller.signal,
      };
      if (this.dispatcher) init.dispatcher = this.dispatcher;

      const res = await fetch(tokenUrl, init);
      const text = await res.text();
      if (!res.ok) {
        throw new CpiHttpError(res.status, res.statusText, text, tokenUrl);
      }
      const parsed = JSON.parse(text) as { access_token?: string; expires_in?: number };
      if (!parsed.access_token) {
        throw new Error(`Token endpoint ${tokenUrl} did not return an access_token.`);
      }
      const expiresInMs = (parsed.expires_in ?? 3600) * 1000;
      this.token = {
        accessToken: parsed.access_token,
        expiresAtMs: Date.now() + expiresInMs,
      };
      return parsed.access_token;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Token request to ${tokenUrl} timed out after ${this.timeoutMs} ms.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Build a ToolContext that lazily constructs a CpiClient on first use.
 *
 * Configuration and authentication problems are surfaced to tools as a
 * ConfigurationError with an actionable message rather than crashing the server.
 */
export function createToolContext(config?: Config, configError?: string): ToolContext {
  let client: CpiClient | undefined;
  let authError: string | undefined;

  if (config) {
    const authResult = resolveAuth(config);
    if (authResult.ok && authResult.auth) {
      client = new CpiClient(config, authResult.auth);
    } else {
      authError = authResult.error;
    }
  }

  const getClient = async (): Promise<CpiClient> => {
    if (client) return client;
    throw new ConfigurationError(
      authError ??
        configError ??
        "Configuration is missing. Set CPI_BASE_URL and one authentication mode.",
    );
  };

  return { config, configError: configError ?? authError, getClient };
}

/**
 * Turn any thrown value into a concise, human readable message. CPI HTTP errors
 * already carry status and body detail in their message.
 */
export function describeError(err: unknown): string {
  if (err instanceof ConfigurationError) return err.message;
  if (err instanceof CpiHttpError) return err.message;
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}
