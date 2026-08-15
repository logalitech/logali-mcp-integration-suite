/**
 * Pure OData v2 helpers for the Cloud Integration public API.
 *
 * These functions have no side effects and are covered by unit tests. They build
 * query strings and unwrap the response envelopes returned by the CPI OData
 * service when JSON is requested with Accept: application/json.
 */

/** Escape a string literal for use inside an OData $filter (single quotes doubled). */
export function escapeODataLiteral(value: string): string {
  return value.replace(/'/g, "''");
}

/** Encode an OData key segment such as ('SomeId') with proper quoting and escaping. */
export function encodeKey(id: string): string {
  return `'${escapeODataLiteral(id)}'`;
}

/**
 * Format a JavaScript Date as an OData v2 datetime literal, for example
 * datetime'2026-08-15T09:30:00'. The value is expressed in UTC without a
 * trailing Z, which is how the CPI MessageProcessingLogs service expects it.
 */
export function toODataDateTime(date: Date): string {
  const iso = date.toISOString(); // 2026-08-15T09:30:00.000Z
  const trimmed = iso.replace(/\.\d{3}Z$/, "").replace(/Z$/, "");
  return `datetime'${trimmed}'`;
}

export interface MessageLogFilterOptions {
  /** Optional processing status, for example FAILED or COMPLETED. */
  status?: string;
  /** Optional look back window in hours, applied to LogEnd. */
  hoursBack?: number;
  /** Reference "now" used to compute the time window. Defaults to current time. */
  now?: Date;
}

/**
 * Build the value of an OData $filter for MessageProcessingLogs from an optional
 * status and an optional time window. Returns undefined when no constraint is
 * requested so the caller can omit $filter entirely.
 *
 * Status is matched with equality on the Status property. The time window is
 * expressed as LogEnd ge datetime'...', anchored at now minus hoursBack.
 * Multiple conditions are joined with " and ".
 */
export function buildMessageLogFilter(options: MessageLogFilterOptions): string | undefined {
  const clauses: string[] = [];

  if (options.status && options.status.trim() !== "") {
    clauses.push(`Status eq '${escapeODataLiteral(options.status.trim())}'`);
  }

  if (typeof options.hoursBack === "number" && options.hoursBack > 0) {
    const now = options.now ?? new Date();
    const since = new Date(now.getTime() - options.hoursBack * 3600 * 1000);
    clauses.push(`LogEnd ge ${toODataDateTime(since)}`);
  }

  if (clauses.length === 0) return undefined;
  return clauses.join(" and ");
}

/**
 * Assemble an OData query string from a set of system query options. Empty or
 * undefined values are skipped. The returned string includes a leading "?" when
 * at least one parameter is present, otherwise an empty string.
 */
export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    parts.push(`${key}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/**
 * Unwrap a CPI OData JSON response envelope into a plain array of entities.
 *
 * The service wraps collections as { d: { results: [...] } } and single
 * entities as { d: { ...entity } }. Some gateways return the array or object
 * directly. This helper normalises all of those shapes to an array.
 */
export function unwrapCollection(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;

  if (body && typeof body === "object") {
    const d = (body as { d?: unknown }).d;
    if (Array.isArray(d)) return d;
    if (d && typeof d === "object") {
      const results = (d as { results?: unknown }).results;
      if (Array.isArray(results)) return results;
      // A single entity delivered under d: treat it as a one element collection.
      return [d];
    }
    const results = (body as { results?: unknown }).results;
    if (Array.isArray(results)) return results;
  }

  return [];
}

/**
 * Unwrap a CPI OData JSON response envelope into a single entity object.
 *
 * Handles { d: { ...entity } }, { d: { results: [entity, ...] } } (first entry)
 * and a bare entity object. Returns undefined when no entity can be extracted.
 */
export function unwrapEntity(body: unknown): Record<string, unknown> | undefined {
  if (!body || typeof body !== "object") return undefined;

  const d = (body as { d?: unknown }).d;
  if (d && typeof d === "object") {
    const results = (d as { results?: unknown }).results;
    if (Array.isArray(results)) {
      const first = results[0];
      return first && typeof first === "object" ? (first as Record<string, unknown>) : undefined;
    }
    return d as Record<string, unknown>;
  }

  const results = (body as { results?: unknown }).results;
  if (Array.isArray(results)) {
    const first = results[0];
    return first && typeof first === "object" ? (first as Record<string, unknown>) : undefined;
  }

  return body as Record<string, unknown>;
}
