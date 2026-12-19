# YT-Music-API isolated Folium adapter

This branch adds an **experimental, opt-in client adapter** for [Argha2004/YT-Music-API](https://github.com/Argha2004/YT-Music-API). It does **not** deploy the server, authorize redistribution of third-party recordings, or demonstrate a working BTS `SWIM` audio stream.

## Integration

The adapter reuses the existing Folium `search@1`, `songs@1`, and `playback.audio@1` capabilities and Folia's native HTML audio playback. No iframe, duplicate deck, audio file, upstream cookie, or server-side media proxy is introduced in Folia.

It is **hard-gated** to the isolated Pages host `https://folia-native-audio-qa.folia-one.pages.dev`. Production, desktop and all other origins ignore the adapter even if configuration is present.

On that QA host the operator may enable it explicitly in the web build:

```sh
VITE_FOLIA_YTMUSIC_API_LAB=true
VITE_FOLIA_YTMUSIC_API_BASE=https://your-controlled-authorized-audio-api.example
```

Alternatively, a trusted deployment may place `{ytMusicApiLab: true, ytMusicApiBase: "https://..."}` into `window.__FOLIA_RUNTIME_CONFIG__` **before app startup**. The API origin must have HTTPS, with localhost HTTP accepted only for local unit tests; URL credentials, paths, queries, and fragments are refused.

Registration requires a health response `{"status":"online","service":"YouTube Music REST API"}` from `/health`. A valid health response **only validates the API shape**; it is not a playback acceptance test.

The source searches `/api/search?q=...&filter=songs&limit=...` and returns `/api/stream/{videoId}` as a native playback candidate after checking the selected song ID, duration and metadata against the search result. Any actual playback depends on a separately configured upstream API.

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
