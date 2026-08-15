# Changelog

All notable changes to this project are documented here.
The format is based on Keep a Changelog and this project adheres to semantic versioning.

## [0.1.0] - 2026-08-15

### Added
- Initial release of the SAP Integration Suite (Cloud Integration) MCP server.
- Read-only tools: `list_packages`, `list_iflows`, `get_iflow`,
  `list_deployed_artifacts`, `list_message_logs`, `get_message_log`.
- Dual authentication: OAuth2 client credentials with token caching and refresh,
  or HTTP Basic. Exactly one mode must be configured.
- Configuration via `CPI_BASE_URL`, `CPI_TOKEN_URL`, `CPI_CLIENT_ID`,
  `CPI_CLIENT_SECRET`, `CPI_USERNAME`, `CPI_PASSWORD`, `CPI_ALLOW_INSECURE_TLS`
  and `CPI_TIMEOUT_MS`.
