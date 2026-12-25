# Folia v0.0.1-dev.7

Changes in Folia v0.0.1-dev.7 since v0.0.1-dev.6.

- Release channel: Dev (prerelease)
- [Compare changes since v0.0.1-dev.6](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.6...v0.0.1-dev.7)

## Features

- `feat(director):` Render five lyric compositions on the shared Pixi stage
  Director runs five compositions using playback time and chorus ranges, with an optional beat-cut effect. This is not the full planned template set.
- `feat(visualizer):` Draw sung characters in stroke order
  Supported lyric scenes can write CJK glyphs, including hiragana. Stroke shapes follow the displayed font weight and cache independently; already-started lines retain their timing.
- `feat(visualizer):` Add daylight and snowy views to Nebbia
  Choose the view outside independently from the glass. In the snowy street, snowfall and bus motion can follow the vocals and kick drum when stem analysis is available.
- `feat(library):` Improve local cover matching
  A track without a cover can use its local album art. Batch matching can optionally replace covers with matching online editions and lets you review candidates whose artist differs; audio-file tags are not rewritten.
- `feat(library):` Choose the wide Bravais home info strip
  Switch the wide-screen home strip between the two-column layout and the narrow spine without changing the horizontal strip.
- `feat(windows):` Register Windows media controls from Folia
  An optional desktop setting lets Folia register Windows media controls instead of Chromium and choose the cover resolution. Restart to apply.
- `feat(spotify):` Add opt-in Spotify Connect controls
  Desktop Connect is off by default. It supports device handoff, remote queue and playlist actions, volume and state synchronization; connection recovery respects proxy settings, timeouts, and backoff. Live-account interoperability was not verified.
- `feat(folium):` Expand source and scene capabilities in Folium 2.5
  Mods can read stored analysis and live audio measurements, list player scenes, and switch scenes with permission. Source-defined sign-in forms and playback cover URLs are supported.

## Fixes

- `fix(language):` Follow the system language and preserve original track text
  First launch follows the system language and manual choices take priority. Traditional Chinese display conversion reaches remote control, system media, stage, Discord and OBS views without modifying source metadata or query keys; tracks can retain their original script.
- `fix(library):` Keep filtered views distinct from the playback queue
  Clicking a track in a filtered list plays the entire collection by default. An opt-in setting queues only visible results; bulk play, shuffle and add-to-queue still respect the filter.
- `fix(ytm):` Remove the extra link from private-upload playback
  Private uploads use Folia’s existing playback entry rather than offering a second player link. Real-account audio playback and desktop upgrades are still unverified.
- `fix(ytm):` Distinguish unknown sign-in signals after restart
  Retain redacted API observations after restart and mark unavailable browser signals as unknown. This adds diagnostics, not a new session renewal mechanism.
- `fix(lyrics):` Handle additional LRC timestamps and embedded SYLT
  Normalize whole-second and doubled-bracket timestamps, including consecutive timestamps at the start of a line. Merge embedded word-level SYLT into lines with the updated metadata reader.
- `fix(wallpaper):` Allow text entry in wallpaper mode
  Focus opens a separate text-entry overlay that returns typed text to the wallpaper field without locking the main wallpaper surface.
- `fix(updater):` Discard stale Windows differential update maps
  Remove cached update block maps that do not match the installer and keep updater diagnostics in a dedicated log.
- `fix(build):` Restore four-language coverage after upstream integration
  Fill missing Traditional Chinese, Japanese and Korean interface entries, localize legacy mod labels, and update the local library guide without relaxing validation.

## Platform scope

- `scope(release):` Keep platform and account limits explicit
  Targets Windows x64, macOS Apple silicon, Linux x64 and Web. No guest YouTube Music streaming or unattended installation is added. No optional upstream providers outside the reviewed integration were added.
