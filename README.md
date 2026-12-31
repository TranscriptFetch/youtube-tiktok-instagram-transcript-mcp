<p align="center">
  <img src="https://raw.githubusercontent.com/TranscriptFetch/youtube-tiktok-instagram-transcript-mcp/main/assets/logo.png" alt="TranscriptFetch" width="84" height="84" />
</p>

# TranscriptFetch MCP Server: YouTube, TikTok and Instagram transcripts

[![Emerging in Awesome AI Agents](https://img.shields.io/badge/Emerging_in-Awesome_AI_Agents-0969da)](https://nipunaranasinghe.github.io/awesome-ai-agents/#emerging?q=TranscriptFetch)

A [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server that gives Claude, Cursor and any other MCP client the transcript of a YouTube, TikTok or Instagram video from its URL: the video's captions or subtitles with timestamps, or an AI transcription of the speech when it has none. It runs on the [TranscriptFetch API](https://transcriptfetch.com/?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp), a production transcript API. Fetch transcripts, search videos, list channels, profiles and playlists, and check your credit balance.

## Get an API key

1. Create a free account at [transcriptfetch.com](https://transcriptfetch.com/sign-up?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp). No card needed.
2. Open [Dashboard, then API keys](https://transcriptfetch.com/app/keys?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp) and create a key. It starts with `tf_live_`.
3. Put it in `TRANSCRIPTFETCH_API_KEY` in the client configuration below.

Every new account gets 50 free credits. Failures are free: a fetch that returns no transcript is never charged.

Runs locally over stdio and calls the TranscriptFetch API with your key. Prefer a hosted, remote server? Point your client at `https://transcriptfetch.com/mcp` instead (OAuth or API key). The hosted server waits inline for short-form AI transcription, so no polling is needed there.

## Tools

| Tool | What it does |
|---|---|
| `get_transcript` | Transcript for a video: YouTube, TikTok, Instagram, or a direct media URL. When a video has no captions but has speech, the audio is transcribed automatically; `ai_fallback: true` goes straight to the audio. Optional `markdown` (timestamped, linked paragraphs), `chunks` (about 500 tokens each, for a vector store) and `timestamps: false` for text only |
| `search_videos` | Search YouTube (default), TikTok or Instagram. On YouTube, filter by `upload_date`, `duration` and `captions`, and `sort` by views |
| `search_channels` | Find YouTube channels (default) or playlists by keyword |
| `list_channel_videos` | A YouTube channel's videos, Shorts or live streams (`tab`), sorted newest, popular or oldest, or searched with `query`; also a TikTok or Instagram profile |
| `list_channel_playlists` | A YouTube channel's playlists, or its podcasts |
| `list_playlist_videos` | A YouTube or TikTok playlist's videos |
| `get_credits` | Remaining credit balance for the key. Never billed |
| `create_monitor` | Watch a YouTube channel or a TikTok or Instagram profile for new videos, on a schedule |
| `list_monitors` | The account's monitors and its limits. Free |
| `get_new_videos` | The new videos the monitors found, with transcripts when the monitor delivers them. Free |
| `check_monitor_now` | Run one monitor's check at once |
| `delete_monitor` | Remove a monitor |

`search_videos` and `list_channel_videos` can return transcripts with the list: set `transcripts` to 1 to 5. On YouTube and TikTok, `language` picks the caption track, there and on `get_transcript`.

These are the same twelve tools, with the same inputs, as the hosted server at `https://transcriptfetch.com/mcp`: `npm run sync-tools` regenerates them from its public card.

Pricing is per successful result: a caption fetch or a video list costs 1 credit, and AI transcription of the audio costs 1 credit per started 5 minutes of audio, charged only on delivery. Failed, blocked and empty results are never charged, which matters on short-form video where many clips have no speech at all.

Monitors are different: creating one costs 1 credit, and so does every check, whether or not it finds anything. A check whose listing fails is free. Without a paid plan you can have 5 monitors, checked at most daily; any paid plan allows 100, checked as often as every 15 minutes.

## TikTok video transcripts

Give `get_transcript` a TikTok video URL, a `vm.tiktok.com` or `vt.tiktok.com` share link, or the text TikTok's share button copies, and it returns the transcript with timestamps: from the video's captions and subtitles when it has them, or transcribed from the audio when it has none. `search_videos` searches TikTok, `list_channel_videos` lists a TikTok profile's videos and `list_playlist_videos` a TikTok playlist's, so Claude or Cursor can pull a batch of TikTok transcripts in one conversation. More on the [TikTok MCP server](https://transcriptfetch.com/tiktok-mcp-server?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp) page.

## Install

No install needed. Run it on demand with `npx`:

```bash
TRANSCRIPTFETCH_API_KEY=tf_live_... npx -y transcriptfetch-mcp
```

Or install globally:

```bash
npm install -g transcriptfetch-mcp
```

Requires Node 18+.

### Run from source

```bash
git clone https://github.com/TranscriptFetch/youtube-tiktok-instagram-transcript-mcp
cd youtube-tiktok-instagram-transcript-mcp && npm install && npm run build
```

Then point your client at the built entrypoint with `"command": "node"` and
`"args": ["/absolute/path/to/youtube-tiktok-instagram-transcript-mcp/dist/index.js"]`.

## Client configuration

### Claude Desktop

Add this to `claude_desktop_config.json` (Settings then Developer then Edit Config):

```json
{
  "mcpServers": {
    "transcriptfetch": {
      "command": "npx",
      "args": ["-y", "transcriptfetch-mcp"],
      "env": { "TRANSCRIPTFETCH_API_KEY": "tf_live_..." }
    }
  }
}
```

### Claude Code

Add the hosted server with one command:

```bash
claude mcp add --transport http transcriptfetch https://transcriptfetch.com/mcp \
  --header "Authorization: Bearer tf_live_..."
```

### Cursor

Add the same block under `mcpServers` in your Cursor MCP settings (`~/.cursor/mcp.json`).

Restart the client, and the twelve tools appear.

### Gemini CLI

This repository is also a Gemini CLI extension. It connects to the hosted server at `https://transcriptfetch.com/mcp`:

```bash
gemini extensions install https://github.com/TranscriptFetch/youtube-tiktok-instagram-transcript-mcp
```

Then run `/mcp auth transcriptfetch` in Gemini CLI to sign in with your TranscriptFetch account. The hosted server has the same tools, listed at [transcriptfetch.com/docs/mcp](https://transcriptfetch.com/docs/mcp).

## Example

Once connected, ask your assistant naturally:

> Get the transcript for https://youtu.be/aircAruvnKk and summarize the key points.

> Search YouTube for "how transformers work" and list the top 5 videos.

> List the latest videos from @lexfridman and pull the transcript of the newest one.

> Get the transcripts of the five newest TikTok videos from @nasa and summarize what each one covers.

> How many TranscriptFetch credits do I have left?

> Anything new on the channels I am monitoring?

The assistant picks the matching tool and works from the returned transcript or video list.

## Configuration

| Env var | Required | Default |
|---|---|---|
| `TRANSCRIPTFETCH_API_KEY` | yes | none |
| `TRANSCRIPTFETCH_BASE_URL` | no | `https://transcriptfetch.com` |

## Docker

The server speaks MCP over stdio, so there is no port to expose. `-i` is
required: without an attached stdin the transport closes immediately and the
container looks like it crashed.

```bash
docker build -t transcriptfetch-mcp .
docker run --rm -i -e TRANSCRIPTFETCH_API_KEY=tf_live_... transcriptfetch-mcp
```

## Links

- What the server does on each platform: [YouTube MCP server](https://transcriptfetch.com/youtube-mcp-server?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp), [TikTok MCP server](https://transcriptfetch.com/tiktok-mcp-server?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp) and [Instagram MCP server](https://transcriptfetch.com/instagram-mcp-server?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp)
- API docs: https://transcriptfetch.com/docs?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp
- MCP docs: https://transcriptfetch.com/docs/mcp?utm_source=github&utm_medium=mcp&utm_campaign=youtube-tiktok-instagram-transcript-mcp
- Node SDK: https://github.com/TranscriptFetch/transcript-api-node
- Python SDK: https://github.com/TranscriptFetch/youtube-transcript-api-python

## License

MIT
