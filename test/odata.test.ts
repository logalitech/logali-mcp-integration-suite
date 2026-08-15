import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildMessageLogFilter,
  buildQueryString,
  encodeKey,
  escapeODataLiteral,
  toODataDateTime,
  unwrapCollection,
  unwrapEntity,
} from "../src/odata.js";

test("buildMessageLogFilter returns undefined with no constraints", () => {
  assert.equal(buildMessageLogFilter({}), undefined);
  assert.equal(buildMessageLogFilter({ status: "  " }), undefined);
  assert.equal(buildMessageLogFilter({ hoursBack: 0 }), undefined);
});

test("buildMessageLogFilter builds a status only filter", () => {
  assert.equal(buildMessageLogFilter({ status: "FAILED" }), "Status eq 'FAILED'");
});

test("buildMessageLogFilter builds a time window filter", () => {
  const now = new Date("2026-08-15T12:00:00.000Z");
  const filter = buildMessageLogFilter({ hoursBack: 2, now });
  assert.equal(filter, "LogEnd ge datetime'2026-08-15T10:00:00'");
});

test("buildMessageLogFilter combines status and time window with and", () => {
  const now = new Date("2026-08-15T12:00:00.000Z");
  const filter = buildMessageLogFilter({ status: "COMPLETED", hoursBack: 24, now });
  assert.equal(filter, "Status eq 'COMPLETED' and LogEnd ge datetime'2026-08-14T12:00:00'");
});

test("escapeODataLiteral doubles single quotes", () => {
  assert.equal(escapeODataLiteral("O'Brien"), "O''Brien");
  assert.equal(encodeKey("a'b"), "'a''b'");
});

test("buildMessageLogFilter escapes quotes in the status value", () => {
  assert.equal(buildMessageLogFilter({ status: "IT'S" }), "Status eq 'IT''S'");
});

test("toODataDateTime formats without milliseconds or trailing Z", () => {
  assert.equal(
    toODataDateTime(new Date("2026-01-02T03:04:05.678Z")),
    "datetime'2026-01-02T03:04:05'",
  );
});

test("buildQueryString skips undefined and empty values", () => {
  assert.equal(buildQueryString({}), "");
  assert.equal(buildQueryString({ $top: 20, $filter: undefined }), "?$top=20");
  const q = buildQueryString({ $filter: "Status eq 'FAILED'", $orderby: "LogEnd desc", $top: 5 });
  assert.equal(q, "?$filter=Status%20eq%20'FAILED'&$orderby=LogEnd%20desc&$top=5");
});

test("unwrapCollection handles d.results envelope", () => {
  const body = { d: { results: [{ Id: "a" }, { Id: "b" }] } };
  assert.deepEqual(unwrapCollection(body), [{ Id: "a" }, { Id: "b" }]);
});

test("unwrapCollection handles a single entity under d", () => {
  const body = { d: { Id: "solo" } };
  assert.deepEqual(unwrapCollection(body), [{ Id: "solo" }]);
});

test("unwrapCollection handles a bare array", () => {
  assert.deepEqual(unwrapCollection([{ Id: "x" }]), [{ Id: "x" }]);
});

test("unwrapCollection returns empty array for unexpected shapes", () => {
  assert.deepEqual(unwrapCollection(null), []);
  assert.deepEqual(unwrapCollection({ foo: "bar" }), []);
});

test("unwrapEntity handles d entity envelope", () => {
  const body = { d: { Id: "x", Name: "n" } };
  assert.deepEqual(unwrapEntity(body), { Id: "x", Name: "n" });
});

test("unwrapEntity handles d.results by taking the first element", () => {
  const body = { d: { results: [{ Id: "first" }, { Id: "second" }] } };
  assert.deepEqual(unwrapEntity(body), { Id: "first" });
});

test("unwrapEntity handles a bare entity object", () => {
  assert.deepEqual(unwrapEntity({ Id: "bare" }), { Id: "bare" });
});

test("unwrapEntity returns undefined for non objects", () => {
  assert.equal(unwrapEntity(null), undefined);
  assert.equal(unwrapEntity("text"), undefined);
});
