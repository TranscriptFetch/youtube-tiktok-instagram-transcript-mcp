// The built server over stdio, with a fake TranscriptFetch API behind it.
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const SERVER = fileURLToPath(new URL("../dist/index.js", import.meta.url));

/** `answer(request)` returns { status, data, usage, error } for one API request. */
export async function start(answer = () => ({}), env = { TRANSCRIPTFETCH_API_KEY: "test-key" }) {
  const requests = [];
  const api = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url, "http://fake");
    const request = {
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: raw ? JSON.parse(raw) : {},
    };
    requests.push(request);
    const { status = 200, data = {}, usage, error } = answer(request) ?? {};
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(error ? { ok: false, error } : { ok: true, data, usage }));
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");

  const client = new Client({ name: "test", version: "0" }, { capabilities: {} });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [SERVER],
      env: { ...env, TRANSCRIPTFETCH_BASE_URL: `http://127.0.0.1:${api.address().port}` },
      stderr: "ignore",
    }),
  );

  return {
    client,
    requests,
    /** Call a tool; its JSON result, or the error text. */
    async call(name, args = {}) {
      const result = await client.callTool({ name, arguments: args });
      const text = result.content[0].text;
      return result.isError ? { isError: true, text } : JSON.parse(text);
    },
    async close() {
      await client.close();
      api.close();
    },
  };
}
