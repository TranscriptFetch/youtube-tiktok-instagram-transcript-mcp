/** Builds the MCP server: registers the tool catalog and routes calls. */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createClient } from "./client.js";
import { MONITOR_INSTRUCTIONS } from "./monitors.js";
import { INSTRUCTIONS } from "./tool-defs.js";
import { callTool, TOOLS } from "./tools.js";
import { VERSION } from "./version.js";

// Server-level guidance sent on initialize: the hosted server's own text
// (src/tool-defs.ts) and what it adds about monitors, so both servers describe
// the same tools the same way.
export function buildServer(): Server {
  const server = new Server(
    { name: "transcriptfetch", version: VERSION },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS + MONITOR_INSTRUCTIONS },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      const client = createClient();
      const text = await callTool(client, name, (args ?? {}) as Record<string, unknown>);
      return { content: [{ type: "text", text }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Surface the failure to the model rather than crashing the transport.
      return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
    }
  });

  return server;
}
