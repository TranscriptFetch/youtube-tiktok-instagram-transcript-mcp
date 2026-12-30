/**
 * Tool catalog + handlers. The definitions are generated from the hosted
 * TranscriptFetch MCP server's public card (src/tool-defs.ts, refreshed by
 * `npm run sync-tools`), so both servers advertise the same twelve tools. Each
 * tool calls the v2 API; the monitor tools are in monitors.ts.
 */

import { ApiError, type ApiClient } from "./client.js";
import { MONITOR_TOOLS } from "./monitors.js";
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
      ...pick(a, ["video", "language", "timestamps", "markdown", "chunks"]),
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

/**
 * Transcripts on a listing, as on the hosted server (2026-10-29):
 * search_videos and list_channel_videos take transcripts: N and attach the
 * caption transcripts of the first N rows. The REST listings do not carry
 * them on channel listings, so this lists first and then fetches those rows through the batch
 * endpoint in captions mode: 1 credit per transcript delivered, failures
 * free, never paid AI transcription. Each text is cut at LIST_TRANSCRIPT_CHARS
 * so a few long podcasts cannot flood the client's context; get_transcript
 * returns the whole of one.
 */
const LIST_TRANSCRIPTS_MAX = 5;
const LIST_TRANSCRIPT_CHARS = 12_000;
const TAKES_TRANSCRIPTS = new Set(["search_videos", "list_channel_videos"]);

function readTranscripts(raw: unknown): number {
  if (raw == null) return 0;
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > LIST_TRANSCRIPTS_MAX) {
    throw new Error(`"transcripts" must be a whole number from 1 to ${LIST_TRANSCRIPTS_MAX}.`);
  }
  return n;
}

/** The listing tools' `language`: the caption language of the transcripts they attach. */
function readLanguage(a: Args, transcripts: number): string | undefined {
  if (a.language == null || a.language === "") return undefined;
  if (transcripts === 0) {
    throw new Error('"language" picks the caption language of the transcripts: pass "transcripts" too.');
  }
  // Checked before the listing, so a refused language costs nothing.
  if (a.platform === "instagram" || String(a.channel ?? "").toLowerCase().includes("instagram.com")) {
    throw new Error('"language" is only supported for YouTube and TikTok.');
  }
  return String(a.language);
}

type Entry = { outcome?: string; text?: string; language?: string | null; error?: { code?: string; message?: string } };

async function attachTranscripts(
  client: ApiClient,
  data: unknown,
  n: number,
  language: string | undefined,
): Promise<unknown> {
  const page = data as { videos?: Record<string, unknown>[] } | null;
  const videos = page?.videos;
  if (!Array.isArray(videos) || videos.length === 0) return data;
  const picked = videos.slice(0, n);
  const ids = picked.map((v) => String(v.url ?? v.video_id ?? v.videoId ?? ""));
  // A batch refused as a whole (a bad language code, say) keeps the listing,
  // which has already been paid for.
  let results: Entry[] = [];
  let refused: string | undefined;
  try {
    const batch = (await client.post("/api/v2/transcripts/batch", {
      video_ids: ids,
      mode: "captions",
      ...(language !== undefined ? { language } : {}),
    })) as { results?: Entry[] } | null;
    results = batch?.results ?? [];
  } catch (err) {
    refused = err instanceof Error ? err.message : String(err);
  }
  const withT = videos.map((v, i) => {
    if (i >= picked.length) return v;
    const e = results[i];
    if (!e) return { ...v, transcript: { outcome: "error", reason: refused ?? "Could not fetch this transcript right now." } };
    if (e.outcome !== "ok" || !e.text) {
      const none = ["no_captions", "no_transcript", "language_unavailable"].includes(e.error?.code ?? "");
      return { ...v, transcript: { outcome: none ? "no_transcript" : "error", reason: e.error?.message ?? "No caption transcript." } };
    }
    const truncated = e.text.length > LIST_TRANSCRIPT_CHARS;
    const text = truncated ? `${e.text.slice(0, LIST_TRANSCRIPT_CHARS).replace(/\s+\S*$/, "")} ...` : e.text;
    return { ...v, transcript: { outcome: "ok", text, language: e.language ?? null, ...(truncated ? { truncated: true } : {}) } };
  });
  return { ...page, videos: withT };
}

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

  const monitorTool = MONITOR_TOOLS[name];
  if (monitorTool) return JSON.stringify(await monitorTool(client, args ?? {}), null, 2);

  const route = ROUTES[name];
  if (!route) throw new Error(`Unknown tool: ${name}`);
  const transcripts = TAKES_TRANSCRIPTS.has(name) ? readTranscripts(args?.transcripts) : 0;
  const language = TAKES_TRANSCRIPTS.has(name) ? readLanguage(args ?? {}, transcripts) : undefined;
  let data: unknown;
  try {
    data = await client.post(route.path, route.body(args ?? {}));
  } catch (err) {
    // No caption track in the language asked for: an answer that names the
    // tracks the video has, as the hosted tool gives, not a failure.
    if (err instanceof ApiError && err.code === "language_unavailable") {
      return JSON.stringify(
        {
          outcome: "no_transcript",
          reason: err.code,
          message: err.message,
          languages: err.details?.available ?? [],
        },
        null,
        2,
      );
    }
    throw err;
  }
  if (transcripts > 0) return JSON.stringify(await attachTranscripts(client, data, transcripts, language), null, 2);
  return JSON.stringify(data, null, 2);
}
