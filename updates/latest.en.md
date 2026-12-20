# Folia v0.0.1-dev.4

This release improves YouTube Music account recovery, localized lyric matching, documentation and Folium module compatibility.

[v0.0.1-dev.3 → v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.3...v0.0.1-dev.4)

## Features

- `feat(folium):` Support Folium 2.3 modules
  The host exposes Folium 2.3, including provider-defined sign-in forms and the Web source API version. Existing module signature and compatibility checks remain in force.
- `feat(docs):` Redesign the project and documentation entry points
  The redesigned repository pages present the player, platform downloads, guides and attribution in English, Traditional Chinese, Japanese and Korean.

## Fixes

- `fix(ytm):` Add account-scoped playback actions for uploads
  Desktop attempts playback only for uploads listed for the current account and keeps a YouTube Music player action available. Actual playback with a real account has not been verified for this release.
- `fix(ytm):` Make upload-list failures recoverable
  Grid, Bravais and terminal-style views no longer treat temporary account-read failures as empty lists. Retry keeps previously loaded tracks and resumes from the failed page.
- `fix(ytm):` Verify session rejection before signing out
  An independent account check distinguishes confirmed sign-out from temporary failures. Retry is limited to eligible reads; writes are not replayed. Repeated optional metadata lookups pause briefly after failure.
- `fix(ytm):` Keep personal Mixes on the account route
  Personal Mix entries from the signed-in feed retain their account context and are not substituted with guest results when validation fails.
- `fix(ytm):` Honor catalog language and alternate artist credits
  Explicit Japanese metadata uses the Japanese catalog preference. Lyric matching can retry with an alternate title or artist credit for the same catalog recording.
- `fix(lyrics):` Honor the QQ Only setting throughout lookup
  When QQ Only is selected, Folia no longer flashes or retains lyrics cached from another source if QQ has no match. Recording and version checks remain in place.
- `fix(i18n):` Polish Traditional Chinese and Folia diagnostics
  Traditional Chinese terminology is refined across the interface, bundled sources and tool messages. Build diagnostics show Folia branding and retain the revision for support.

## Platform scope

- `scope(release):` Separate four-platform release checks from live account tests
  The release targets Windows x64, macOS Apple silicon, Linux x64 and Web. It adds no guest YouTube Music streaming to Web, and automatic installation remains disabled.
