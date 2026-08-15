import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseConfig } from "./config.js";
import { createToolContext } from "./client.js";
import { registerArtifactTools } from "./tools/artifacts.js";
import { registerLogTools } from "./tools/logs.js";

function readVersion(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(here, "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

/**
 * Build the MCP server, parse configuration and register all tools.
 *
 * Configuration and authentication problems do not crash the server: the tools
 * return actionable errors telling the user which environment variables to set.
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "logali-mcp-integration-suite",
    version: readVersion(),
  });

  const parsed = parseConfig();
  const ctx = createToolContext(parsed.config, parsed.error);

  registerArtifactTools(server, ctx);
  registerLogTools(server, ctx);

  return server;
}
