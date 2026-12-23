# Folia v0.0.1-dev.6

Changes in Folia v0.0.1-dev.6 since v0.0.1-dev.5.

## Features

- `feat(visualizer):` Compose bilingual lyrics in Director
  Opt in to six bilingual lyric styles, preserve chorus layouts, save poster frames and share section plans without embedding lyrics.

## Fixes

- `fix(ytm):` Keep Mixes and radio on the signed-in account
  Use the signed-in account for restored Mix links and song radio rather than substituting a guest queue. Real-account personalization has not been verified.
- `fix(ytm):` Keep redacted session evidence across restarts
  Keep a bounded, redacted history of sign-in and recovery signals, suppress repeated evidence, and prompt for renewed sign-in after repeated inconclusive requests without treating them as a confirmed sign-out.
- `fix(ytm):` Keep private uploads out of shared track caches
  Skip generic played-track and resource caching for private uploads, and clean audio file extensions and numbered filename prefixes from upload titles. Native playback with a real account is still unverified.
- `fix(lyrics):` Match lyrics across catalog languages without changing recordings
  Try alternate Japanese and English credits for the same track, verify the recording edition and reuse the same matching logic during playback and prefetch.
- `fix(sources):` Clarify source build and packaging errors
  English diagnostics identify missing dependencies, invalid entry points and package limits; tests and Folium capability documentation cover the matching contract.
- `fix(ponder):` Report cycles in derived anchors
  Report the anchor chain when a derived Ponder anchor depends on itself.

## Platform scope

- `scope(release):` Keep platform and account limits explicit
  Targets Windows x64, macOS Apple silicon, Linux x64 and Web. No guest YouTube Music streaming or unattended installation is added.
