// api-coverage.json says what this package sends to the API. This holds it to
// that: every operation it covers is called with every input set, and the
// method, path, body fields and query fields must be exactly the ones listed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { start } from "./fake.mjs";

const { covers, leaves_out } = JSON.parse(readFileSync(new URL("../api-coverage.json", import.meta.url), "utf8"));

const CALLS = [
  ["get_transcript", { video: "dQw4w9WgXcQ", language: "en", ai_fallback: true, timestamps: true, markdown: true, chunks: true }],
  ["search_videos", { query: "q", platform: "youtube", upload_date: "week", duration: "long", sort: "views", captions: true, limit: 3, transcripts: 1, language: "es" }],
  ["search_channels", { query: "q", type: "playlist", limit: 3 }],
  ["list_channel_videos", { channel: "@a", tab: "shorts", sort: "popular", query: "q", limit: 3 }],
  ["list_channel_playlists", { channel: "@a", tab: "podcasts", limit: 3 }],
  ["list_playlist_videos", { playlist: "PL1", limit: 3 }],
  ["get_credits", {}],
  ["list_monitors", { since: "mev_aaaaaa" }],
  ["get_new_videos", { monitor_id: "mon_1", since: "mev_aaaaaa", cursor: "c", limit: 5, timestamps: true }],
  ["create_monitor", { channel: "@a", platform: "youtube", tab: "live", interval_minutes: 60, transcripts: true, name: "n", webhook_url: "https://example.com/hook" }],
  ["check_monitor_now", { monitor_id: "mon_1", timestamps: true }],
  ["delete_monitor", { monitor_id: "mon_1" }],
];

/** The covered operation a request belongs to. */
function operation({ method, path }) {
  return Object.keys(covers).find((call) => {
    const [m, template] = call.split(" ");
    return m === method && new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`).test(path);
  });
}

test("the package sends what api-coverage.json lists, and nothing else", async () => {
  const fake = await start((r) =>
    r.path.endsWith("/search") ? { data: { videos: [{ url: "https://youtu.be/dQw4w9WgXcQ" }] } } : {},
  );
  try {
    const listed = await fake.client.listTools();
    assert.deepEqual(listed.tools.map((t) => t.name).sort(), CALLS.map(([name]) => name).sort(), "every tool is called here");
    for (const [name, args] of CALLS) {
      const declared = Object.keys(listed.tools.find((t) => t.name === name).inputSchema.properties ?? {});
      const unset = declared.filter((k) => !(k in args));
      // search_videos and list_channel_videos take transcripts and language; one of them sets both.
      const allowed = name === "list_channel_videos" ? ["transcripts", "language"] : [];
      assert.deepEqual(unset.filter((k) => !allowed.includes(k)), [], `${name}: inputs not set`);
      const result = await fake.call(name, args);
      assert.ok(!result.isError, `${name}: ${result.text}`);
    }

    const sent = {};
    for (const request of fake.requests) {
      const call = operation(request);
      assert.ok(call, `${request.method} ${request.path} is not in api-coverage.json`);
      const fields = (sent[call] ??= new Set());
      for (const field of [...Object.keys(request.body), ...Object.keys(request.query)]) fields.add(field);
    }
    for (const [call, fields] of Object.entries(covers)) {
      assert.ok(sent[call], `${call} was never sent`);
      assert.deepEqual([...sent[call]].sort(), [...fields].sort(), call);
    }
    for (const call of Object.keys(leaves_out)) assert.ok(!(call in covers), `${call} is both covered and left out`);
  } finally {
    await fake.close();
  }
});
