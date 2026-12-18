# Web YouTube player validation

This is a separate, opt-in **official YouTube video player**, not another
YouTube Music source. On a Web build, set `VITE_FOLIA_YOUTUBE_EMBED=true` at
build time. In Search, open **Official YouTube player** and paste a public
YouTube Music or YouTube video link. Folia waits for an explicit submission
before loading a visible privacy-enhanced iframe. Use the controls inside
the frame; closing the dialog or hiding the page removes the player. The
embedded video is never an audio-only track in Folia's library or queue.
The search link opens YouTube Music itself, not an in-Folia catalog.
Release builds should keep the flag unset pending live acceptance.

The app does not fetch stream URLs, impersonate a client, relay cookies,
override embed restrictions, or alter the desktop YouTube Music provider.
Synchronized Folia lyrics, platform search, and continuous queuing are not
part of this playback surface. The fixed video identity comes only from
the listener's link; search labels, title similarity, and durations do not
prove that two editions share a recording.

## Evidence and blockers

- YouTube oEmbed reported `Ggaks-34Fuc` as “Coward” by “PENTAGON - Topic”;
  `ZEjlls0-4Ag` is the official music video, not an interchangeable
  catalog ID. Both gave IFrame API error 150 in a clean guest Chromium
  context. A commercial control (`JGwWNGJdvx8`) returned the same error.
- Google's documented player example (`M7lc1UVf-VE`) initialized with the
  correct title and duration, but the cloud environment could not load the
  media segments. The play clock stayed at zero. These probes do not prove
  full playback, working seek, synchronized lyrics, or Taiwan availability.
- The interaction test uses an inert external iframe fixture. It tests
  routing and teardown, not provider audio. Positive release acceptance
  requires an allowed recording on a real browser and eligible network:
  confirm identity, play audibly for 30 seconds, pause, seek and switch.
- Folia desktop already depends on YouTube.js (InnerTube) and googlevideo
  (SABR). Neither is an official Web audio entitlement. Metrolist is
  another application-level client; it is not a public service integration.
  Music Assistant is a server; the investigated free provider resolves
  media through yt-dlp with changing guest-client behavior, not an
  official guest stream API. Do not import its extraction or rely on shared
  sessions.
- Potential next route: SoundCloud official Widget for platform-permitted
  tracks, or public search and streams through SoundCloud's documented
  client-credentials flow with a provisioned developer application.
  Soundkitten's scraped web credentials are not the recommended transport.
  No original licensed SoundCloud listing or playback was verified for Coward.
- Official YouTube video search inside Folia would require a YouTube Data
  API key configured as a server secret, plus quota controls and eligibility
  checks. The Data API is a YouTube video catalog, not a YouTube Music
  audio API, and a key does not override an embed restriction. The
  official iframe itself requires no Folia server or listener credentials
  for eligible content. Existing hosting has not changed.
