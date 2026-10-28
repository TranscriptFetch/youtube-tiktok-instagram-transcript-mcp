/**
 * Tool catalog + handlers. The definitions are generated from the hosted
 * TranscriptFetch MCP server's public card (src/tool-defs.ts, refreshed by
 * `npm run sync-tools`), so both servers advertise the same seven tools. Each
 * tool maps to a v2 API endpoint.
 */

import type { ApiClient } from "./client.js";
import { TOOL_DEFS } from "./tool-defs.js";

export const TOOLS = TOOL_DEFS;

type Args = Record<string, unknown>;

/** Copy the named arguments that were actually passed. */
function pick(a: Args, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (a[k] != null) out[k] = a[k];
  return out;
}

// Each tool maps to a v2 endpoint and the request body it expects.
const ROUTES: Record<string, { path: string; body: (a: Args) => Record<string, unknown> }> = {
  get_transcript: {
    path: "/api/v2/transcripts/video",
    // Like the hosted tool: the default mode (auto) reads captions and, when a
    // video has none but likely has speech, transcribes the audio, billed on
    // delivery. ai_fallback: true goes straight to the audio (mode "audio").
    body: (a) => ({
      ...pick(a, ["video", "timestamps", "markdown", "chunks"]),
      ...(a.ai_fallback === true ? { mode: "audio" } : {}),
    }),
  },
  search_videos: {
    path: "/api/v2/transcripts/search",
    body: (a) => pick(a, ["query", "platform", "upload_date", "duration", "sort", "captions", "limit"]),
  },
  search_channels: {
    path: "/api/v2/transcripts/search",
    body: (a) => ({ ...pick(a, ["query", "limit"]), type: a.type ?? "channel" }),
  },
  list_channel_videos: {
    path: "/api/v2/transcripts/channel",
    body: (a) => pick(a, ["channel", "tab", "sort", "query", "limit"]),
  },
  list_channel_playlists: {
    path: "/api/v2/transcripts/channel",
    body: (a) => ({ ...pick(a, ["channel", "limit"]), tab: a.tab ?? "playlists" }),
  },
  list_playlist_videos: {
    path: "/api/v2/transcripts/playlist",
    body: (a) => pick(a, ["playlist", "limit"]),
  },
};

/** Run a tool by name and return its result as JSON text. */
export async function callTool(client: ApiClient, name: string, args: Args): Promise<string> {
  // get_credits is a GET against /api/v2/me and takes no arguments, so it sits
  // outside the POST-with-a-body ROUTES table rather than being bent to fit it.
  // The response is passed through unchanged, like every other tool: the API
  // returns { kind, user_id, credits } and reshaping it here would make this the
  // only tool whose output does not match the documented envelope.
  if (name === "get_credits") {
    const data = await client.get("/api/v2/me");
    return JSON.stringify(data, null, 2);
  }

  const route = ROUTES[name];
  if (!route) throw new Error(`Unknown tool: ${name}`);
  const data = await client.post(route.path, route.body(args ?? {}));
  return JSON.stringify(data, null, 2);
}
