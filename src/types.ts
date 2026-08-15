import type { CpiClient } from "./client.js";
import type { Config } from "./config.js";

/**
 * Shared context passed to every tool registration function.
 *
 * `getClient` lazily builds a CpiClient the first time a tool needs it, reusing
 * the same instance (and its cached OAuth token) afterwards. `config` holds the
 * validated environment. `configError` is set when configuration or auth
 * resolution failed, so tools can return an actionable message instead of
 * crashing.
 */
export interface ToolContext {
  config?: Config;
  configError?: string;
  getClient: () => Promise<CpiClient>;
}
