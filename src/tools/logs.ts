import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ToolContext } from "../types.js";
import {
  buildMessageLogFilter,
  buildQueryString,
  encodeKey,
  unwrapCollection,
  unwrapEntity,
} from "../odata.js";
import { CpiHttpError } from "../client.js";
import { guard, jsonResult, errorResult, str } from "./shared.js";

/**
 * Tools for inspecting Message Processing Logs (MPL) in Cloud Integration:
 * list recent logs with optional status and time window filters, and fetch a
 * single log with its error information when the run failed.
 */
export function registerLogTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_message_logs",
    {
      title: "List message processing logs",
      description:
        "List recent message processing logs, most recent first. Optional status filter (for example FAILED or COMPLETED), a look back window in hours, and a result limit. Read-only.",
      inputSchema: {
        status: z
          .string()
          .optional()
          .describe("Processing status filter, for example FAILED, COMPLETED or RETRY."),
        top: z
          .number()
          .int()
          .positive()
          .max(1000)
          .optional()
          .describe("Maximum number of logs to return. Defaults to 20."),
        hoursBack: z
          .number()
          .positive()
          .optional()
          .describe("Only include logs whose LogEnd is within the last N hours."),
      },
    },
    async ({ status, top, hoursBack }) =>
      guard(async () => {
        const client = await ctx.getClient();
        const filter = buildMessageLogFilter({ status, hoursBack });
        const query = buildQueryString({
          $filter: filter,
          $orderby: "LogEnd desc",
          $top: top ?? 20,
        });
        const body = await client.getJson(`/MessageProcessingLogs${query}`);
        const logs = unwrapCollection(body).map((raw) => {
          const e = raw as Record<string, unknown>;
          return {
            MessageGuid: str(e, "MessageGuid"),
            Status: str(e, "Status"),
            IntegrationFlowName: str(e, "IntegrationFlowName"),
            LogStart: str(e, "LogStart"),
            LogEnd: str(e, "LogEnd"),
          };
        });
        return jsonResult({ count: logs.length, filter: filter ?? null, logs });
      }),
  );

  server.registerTool(
    "get_message_log",
    {
      title: "Get a message processing log",
      description:
        "Fetch a single message processing log by MessageGuid. When the log status is FAILED, the associated error text is retrieved and included. Read-only.",
      inputSchema: {
        messageGuid: z
          .string()
          .min(1)
          .describe("MessageGuid of the message processing log to retrieve."),
      },
    },
    async ({ messageGuid }) =>
      guard(async () => {
        const client = await ctx.getClient();
        const path = `/MessageProcessingLogs(${encodeKey(messageGuid)})`;
        const body = await client.getJson(path);
        const entity = unwrapEntity(body);
        if (!entity) {
          return errorResult(`No message processing log found for MessageGuid '${messageGuid}'.`);
        }

        let errorText: string | undefined;
        const status = str(entity, "Status");
        if (status && status.toUpperCase() === "FAILED") {
          errorText = await fetchErrorText(client, messageGuid);
        }

        return jsonResult({
          messageGuid,
          status: status ?? null,
          log: entity,
          errorInformation: errorText ?? null,
        });
      }),
  );
}

/**
 * Retrieve the error information text for a failed message. The value endpoint
 * returns plain text. A 404 or similar means no error detail is available, which
 * is not itself a failure of the tool.
 */
async function fetchErrorText(
  client: { getText: (path: string, accept?: string) => Promise<string> },
  messageGuid: string,
): Promise<string | undefined> {
  const path = `/MessageProcessingLogs(${encodeKey(messageGuid)})/ErrorInformation/$value`;
  try {
    const text = await client.getText(path);
    return text.trim() === "" ? undefined : text;
  } catch (err) {
    if (err instanceof CpiHttpError && (err.status === 404 || err.status === 204)) {
      return undefined;
    }
    return `Could not read error information: ${err instanceof Error ? err.message : String(err)}`;
  }
}
