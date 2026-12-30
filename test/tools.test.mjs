import assert from "node:assert/strict";
import test from "node:test";
import { start } from "./fake.mjs";

const VIDEO = "https://youtu.be/dQw4w9WgXcQ";

async function withFake(answer, run) {
  const fake = await start(answer);
  try {
    await run(fake);
  } finally {
    await fake.close();
  }
}

test("the tools are listed without a key", async () => {
  const fake = await start(undefined, {});
  try {
    const { tools } = await fake.client.listTools();
    assert.equal(tools.length, 12);
    assert.equal(fake.requests.length, 0);
  } finally {
    await fake.close();
  }
});

test("a missing caption language names the tracks the video has", async () => {
  const available = [{ code: "es", name: "Spanish", auto: true }];
  await withFake(
    () => ({ status: 422, error: { code: "language_unavailable", message: "No such track.", details: { available } } }),
    async (fake) => {
      const result = await fake.call("get_transcript", { video: VIDEO, language: "fr" });
      assert.equal(result.outcome, "no_transcript");
      assert.deepEqual(result.languages, available);
    },
  );
});

test("language on a listing needs transcripts, and is refused before anything is charged", async () => {
  await withFake(undefined, async (fake) => {
    assert.match((await fake.call("search_videos", { query: "q", language: "en" })).text, /transcripts/);
    const instagram = { channel: "https://instagram.com/nasa/", transcripts: 1, language: "en" };
    assert.match((await fake.call("list_channel_videos", instagram)).text, /YouTube and TikTok/);
    assert.equal(fake.requests.length, 0);
  });
});

test("a refused batch keeps the listing", async () => {
  await withFake(
    (r) =>
      r.path.endsWith("/batch")
        ? { status: 400, error: { code: "invalid_request", message: "Bad language." } }
        : { data: { videos: [{ url: VIDEO }] } },
    async (fake) => {
      const result = await fake.call("list_channel_videos", { channel: "@a", transcripts: 1, language: "zz" });
      assert.deepEqual(result.videos[0].transcript, { outcome: "error", reason: "Bad language." });
    },
  );
});

const event = (id, monitor, at) => ({
  id,
  type: "monitor.videos",
  created_at: at,
  monitor: { id: monitor, name: null, target: "@a", platform: "youtube" },
  data: { videos: [{ videoId: id }] },
});

test("get_new_videos merges every monitor's events and pages through them", async () => {
  const events = {
    mon_a: [event("mev_5", "mon_a", "2026-12-05"), event("mev_4", "mon_a", "2026-12-04"), event("mev_1", "mon_a", "2026-12-01")],
    mon_b: [event("mev_3", "mon_b", "2026-12-03"), event("mev_2", "mon_b", "2026-12-02")],
  };
  const answer = ({ path, query }) => {
    if (path === "/api/v2/monitors") {
      const monitors = ["mon_a", "mon_b"].map((id) => ({ id, last_event_id: events[id][0].id }));
      return { data: { monitors: [...monitors, { id: "mon_quiet", last_event_id: null }], last_event_id: "mev_5" } };
    }
    const all = events[path.split("/")[4]];
    const from = Number(query.cursor ?? 0);
    const to = from + Number(query.limit);
    return { data: { events: all.slice(from, to), next_cursor: to < all.length ? String(to) : null } };
  };
  await withFake(answer, async (fake) => {
    const seen = [];
    let cursor;
    do {
      const page = await fake.call("get_new_videos", { limit: 2, ...(cursor ? { cursor } : {}) });
      assert.equal(page.lastEventId, "mev_5");
      assert.equal(page.monitors, 3);
      seen.push(...page.videos.map((v) => v.eventId));
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual(seen, ["mev_5", "mev_4", "mev_3", "mev_2", "mev_1"]);
    assert.ok(!fake.requests.some((r) => r.path.includes("mon_quiet")));
  });
});

test("monitors come back without their webhook URL; the secret only when created", async () => {
  const monitor = { id: "mon_1", options: { tab: "videos" }, webhook_url: "https://example.com/h?t=1" };
  await withFake(
    (r) =>
      r.method === "POST"
        ? { data: { ...monitor, webhook_secret: "whsec_x", baseline_count: 4 }, usage: { credits_spent: 1, balance: 9 } }
        : { data: { monitors: [monitor], limits: {} } },
    async (fake) => {
      const created = await fake.call("create_monitor", { channel: "@a" });
      assert.equal(created.webhookSecret, "whsec_x");
      assert.equal(created.creditsSpent, 1);
      assert.equal(created.balance, 9);
      assert.equal(created.monitor.webhookSet, true);
      const listed = await fake.call("list_monitors");
      assert.doesNotMatch(JSON.stringify([created, listed]), /example\.com/);
    },
  );
});
