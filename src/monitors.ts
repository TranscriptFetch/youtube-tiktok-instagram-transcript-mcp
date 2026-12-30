/**
 * The monitor tools, over /api/v2/monitors. Their results carry the same field
 * names as the hosted server's, which the tool descriptions refer to
 * (lastEventId, nextCursor): a monitor without its webhook URL, and the found
 * videos flattened out of their events.
 */

import type { ApiClient, Usage } from "./client.js";

/** What the hosted server says about these tools, after its instructions. */
export const MONITOR_INSTRUCTIONS =
  " To watch a YouTube channel or a TikTok or Instagram profile for new videos, create_monitor sets up a monitor that checks on a schedule; " +
  "get_new_videos reads what monitors found, list_monitors shows them, check_monitor_now checks one at once and delete_monitor removes one. " +
  "A monitor costs 1 credit to create and 1 credit per check for as long as it exists, so tell the user the cost and confirm before creating one, and confirm before deleting one.";

type Json = Record<string, unknown>;

const BASE = "/api/v2/monitors";
/** Events per page when the call gives no limit, and the most one page holds. */
const PAGE_DEFAULT = 10;
const PAGE_MAX = 50;
/** Monitors whose events are read at the same time. */
const PARALLEL = 5;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);

function required(a: Json, key: string): string {
  const v = str(a[key]);
  if (!v) throw new Error(`Missing required argument '${key}'.`);
  return v;
}

const monitorPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

function query(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") q.set(k, String(v));
  const text = q.toString();
  return text ? `?${text}` : "";
}

/** The API's monitor minus its webhook URL, which can carry a token. */
function toolMonitor(m: Json): Json {
  const lastError = m.last_error as Json | null | undefined;
  return {
    id: m.id,
    name: m.name ?? null,
    target: m.target,
    platform: m.platform,
    tab: str((m.options as Json | undefined)?.tab),
    status: m.status,
    intervalMinutes: m.interval_minutes,
    transcripts: m.transcripts === true,
    webhookSet: typeof m.webhook_url === "string" && m.webhook_url.length > 0,
    hasNew: m.has_new === true,
    lastEventId: m.last_event_id ?? null,
    nextCheckAt: m.next_check_at ?? null,
    lastCheckedAt: m.last_checked_at ?? null,
    lastError: lastError ? { code: lastError.code, message: lastError.message, at: lastError.at ?? null } : null,
    createdAt: m.created_at ?? null,
  };
}

/** One transcript entry: the text, with the segments only when asked. */
function toolTranscript(entry: Json, timestamps: boolean): Json {
  if (entry.outcome === "ok") {
    const t = (entry.transcript ?? {}) as Json;
    return {
      outcome: "ok",
      text: typeof t.text === "string" ? t.text : "",
      language: t.language ?? null,
      source: t.source ?? null,
      ...(timestamps && Array.isArray(t.segments) ? { segments: t.segments } : {}),
    };
  }
  if (entry.outcome === "error") {
    const e = (entry.error ?? {}) as Json;
    return { outcome: "error", error: { code: e.code, message: e.message } };
  }
  return { outcome: "processing" };
}

/**
 * The videos an event reports: a monitor.videos event's rows with their
 * transcripts, or a monitor.transcript event's one follow-up transcript.
 */
function eventVideos(event: Json, timestamps: boolean): Json[] {
  const monitor = (event.monitor ?? {}) as Json;
  const data = (event.data ?? {}) as Json;
  const base = {
    eventId: event.id,
    foundAt: event.created_at ?? null,
    monitorId: monitor.id,
    monitorName: str(monitor.name) ?? str(monitor.target),
  };
  if (event.type === "monitor.transcript") {
    return [
      {
        ...base,
        videoId: str(data.video_id),
        title: null,
        url: str(data.url),
        publishedAt: null,
        duration: null,
        transcript: toolTranscript(data, timestamps),
      },
    ];
  }
  const entries = new Map(list(data.transcripts).map((e) => [e.video_id, e]));
  return list(data.videos).map((v) => {
    const videoId = str(v.videoId) ?? str(v.id);
    const entry = videoId ? entries.get(videoId) : undefined;
    return {
      ...base,
      videoId,
      title: str(v.title),
      url: str(v.url) ?? (videoId && monitor.platform === "youtube" ? `https://youtu.be/${videoId}` : null),
      publishedAt: str(v.publishedAt),
      duration: typeof v.duration === "number" ? v.duration : null,
      ...(entry ? { transcript: toolTranscript(entry, timestamps) } : {}),
    };
  });
}

async function listMonitors(client: ApiClient, a: Json): Promise<Json> {
  const data = (await client.get(BASE + query({ since: str(a.since) }))) as Json;
  const monitors = list(data.monitors).map(toolMonitor);
  const limits = (data.limits ?? {}) as Json;
  return {
    monitors,
    count: monitors.length,
    hasNew: data.has_new === true,
    lastEventId: data.last_event_id ?? null,
    limits: { maxMonitors: limits.max_monitors ?? null, minIntervalMinutes: limits.min_interval_minutes },
  };
}

// ── New videos across every monitor ─────────────────────────────────────────
// The API lists events one monitor at a time, so this reads each monitor's and
// merges them, newest first. Its cursor names the last event returned.

const ALL = "all.";
type Mark = [createdAt: string, id: string];

const markOf = (e: Json): Mark => [String(e.created_at ?? ""), String(e.id ?? "")];
/** Negative when x is newer than y. */
const newestFirst = (x: Mark, y: Mark) => y[0].localeCompare(x[0]) || y[1].localeCompare(x[1]);

