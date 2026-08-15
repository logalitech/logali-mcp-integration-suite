import { describeError } from "../client.js";

/**
 * Standard MCP tool result shape used by every tool in this server.
 */
export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

/** Build a successful text result. */
export function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

/** Build a JSON text result (pretty printed). */
export function jsonResult(value: unknown): ToolResult {
  return textResult(JSON.stringify(value, null, 2));
}

/** Build an error result with a helpful message. */
export function errorResult(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/**
 * Run an async tool body, translating any thrown value into an MCP error
 * result. Tools never throw raw errors out of the handler.
 */
export async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (err) {
    return errorResult(`Cloud Integration request failed: ${describeError(err)}`);
  }
}

/** Read a string field from an OData entity, returning undefined when absent. */
export function str(entity: Record<string, unknown>, key: string): string | undefined {
  const value = entity[key];
  return typeof value === "string" ? value : value === undefined ? undefined : String(value);
}
