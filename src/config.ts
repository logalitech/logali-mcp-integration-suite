import { z } from "zod";

/**
 * Environment variable schema for the SAP Integration Suite (Cloud Integration)
 * MCP server.
 *
 * Credentials are read from the process environment. Nothing is written to disk.
 * Two authentication modes are supported and exactly one must be fully
 * configured: OAuth2 client credentials or HTTP Basic. See .env.example and the
 * README for a full description of each variable.
 */
const booleanFromEnv = z
  .string()
  .optional()
  .transform((value) => {
    if (value === undefined) return false;
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  });

const numberFromEnv = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined || value.trim() === "") return fallback;
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    });

/**
 * Raw environment schema. Only CPI_BASE_URL is strictly required at this level.
 * Auth mode consistency is validated separately in resolveAuth so that a partial
 * or ambiguous configuration produces a precise, actionable message.
 */
export const configSchema = z.object({
  CPI_BASE_URL: z
    .string()
    .min(1, "CPI_BASE_URL is required (the API base ending in /api/v1)")
    .url("CPI_BASE_URL must be a valid URL ending in /api/v1"),
  CPI_TOKEN_URL: z.string().optional(),
  CPI_CLIENT_ID: z.string().optional(),
  CPI_CLIENT_SECRET: z.string().optional(),
  CPI_USERNAME: z.string().optional(),
  CPI_PASSWORD: z.string().optional(),
  CPI_ALLOW_INSECURE_TLS: booleanFromEnv,
  CPI_TIMEOUT_MS: numberFromEnv(30000),
});

export type Config = z.infer<typeof configSchema>;

export interface OAuthAuth {
  kind: "oauth";
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
}

export interface BasicAuth {
  kind: "basic";
  username: string;
  password: string;
}

export type Auth = OAuthAuth | BasicAuth;

export interface AuthResult {
  ok: boolean;
  auth?: Auth;
  error?: string;
}

export interface ConfigResult {
  ok: boolean;
  config?: Config;
  error?: string;
}

/**
 * Parse and validate configuration from a raw environment record.
 *
 * This is a pure function: it never reads global state and never throws.
 * On failure it returns an actionable message listing the offending variables,
 * so the server can start and surface the problem through tool responses.
 */
export function parseConfig(env: NodeJS.ProcessEnv = process.env): ConfigResult {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => {
        const path = issue.path.join(".");
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join("; ");
    return {
      ok: false,
      error: `Invalid or missing configuration. ${issues}. Set the required CPI_* environment variables.`,
    };
  }
  return { ok: true, config: result.data };
}

/**
 * Determine which authentication mode is configured and validate that exactly
 * one is fully provided. Pure function: no side effects, never throws.
 *
 * OAuth2 client credentials requires CPI_TOKEN_URL, CPI_CLIENT_ID and
 * CPI_CLIENT_SECRET. Basic requires CPI_USERNAME and CPI_PASSWORD.
 */
export function resolveAuth(config: Config): AuthResult {
  const hasOAuthField = Boolean(
    config.CPI_TOKEN_URL || config.CPI_CLIENT_ID || config.CPI_CLIENT_SECRET,
  );
  const hasBasicField = Boolean(config.CPI_USERNAME || config.CPI_PASSWORD);

  const oauthComplete = Boolean(
    config.CPI_TOKEN_URL && config.CPI_CLIENT_ID && config.CPI_CLIENT_SECRET,
  );
  const basicComplete = Boolean(config.CPI_USERNAME && config.CPI_PASSWORD);

  if (oauthComplete && basicComplete) {
    return {
      ok: false,
      error:
        "Ambiguous authentication: both OAuth2 (CPI_TOKEN_URL, CPI_CLIENT_ID, CPI_CLIENT_SECRET) and Basic (CPI_USERNAME, CPI_PASSWORD) are set. Configure exactly one mode.",
    };
  }

  if (oauthComplete) {
    return {
      ok: true,
      auth: {
        kind: "oauth",
        tokenUrl: config.CPI_TOKEN_URL as string,
        clientId: config.CPI_CLIENT_ID as string,
        clientSecret: config.CPI_CLIENT_SECRET as string,
      },
    };
  }

  if (basicComplete) {
    return {
      ok: true,
      auth: {
        kind: "basic",
        username: config.CPI_USERNAME as string,
        password: config.CPI_PASSWORD as string,
      },
    };
  }

  if (hasOAuthField) {
    return {
      ok: false,
      error:
        "Incomplete OAuth2 configuration. Set all of CPI_TOKEN_URL, CPI_CLIENT_ID and CPI_CLIENT_SECRET, or use Basic auth with CPI_USERNAME and CPI_PASSWORD.",
    };
  }

  if (hasBasicField) {
    return {
      ok: false,
      error:
        "Incomplete Basic configuration. Set both CPI_USERNAME and CPI_PASSWORD, or use OAuth2 with CPI_TOKEN_URL, CPI_CLIENT_ID and CPI_CLIENT_SECRET.",
    };
  }

  return {
    ok: false,
    error:
      "No authentication configured. Set OAuth2 (CPI_TOKEN_URL, CPI_CLIENT_ID, CPI_CLIENT_SECRET) or Basic (CPI_USERNAME, CPI_PASSWORD).",
  };
}
