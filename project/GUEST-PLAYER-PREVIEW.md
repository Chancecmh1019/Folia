# Experimental guest playback surface

This branch keeps a visible ytify player experiment behind
`VITE_FOLIA_YTIFY_GUEST_PREVIEW=true`. The flag is off by default on Web and
desktop; do not enable it on the published dev.2 deployment. From a local
opt-in build, open Folia Search and choose **ytify guest player (experimental)**.
The experimental entry only opens the allowlisted provider origin in a visible
sandboxed frame. It never reads credentials, extracts audio, relays streams,
or scrapes the child frame. Closing the surface or hiding the document removes
the frame, and opening it pauses Folia playback first.

## Evidence and bounded acceptance

- On ytify's own public page, the Songs filter found PENTAGON — Coward
  (`Ggaks-34Fuc`, 03:32), without sign-in. The player's clock advanced to 00:31.
  Pause held the clock; a 15-second seek moved it to 00:46. The source's lyrics
  panel rendered Korean text. This was not an embedded Folia playback test.
- The Folia trial reuses the regular Search surface, dialog style, and original
  effects without altering them. The embedded service controls playback and its
  own lyrics. It does not publish a supported time/audio interface to Folia;
  therefore the trial must not be advertised as Folia lyric synchronization,
  QQ matching for the embedded track, or audio-reactive Folia effects.
- Existing local and supported-source playback and the native lyric-selection
  modes (Smart / QQ first / QQ only) are unchanged. For any future supported
  player interface, feed verified recording title, artist, duration and clock
  into the existing matcher; never pair an alternate recording's timing.
- Before public enablement: test the exact frame with mobile and desktop
  layouts, original track identity, playback, pause/seek, source lyrics, close
  while playing, and provider permission. If the provider blocks framing or
  the test runner cannot reach it, report that accurately; do not override
  frame or media protections. SoundCloud's documented Widget is an independent
  candidate with supported progress, seek and track metadata events.
