# Responsive web preview candidate

The web client includes an original responsive getting-started guide in Traditional Chinese, English, Japanese and Korean. The browser shell respects safe-area insets and gives the narrow-screen transport more room without altering the Electron window layout.

The current checkout no longer carries dormant upstream workflow copies or the unused review-agent style guide; both remain recoverable from upstream Git history. Read-only CI builds and exercises the web client. The web preview release command requires an authenticated GitHub connection, a matching main commit and a green push run, then generates an archive and checksum.

Desktop packaging is stopped while installer and profile identifiers overlap with upstream. Android and iOS native installers are not part of this web milestone.

Published: [Web Preview 1](https://github.com/Chancecmh1019/Folia/releases/tag/v0.8.4-web.preview.1) passed [CI](https://github.com/Chancecmh1019/Folia/actions/runs/49273314828) and download checksum verification. It contains the Web front end only.

The next engineering iteration added the requirements register. QQ lyric transport and malformed responses now remain distinct from a confirmed miss; 354 relevant mocked regressions and type checking passed. This provider change is not included in Web Preview 1. No live source, native platform, or performance claims were made.

Desktop profile groundwork: app settings and Chromium data now start in the independent distribution's own namespace. The Windows uninstaller no longer offers to erase application data. Synthetic profile checks and type checking passed; installer identities and real-device coexistence are not yet approved, so installer packaging remains blocked.

The desktop manifest now separates Windows app and shortcut identifiers, the macOS bundle identifier, and the Linux launcher and HiFi media-control service from upstream (`41b75b8`). Build and preview no longer request an external nickname for the Git revision by default (`25fde64`). Eleven distribution checks, 48 related unit tests, type checking, the web build, and four Chromium viewport checks passed locally. The installer gate remains closed pending native coexistence and uninstall validation. No new release or performance claim.

KuGou now keeps timed lyrics when the optional chorus lookup fails, without storing the failed lookup as a confirmed empty response (`01ae3dd`). A later lookup can recover; concurrent lookups share one request and genuine empty responses remain cached. The regression failed before the fix, and 418 related mocked tests and type checking passed afterward. No live provider or native installer was tested.

Late lyric failures can no longer clear lyrics after switching tracks or replaying the same track. Auto-matching also rechecks the active request before saving an override (`a9e8af4`). Three regressions failed before the fix; afterward 190 related mocked queue, recovery, restore and lyric tests and type checking passed. No live provider, performance or native installer was tested.

The Windows qualification run reached the installed app but stopped when an optional startup dialog disappeared before Playwright could click it. The test now rechecks the current UI and continues only after clicking the actual library control. Local Chromium verified the absent, persistent and withdrawn dialog cases and the full offline WAV/LRC flow. The installed Windows rerun remains required; no release or playback change was made.

The following Windows run reached the imported folder card but did not see the track in the detail view. Qualification now enters the folder via its supported keyboard action and checks a visible track before playback. Both local Chromium desktop sizes passed the complete offline flow; Windows installed verification remains pending.

Windows run 7 reached the imported track. Playwright selected the native titlebar Play control instead of the track’s Play button. The scoped track-control test passed the entire offline flow with an obstructed titlebar decoy in Chromium. No player changes or Windows playback acceptance yet.
