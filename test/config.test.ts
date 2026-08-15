import { test } from "node:test";
import assert from "node:assert/strict";
import { parseConfig, resolveAuth } from "../src/config.js";

const BASE = "https://tenant.it-cpi001.cfapps.eu10-001.hana.ondemand.com/api/v1";

test("parseConfig succeeds with base URL and OAuth variables", () => {
  const result = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_TOKEN_URL: "https://tenant.authentication.eu10.hana.ondemand.com/oauth/token",
    CPI_CLIENT_ID: "client",
    CPI_CLIENT_SECRET: "secret",
  } as NodeJS.ProcessEnv);

  assert.equal(result.ok, true);
  assert.equal(result.config?.CPI_BASE_URL, BASE);
  assert.equal(result.config?.CPI_TIMEOUT_MS, 30000);
  assert.equal(result.config?.CPI_ALLOW_INSECURE_TLS, false);
});

test("parseConfig reports a missing base URL", () => {
  const result = parseConfig({ CPI_USERNAME: "u", CPI_PASSWORD: "p" } as NodeJS.ProcessEnv);
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /CPI_BASE_URL/);
});

test("parseConfig rejects a non URL base URL", () => {
  const result = parseConfig({ CPI_BASE_URL: "not-a-url" } as NodeJS.ProcessEnv);
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /CPI_BASE_URL/);
});

test("parseConfig parses timeout and insecure TLS flag", () => {
  const result = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_USERNAME: "u",
    CPI_PASSWORD: "p",
    CPI_ALLOW_INSECURE_TLS: "true",
    CPI_TIMEOUT_MS: "5000",
  } as NodeJS.ProcessEnv);

  assert.equal(result.ok, true);
  assert.equal(result.config?.CPI_ALLOW_INSECURE_TLS, true);
  assert.equal(result.config?.CPI_TIMEOUT_MS, 5000);
});

test("parseConfig falls back to the default timeout on an invalid value", () => {
  const result = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_USERNAME: "u",
    CPI_PASSWORD: "p",
    CPI_TIMEOUT_MS: "abc",
  } as NodeJS.ProcessEnv);

  assert.equal(result.ok, true);
  assert.equal(result.config?.CPI_TIMEOUT_MS, 30000);
});

test("resolveAuth accepts a complete OAuth configuration", () => {
  const parsed = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_TOKEN_URL: "https://auth.example.com/oauth/token",
    CPI_CLIENT_ID: "client",
    CPI_CLIENT_SECRET: "secret",
  } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, true);
  assert.equal(auth.auth?.kind, "oauth");
});

test("resolveAuth accepts a complete Basic configuration", () => {
  const parsed = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_USERNAME: "u",
    CPI_PASSWORD: "p",
  } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, true);
  assert.equal(auth.auth?.kind, "basic");
});

test("resolveAuth rejects when no auth mode is set", () => {
  const parsed = parseConfig({ CPI_BASE_URL: BASE } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, false);
  assert.match(auth.error ?? "", /No authentication configured/);
});

test("resolveAuth rejects an incomplete OAuth configuration", () => {
  const parsed = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_CLIENT_ID: "client",
  } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, false);
  assert.match(auth.error ?? "", /Incomplete OAuth2/);
});

test("resolveAuth rejects an incomplete Basic configuration", () => {
  const parsed = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_USERNAME: "u",
  } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, false);
  assert.match(auth.error ?? "", /Incomplete Basic/);
});

test("resolveAuth rejects an ambiguous configuration with both modes", () => {
  const parsed = parseConfig({
    CPI_BASE_URL: BASE,
    CPI_TOKEN_URL: "https://auth.example.com/oauth/token",
    CPI_CLIENT_ID: "client",
    CPI_CLIENT_SECRET: "secret",
    CPI_USERNAME: "u",
    CPI_PASSWORD: "p",
  } as NodeJS.ProcessEnv);
  assert.ok(parsed.config);
  const auth = resolveAuth(parsed.config!);
  assert.equal(auth.ok, false);
  assert.match(auth.error ?? "", /Ambiguous authentication/);
});
