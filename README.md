# @logalitech/mcp-integration-suite

MCP server for SAP Integration Suite (Cloud Integration): explore integration packages and iFlows and inspect message processing logs.

Part of the Logali Tech SAP MCP suite.

## What it does

This server exposes a focused, read-only set of Cloud Integration operations to any Model Context Protocol client. It talks to the public Cloud Integration OData API (v1) of an Integration Suite tenant and lets an assistant browse integration packages, list the integration flows inside them, read a single iFlow's metadata, review the deployment status of runtime artifacts, and inspect message processing logs (including the error text of failed runs). It targets the SAP Integration Suite (Cloud Integration, formerly CPI) domain. No tool deploys or mutates tenant state in this version.

## Tools

| Tool                      | Description                                                                                          | Read/Write |
| ------------------------- | -------------------------------------------------------------------------------------------------- | ---------- |
| `list_packages`           | List integration packages in the tenant (Id, Name, Version, Vendor).                                | Read       |
| `list_iflows`             | List the integration flows inside a package (Id, Name, Version).                                     | Read       |
| `get_iflow`               | Return the metadata of a single integration flow by Id and version (default `active`).              | Read       |
| `list_deployed_artifacts` | List integration runtime artifacts with their deployment status (Id, Name, Status, Version).         | Read       |
| `list_message_logs`       | List recent message processing logs with optional status, look back window and result limit.         | Read       |
| `get_message_log`         | Fetch one message processing log by MessageGuid, including error text when the run is FAILED.        | Read       |

## Installation

Run directly with npx:

```bash
npx @logalitech/mcp-integration-suite
```

Or from source:

```bash
git clone https://github.com/logalitech/logali-mcp-integration-suite.git
cd logali-mcp-integration-suite
npm install
npm run build
node dist/index.js
```

## Configuration

All configuration is provided through environment variables. Credentials are read from the environment and never written to disk. `CPI_BASE_URL` is always required. Exactly one authentication mode must be fully configured: OAuth2 client credentials or HTTP Basic.

| Variable                 | Required | Description                                                                                   | Default |
| ------------------------ | -------- | --------------------------------------------------------------------------------------------- | ------- |
| `CPI_BASE_URL`           | Yes      | Cloud Integration OData API base URL, ending in `/api/v1`.                                     | -       |
| `CPI_TOKEN_URL`          | OAuth    | OAuth2 token endpoint of the service key (client credentials grant).                          | -       |
| `CPI_CLIENT_ID`          | OAuth    | OAuth2 client id.                                                                             | -       |
| `CPI_CLIENT_SECRET`      | OAuth    | OAuth2 client secret.                                                                         | -       |
| `CPI_USERNAME`           | Basic    | User for HTTP Basic authentication.                                                          | -       |
| `CPI_PASSWORD`           | Basic    | Password for HTTP Basic authentication.                                                      | -       |
| `CPI_ALLOW_INSECURE_TLS` | No       | Allow untrusted or self-signed TLS certificates. Use only for trusted dev tenants.           | `false` |
| `CPI_TIMEOUT_MS`         | No       | HTTP request timeout in milliseconds.                                                         | `30000` |

Provide either all of `CPI_TOKEN_URL`, `CPI_CLIENT_ID` and `CPI_CLIENT_SECRET` (OAuth2), or both `CPI_USERNAME` and `CPI_PASSWORD` (Basic). Setting both modes, or only part of one mode, produces an actionable error from the tools rather than a crash. See `.env.example` for a template.

### Authentication modes

- OAuth2 client credentials: the server fetches a bearer token from `CPI_TOKEN_URL` using the client id and secret, caches it, and refreshes it automatically shortly before expiry. This is the usual choice when binding a Process Integration Runtime service instance and using its service key.
- HTTP Basic: the server sends `CPI_USERNAME` and `CPI_PASSWORD` on each request. Useful for tenants or technical users configured for basic access.

### Required tenant role

The technical user, service key or client used by this server must be authorized to read the Cloud Integration OData API. Assign the standard role that grants read access to the integration content and monitoring OData services, commonly delivered as `MonitoringDataRead` (read access to message processing logs and runtime artifacts). For listing and reading design time content (packages and iFlows), the user additionally needs read access to the design time OData services. Grant these through the corresponding role collection on the Integration Suite subaccount.

## Usage

Add the server to your MCP client configuration. Example for a client that reads a JSON config (Cursor, VS Code MCP, or any compatible desktop client), using OAuth2:

```json
{
  "mcpServers": {
    "logali-mcp-integration-suite": {
      "command": "npx",
      "args": ["-y", "@logalitech/mcp-integration-suite"],
      "env": {
        "CPI_BASE_URL": "https://tenant.it-cpi001.cfapps.eu10-001.hana.ondemand.com/api/v1",
        "CPI_TOKEN_URL": "https://tenant.authentication.eu10.hana.ondemand.com/oauth/token",
        "CPI_CLIENT_ID": "your-client-id",
        "CPI_CLIENT_SECRET": "your-client-secret"
      }
    }
  }
}
```

Using HTTP Basic instead:

```json
{
  "mcpServers": {
    "logali-mcp-integration-suite": {
      "command": "npx",
      "args": ["-y", "@logalitech/mcp-integration-suite"],
      "env": {
        "CPI_BASE_URL": "https://tenant.it-cpi001.cfapps.eu10-001.hana.ondemand.com/api/v1",
        "CPI_USERNAME": "your-user",
        "CPI_PASSWORD": "your-password"
      }
    }
  }
}
```

## Development

```bash
npm install       # install dependencies
npm run build     # compile TypeScript to dist/
npm test          # run unit tests
npm run lint      # check formatting with prettier
npm run format    # apply prettier formatting
```

Project layout:

```
src/
  index.ts          bootstrap, starts the stdio transport
  server.ts         builds the McpServer and registers tools
  config.ts         environment parsing, validation and auth mode resolution (zod)
  client.ts         CPI OData client, OAuth token caching and error handling
  odata.ts          pure OData helpers: filter builder and envelope unwrapping
  types.ts          shared types
  tools/            one file per tool group (artifacts, logs)
test/
  config.test.ts    unit tests for configuration and auth resolution
  odata.test.ts     unit tests for the OData filter builder and envelope unwrapping
```

## Security note

Credentials are read from environment variables only and are never logged or persisted. The server is read-only: no tool deploys, undeploys or otherwise mutates tenant state in this version. OAuth tokens are cached in memory only and refreshed shortly before expiry. If configuration is missing, incomplete or ambiguous, the server still starts and each tool returns an actionable error naming the variables to set, so no secrets are required at import time. `CPI_ALLOW_INSECURE_TLS` relaxes certificate validation only on this client's HTTPS requests (via a scoped dispatcher) and should be used exclusively against trusted development tenants.

## Notes on implementation

This is an original, clean-room implementation authored by Logali Tech. It uses the published Cloud Integration OData API (v1) documented by SAP; all server, client, tool and configuration code in this repository is original.

## License

MIT. Copyright (c) 2026 Logali Tech LLC.
