# Desktop Lyrics API

[繁體中文](lyric-api.md) · **English** · [日本語](lyric-api.ja.md) · [한국어](lyric-api.ko.md)

## Enable and connect

Enable the lyrics API from Settings in the Electron desktop app, or toggle it in the command palette. The setting is saved across restarts. The server only listens on IPv4 loopback at `127.0.0.1:32109`; use that address rather than `localhost`, which may resolve to IPv6. If the connection is refused, check that the desktop app is running, the API is enabled, and the port is free. This is not a Folia One web API.

```bash
curl --fail --silent --show-error http://127.0.0.1:32109/v1/lyric
```

## HTTP responses

| Status | Meaning |
| --- | --- |
| `GET /v1/lyric` → `200` | Success: a JSON lyric snapshot or JSON `null` (no lyrics) |
| `OPTIONS /v1/lyric` → `204` | Preflight successful; empty response |
| `404` | Unknown path |
| `405` | Unsupported method; `Allow: GET, OPTIONS` |

## Response shape, timing, and compatibility

This is a read-only snapshot. It does not expose playback position or state, the active line index, or playback controls. JSON member ordering is not guaranteed.

```ts
type LyricResponse = LyricData | null;

interface LyricData {
  offset: number;
  clipStartMs: number;
  lines: LyricLine[];
  wordByWord: boolean;
  title?: string;
  artist?: string;
}

interface LyricLine {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
  backgroundVocals?: BackgroundVocal[];
}

interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
}

interface BackgroundVocal {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
}
```

`startTime` and `endTime` use seconds; `offset` and `clipStartMs` use milliseconds. Positive `offset` delays the lyrics. Use the player’s clip position in seconds plus (clipStartMs − offset) / 1000 to determine lyric time. A clip that begins at 64.3 seconds and has played for 9 seconds corresponds to 73.3 seconds when the offset is zero. Do not modify displayed player position or duration. Treat `clipStartMs` as zero on older v1 servers that omit it.

`wordByWord: true` indicates native word timing. `false` indicates non-native timing, not precise annotations. Line-timed lyrics normally receive estimated `words`; allow an empty array anyway. Translation, romanization, and background vocals are present only when data exists. Internal identifiers, visual hints, and TTML rendering fields are not public.

### Minimal response example

```json
{
  "offset": 0,
  "clipStartMs": 0,
  "lines": [{"text": "Hello", "startTime": 1.2, "endTime": 2, "words": [{"text": "Hello", "startTime": 1.2, "endTime": 2}]}],
  "wordByWord": true
}
```

## Access limits

There is no authentication, and responses include `Access-Control-Allow-Origin: *`. Use only with trusted local clients. Do not forward the port, put it behind a public reverse proxy, or expose it to a network. Browser policies can still restrict loopback requests. Poll infrequently if your integration needs track-change notifications; the snapshot is not a live progress feed.

[Implementation and tests](../electron/lyricApi.cjs) · [HTTP contract tests](../test/unit/electron/lyricApi.test.ts)
