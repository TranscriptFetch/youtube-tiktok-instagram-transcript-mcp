# Changelog

All notable changes to this project are documented here. This project follows
[Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-30

### Added

- Monitor tools, as on the hosted server: `create_monitor`, `list_monitors`,
  `get_new_videos`, `check_monitor_now` and `delete_monitor`, to watch a YouTube
  channel or a TikTok or Instagram profile for new videos. Creating a monitor
  costs 1 credit and so does every check.
- `language` on `get_transcript`: the caption track to return, on YouTube and
  TikTok. When the video has no track in it, nothing is charged and the result
  lists the languages it has.
- `language` on `search_videos` and `list_channel_videos`: the caption language
  of the transcripts that `transcripts` attaches.

### Changed

- Tool descriptions and server instructions are synced with the hosted server.
- A listing is kept when the transcripts asked for with it are refused; each row
  says why.

## [0.3.2] - 2026-12-06

### Changed

- README: links to the YouTube, TikTok and Instagram MCP server pages, and the
  free credits are a one-time 50 (they stopped refilling monthly on
  2026-11-01).
- `repository` in package.json names the repository's current address.

## [0.3.1] - 2026-10-29

### Added

- `transcripts` on `search_videos` and `list_channel_videos`: set it to N (1-5)
  and the caption transcripts of the first N videos come back in the same
  call, each cut at 12,000 characters (`truncated: true` says so). Captions
  only, so a listing never starts paid AI transcription; 1 credit per
  transcript delivered, failures free. `get_transcript` still returns a whole
  transcript and transcribes the audio when there are no captions.

### Changed

- Server instructions and the listing tools' descriptions now say that titles
  name a video and transcripts hold what was said, so a client summarizing a
  creator reads the transcripts (synced from the hosted server's card).

## [0.3.0] - 2026-10-28

### Added

- `search_channels`: find YouTube channels or playlists by keyword.
- `list_channel_playlists`: a YouTube channel's playlists or podcasts.
- The hosted server's options on the existing tools: `platform`, `upload_date`,
  `duration`, `sort` and `captions` on `search_videos`; `tab`, `sort` and
  `query` on `list_channel_videos`; `timestamps`, `markdown` and `chunks` on
  `get_transcript`. TikTok and Instagram profiles and TikTok playlists are
  listed too.
- `npm run sync-tools` regenerates the tool definitions and server instructions
  from the hosted server's public card, so the two servers stay identical.

### Changed

- Calls the v2 API. `get_transcript` follows the hosted tool: a video with no
  captions but likely speech is transcribed from its audio automatically
  (billed on delivery); `ai_fallback: true` goes straight to the audio.

## [0.2.8] - 2026-10-02

### Fixed

- AI transcription price in the `ai_fallback` description and the README: 1 credit
  per started 5 minutes of audio (the API's rate since 2026-09-23), not per
  started minute.
- The version the server reports to MCP clients and in its User-Agent was still
  0.2.6; it now matches the package.

## [0.2.7] - 2026-09-10

### Changed

- README leads with getting an API key; the `ai_fallback` description states the
  per-minute audio price of the time.

## [0.2.6] - 2026-09-10

### Changed

- Listing refresh for the brand: a production transcript API for YouTube, TikTok and Instagram. Podcast inputs (Spotify, Apple Podcasts, RSS) were retired by the API on 2026-09-10 and now answer `unsupported_platform`; the tool descriptions come from the hosted server, so no code changes here.

## [0.2.5] - 2026-08-28

### Changed

- npm listing refresh: description names the clients and the AI-transcription fallback, richer keywords, homepage points at /mcp-server. No code changes.

## [0.2.4]

- **Fixed: stale `ai_fallback` timing claim.** The argument description said AI
  transcription "starts an async job ... that takes 1-3 minutes". After
  pipeline optimizations it typically completes in ~30 seconds for short
  videos (longer videos take longer), and short media is returned inline
  rather than as a job to poll. The description now says so.
- README: the `get_transcript` row notes the typical AI-transcription time, and
  the hosted-server line notes that the hosted MCP waits inline for short-form
  AI transcription, so no polling is needed there.

## [0.2.3]

- **Fixed: the server advertised two platforms it cannot fetch.** The
  `get_transcript` description, its `video` argument description, the server
  instructions sent on initialize, the README and the npm package description
  all claimed support for X (Twitter) and Facebook. Neither has ever worked:
  the API rejects those URLs. An agent reading the tool would pick this server
  for an X or Facebook link and burn a call on a guaranteed error, so the claim
  was worse than an omission. The 0.2.1 entry below, which introduced the
  wording, is wrong for the same reason and is left in place only as the record
  of what shipped.
- The supported set is now stated exactly as it is: YouTube, TikTok, Instagram
  and direct media file URLs.

## [0.2.2]

- Server instructions now match the tool definitions. The text sent on
  initialize still described the server as YouTube-only and did not mention
  `ai_fallback` or `get_credits`, which is the first thing an MCP client reads.

## [0.2.1]

- `get_transcript` now documents the platforms it has always accepted: TikTok,
  Instagram, X, Facebook and direct media URLs alongside YouTube. The tool only
  claimed YouTube support, so MCP clients would not select it for other
  platforms even though the calls succeeded.
- Added the `ai_fallback` argument, which transcribes the audio when a video has
  no caption track. Most short-form video does not, so multi-platform support is
  not much use without it.

## [0.2.0]

- Added `get_credits`, which reports the remaining balance for the current key.
  Backed by `GET /api/v1/me`, which is never billed, so agents can check before
  spending.
- Added a Dockerfile for running the server as a container.

## [0.1.0]

Initial release.

- Stdio MCP server exposing `get_transcript`, `search_videos`, `list_channel_videos`, and `list_playlist_videos`.
- Runs via `npx transcriptfetch-mcp` with a `TRANSCRIPTFETCH_API_KEY`.
- Errors are returned to the model as tool errors rather than crashing the transport.
