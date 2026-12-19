# YT-Music-API isolated Folium adapter

This branch adds an **experimental, opt-in client adapter** for [Argha2004/YT-Music-API](https://github.com/Argha2004/YT-Music-API). It does **not** deploy the server, authorize redistribution of third-party recordings, or demonstrate a working BTS `SWIM` audio stream.

## Integration

The adapter reuses the existing Folium `search@1`, `songs@1`, and `playback.audio@1` capabilities and Folia's native HTML audio playback. No iframe, duplicate deck, audio file, upstream cookie, or server-side media proxy is introduced in Folia.

It is **hard-gated** to the two isolated Pages preview hosts `https://folia-native-audio-qa.folia-one.pages.dev` and `https://engineering-ytmusic-api-isol.folia-one.pages.dev`. Production, desktop and all other origins ignore the adapter even if configuration is present.

On that QA host the operator may enable it explicitly in the web build:

```sh
VITE_FOLIA_YTMUSIC_API_LAB=true
VITE_FOLIA_YTMUSIC_API_BASE=https://your-controlled-authorized-audio-api.example
```

Alternatively, a trusted deployment may place `{ytMusicApiLab: true, ytMusicApiBase: "https://..."}` into `window.__FOLIA_RUNTIME_CONFIG__` **before app startup**. The API origin must have HTTPS, with localhost HTTP accepted only for local unit tests; URL credentials, paths, queries, and fragments are refused.

Registration requires a health response `{"status":"online","service":"YouTube Music REST API"}` from `/health`. A valid health response **only validates the API shape**; it is not a playback acceptance test.

The source searches `/api/search?q=...&filter=songs&limit=...` and checks the selected song ID, duration and metadata. Before giving the native player `/api/stream/{videoId}`, it separately probes `GET` with `Range: bytes=0-1` and requires a `206` response with an `audio/*` MIME type and a valid `Content-Range`. Redirects, JSON errors and a plain `200` are rejected. This short probe **does not prove** that the whole recording plays or stays available. Any actual playback depends on a separately configured upstream API.


## Real deployment and QA acceptance status (2026-12-19)

The independently maintained [Folia-Resolver-Lab](https://github.com/Chancecmh1019/Folia-Resolver-Lab)
contains a Cloudflare Worker that serves **one original 159-second synthesized WAV** by default.
It is **not** a hosted full YouTube Music audio library. Its separate
`/api/ytmusic/search` is catalog **metadata** only and does not populate
the native playable `/api/search` source. Treating its YouTube metadata as
if it were an available `/api/stream/{videoId}` is incorrect.

The Lab repository's GitHub Actions deploy steps were **skipped** on
2026-12-19 because `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
were not configured. A green workflow conclusion in this state means
**test succeeded, NOT Worker deployed**. Do not guess a `workers.dev` URL.

When an operator has deployed and verified an authorized Worker/API
origin, use **only** the two isolated QA sites, and set deployment env:

```text
FOLIA_YTMUSIC_API_LAB=true
FOLIA_YTMUSIC_API_BASE=https://the-real-verified-audio-api-origin.example
```

The Cloudflare Web Worker `/runtime-config.js` endpoint maps those settings
to the browser's `ytMusicApiLab` and `ytMusicApiBase` values. No URL is
exposed unless the flag is `true` and the origin is clean HTTPS without
credentials, path, query or fragment. This config is deliberately ignored
by the native adapter outside its two QA preview hosts.

Perform these checks **from the actual preview browser** (not only from CI):
1. Call the resolved API `/health` and confirm a recognized service response.
2. Search for `Folia QA`; verify one original synthesized track from the
   independently deployed Resolver-Lab; attempt single-click native playback.
3. Confirm `/api/stream/FOLIALAB001` returns real WAV bytes and seekable
   `206` with correct CORS headers; verify decoded audible PCM after 30 seconds,
   after seeking near the end and following pause/resume.
4. Confirm invalid IDs, HTML or JSON stream errors, expired URLs, 403, 429
   and non-seekable responses are rejected instead of displayed as music.
5. Do not report any commercial YouTube Music song as playable without its own
   verified full-length, third-party-authorized playback source and recording
   identity test.

The third-party [Argha2004/YT-Music-API](https://github.com/Argha2004/YT-Music-API)
is a **Node.js** service, not a drop-in Cloudflare Worker. Its README documents
reversed-engineered Innertube and audio relay behavior; a deployed health
endpoint alone does not establish licensing or guarantee audio delivery. This
integration does not implement cookie extraction, authentication bypass,
media downloading or GoogleVideo relaying.

## Qualification gates

- Verify this endpoint is legally authorized to supply the recording for a third-party player.
- Start on an independent, temporary host and confirm browser `<audio>` requests can access it.
- Search for BTS `SWIM` (ARIRANG; original 2:39). Prove recording match and full non-silent 159-second playback, not only metadata or HTTP 200/206.
- Test seeking, pause/resume, 5-10 song switches in three minutes, and at least 60 minutes of continuous playback. Record browser PCM, CORS, Range/206, errors, latency, memory and bandwidth.
- Check 403, 429, retries, expiry and operations/cost limits. Do not add shared platform cookies or bypass authentication, DRM, paywalls or regional controls.
- If any gate fails, keep the feature disabled and document NO-GO. No automatic merge or production deploy.

## Limitations and threat boundary

`YT-Music-API` is an independently maintained third-party project; its advertised unlimited official Data API quota does **not** remove YouTube CDN restrictions or guarantee uninterrupted audio playback. Its upstream source includes an optional cookie mechanism; **do not put user cookies, platform credentials or private keys into Folia's browser configuration**.

The adapter has no audio proxy and cannot repair a non-seekable or prematurely ending upstream stream. The source is a lab scaffold, not a production-ready free commercial audio provider.

## Local verification

Run the focused test from a normal Folia checkout with dependencies installed:

```sh
npm test -- test/unit/web/ytMusicApiTransport.test.ts
npm run typecheck
npm run build
```

These tests use a mock API and cannot substitute for real listening tests.