function readMark(cursor: string): Mark {
  try {
    const mark = JSON.parse(Buffer.from(cursor.slice(ALL.length), "base64url").toString()) as unknown;
    if (cursor.startsWith(ALL) && Array.isArray(mark) && mark.length === 2) return [String(mark[0]), String(mark[1])];
  } catch {
    // Reported below.
  }
  throw new Error("Malformed cursor. Pass nextCursor back exactly as received, with monitor_id left out as before.");
}

/** A monitor's events older than the mark, newest first, up to `want`. */
async function olderEvents(
  client: ApiClient,
  id: string,
  since: string | null,
  mark: Mark | null,
  want: number,
): Promise<Json[]> {
  const found: Json[] = [];
  let cursor: string | null = null;
  do {
    const path: string = `${monitorPath(id)}/events${query({ limit: mark ? PAGE_MAX : want, since, cursor })}`;
    const page = (await client.get(path)) as Json;
    found.push(...list(page.events).filter((e) => !mark || newestFirst(mark, markOf(e)) < 0));
    cursor = str(page.next_cursor);
  } while (cursor && found.length < want);
  return found;
}

async function allEvents(client: ApiClient, a: Json) {
  const since = str(a.since);
  const limit = a.limit == null || a.limit === "" ? PAGE_DEFAULT : Number(a.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_MAX) {
    throw new Error(`limit must be an integer from 1 to ${PAGE_MAX}.`);
  }
  const cursor = str(a.cursor);
  const mark = cursor ? readMark(cursor) : null;
  const account = (await client.get(BASE + query({ since }))) as Json;
  const monitors = list(account.monitors);
  // Only the monitors with something to read.
  const ids = monitors.filter((m) => (since ? m.has_new === true : m.last_event_id)).map((m) => String(m.id));
  const found: Json[] = [];
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const pages = await Promise.all(
      ids.slice(i, i + PARALLEL).map((id) => olderEvents(client, id, since, mark, limit + 1)),
    );
    found.push(...pages.flat());
  }
  found.sort((x, y) => newestFirst(markOf(x), markOf(y)));
  const events = found.slice(0, limit);
  const last = events[events.length - 1];
  return {
    events,
    nextCursor:
      found.length > limit && last ? ALL + Buffer.from(JSON.stringify(markOf(last))).toString("base64url") : null,
    newest: account.last_event_id,
    monitors: monitors.length,
  };
}

async function oneMonitorEvents(client: ApiClient, id: string, a: Json) {
  const monitor = (await client.get(monitorPath(id))) as Json;
  const params = { limit: a.limit, cursor: str(a.cursor), since: str(a.since) };
  const page = (await client.get(`${monitorPath(id)}/events${query(params)}`)) as Json;
  return {
    events: list(page.events),
    nextCursor: str(page.next_cursor),
    newest: monitor.last_event_id,
    monitors: 1,
  };
}

async function getNewVideos(client: ApiClient, a: Json): Promise<Json> {
  const id = str(a.monitor_id);
  const found = id ? await oneMonitorEvents(client, id, a) : await allEvents(client, a);
  const videos = found.events.flatMap((e) => eventVideos(e, a.timestamps === true));
  return {
    videos,
    count: videos.length,
    lastEventId: found.newest ?? str(a.since),
    nextCursor: found.nextCursor,
    monitors: found.monitors,
  };
}

// ── Create, check, delete ───────────────────────────────────────────────────

function cost(usage: Usage): Json {
  return {
    creditsSpent: usage.credits_spent ?? 0,
    ...(usage.balance != null ? { balance: usage.balance } : {}),
  };
}

async function createMonitor(client: ApiClient, a: Json): Promise<Json> {
  // The API names the channel `target`; anything left out keeps its default.
  const body: Json = { target: required(a, "channel") };
  for (const k of ["platform", "tab", "interval_minutes", "transcripts", "name", "webhook_url"]) {
    if (a[k] != null) body[k] = a[k];
  }
  const { data, usage } = await client.postWithUsage(BASE, body);
  const created = data as Json;
  const monitor = toolMonitor(created);
  return {
    monitor,
    baselineCount: created.baseline_count,
    ...(monitor.webhookSet ? { webhookSecret: created.webhook_secret } : {}),
    ...cost(usage),
  };
}

async function checkMonitorNow(client: ApiClient, a: Json): Promise<Json> {
  const { data, usage } = await client.postWithUsage(`${monitorPath(required(a, "monitor_id"))}/check`, {});
  const checked = data as Json;
  const event = checked.event as Json | null | undefined;
  const error = checked.error as Json | null | undefined;
  return {
    monitor: toolMonitor((checked.monitor ?? {}) as Json),
    newVideos: Number(checked.new_videos ?? 0),
    videos: event ? eventVideos(event, a.timestamps === true) : [],
    ...(error ? { error: { code: error.code, message: error.message } } : {}),
    ...cost(usage),
  };
}

async function deleteMonitor(client: ApiClient, a: Json): Promise<Json> {
  const id = required(a, "monitor_id");
  await client.delete(monitorPath(id));
  return { deleted: true, id };
}

export const MONITOR_TOOLS: Record<string, (client: ApiClient, args: Json) => Promise<Json>> = {
  list_monitors: listMonitors,
  get_new_videos: getNewVideos,
  create_monitor: createMonitor,
  check_monitor_now: checkMonitorNow,
  delete_monitor: deleteMonitor,
};
