import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ToolContext } from "../types.js";
import { encodeKey, unwrapCollection, unwrapEntity } from "../odata.js";
import { guard, jsonResult, errorResult, str } from "./shared.js";

/**
 * Tools for exploring design time and runtime artifacts in Cloud Integration:
 * integration packages, the integration flows they contain, a single iFlow's
 * metadata, and the deployment status of runtime artifacts.
 */
export function registerArtifactTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "list_packages",
    {
      title: "List integration packages",
      description:
        "List the integration packages in the tenant. Returns Id, Name, Version and Vendor. Read-only.",
      inputSchema: {},
    },
    async () =>
      guard(async () => {
        const client = await ctx.getClient();
        const body = await client.getJson("/IntegrationPackages");
        const packages = unwrapCollection(body).map((raw) => {
          const e = raw as Record<string, unknown>;
          return {
            Id: str(e, "Id"),
            Name: str(e, "Name"),
            Version: str(e, "Version"),
            Vendor: str(e, "Vendor"),
          };
        });
        return jsonResult({ count: packages.length, packages });
      }),
  );

  server.registerTool(
    "list_iflows",
    {
      title: "List integration flows",
      description:
        "List the integration flow design time artifacts inside a package. Returns iFlow Id, Name and Version. Read-only.",
      inputSchema: {
        packageId: z
          .string()
          .min(1)
          .describe('Integration package Id, for example "MyIntegrationPackage".'),
      },
    },
    async ({ packageId }) =>
      guard(async () => {
        const client = await ctx.getClient();
        const path = `/IntegrationPackages(${encodeKey(packageId)})/IntegrationDesigntimeArtifacts`;
        const body = await client.getJson(path);
        const iflows = unwrapCollection(body).map((raw) => {
          const e = raw as Record<string, unknown>;
          return {
            Id: str(e, "Id"),
            Name: str(e, "Name"),
            Version: str(e, "Version"),
          };
        });
        return jsonResult({ packageId, count: iflows.length, iflows });
      }),
  );

  server.registerTool(
    "get_iflow",
    {
      title: "Get integration flow metadata",
      description:
        "Return the metadata of a single integration flow design time artifact by Id and version. Read-only.",
      inputSchema: {
        iflowId: z.string().min(1).describe("Integration flow artifact Id."),
        version: z.string().optional().describe('Artifact version. Defaults to "active".'),
      },
    },
    async ({ iflowId, version }) =>
      guard(async () => {
        const client = await ctx.getClient();
        const v = version && version.trim() !== "" ? version : "active";
        const path = `/IntegrationDesigntimeArtifacts(Id=${encodeKey(iflowId)},Version=${encodeKey(v)})`;
        const body = await client.getJson(path);
        const entity = unwrapEntity(body);
        if (!entity) {
          return errorResult(`No integration flow found for Id '${iflowId}' version '${v}'.`);
        }
        return jsonResult({ iflowId, version: v, iflow: entity });
      }),
  );

  server.registerTool(
    "list_deployed_artifacts",
    {
      title: "List deployed runtime artifacts",
      description:
        "List integration runtime artifacts with their deployment status. Returns Id, Name, Status and Version. Read-only.",
      inputSchema: {},
    },
    async () =>
      guard(async () => {
        const client = await ctx.getClient();
        const body = await client.getJson("/IntegrationRuntimeArtifacts");
        const artifacts = unwrapCollection(body).map((raw) => {
          const e = raw as Record<string, unknown>;
          return {
            Id: str(e, "Id"),
            Name: str(e, "Name"),
            Status: str(e, "Status"),
            Version: str(e, "Version"),
          };
        });
        return jsonResult({ count: artifacts.length, artifacts });
      }),
  );
}
