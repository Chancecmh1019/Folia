# Responsive web preview candidate

The web client includes an original responsive getting-started guide in Traditional Chinese, English, Japanese and Korean. The browser shell respects safe-area insets and gives the narrow-screen transport more room without altering the Electron window layout.

The current checkout no longer carries dormant upstream workflow copies or the unused review-agent style guide; both remain recoverable from upstream Git history. Read-only CI builds and exercises the web client. The web preview release command requires an authenticated GitHub connection, a matching main commit and a green push run, then generates an archive and checksum.

Desktop packaging is stopped while installer and profile identifiers overlap with upstream. Android native installers are not part of this web milestone.

Latest public release: [v0.0.1-web.preview.2](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.2). The archive includes the Web frontend only.

The next engineering iteration added the requirements register. QQ lyric transport and malformed responses now remain distinct from a confirmed miss; 354 relevant mocked regressions and type checking passed. Do not infer provider availability from the Web preview archive. No live source, native platform, or performance claims were made.

Desktop profile groundwork: app settings and Chromium data now start in the independent distribution's own namespace. The Windows uninstaller no longer offers to erase application data. Synthetic profile checks and type checking passed; installer identities and real-device coexistence are not yet approved, so installer packaging remains blocked.

The desktop manifest now separates Windows app and shortcut identifiers, the macOS bundle identifier, and the Linux launcher and HiFi media-control service from upstream (`41b75b8`). Build and preview no longer request an external nickname for the Git revision by default (`25fde64`). Eleven distribution checks, 48 related unit tests, type checking, the web build, and four Chromium viewport checks passed locally. The installer gate remains closed pending native coexistence and uninstall validation. No new release or performance claim.

KuGou now keeps timed lyrics when the optional chorus lookup fails, without storing the failed lookup as a confirmed empty response (`01ae3dd`). A later lookup can recover; concurrent lookups share one request and genuine empty responses remain cached. The regression failed before the fix, and 418 related mocked tests and type checking passed afterward. No live provider or native installer was tested.

Late lyric failures can no longer clear lyrics after switching tracks or replaying the same track. Auto-matching also rechecks the active request before saving an override (`a9e8af4`). Three regressions failed before the fix; afterward 190 related mocked queue, recovery, restore and lyric tests and type checking passed. No live provider, performance or native installer was tested.

YouTube Music session retention (19c679c): HTTP 200 guest-shaped responses no longer erase a saved sign-in. Only explicit HTTP 401 on the account operation and its account check clears it. Concurrent operations share that check; a stale result cannot erase a replacement account. Failed operations are not replayed. 157 mocked tests and type checking passed; real macOS continuity and the upstream reason for the guest reply are unverified.

YouTube Music now offers an independent metadata setting: follow the interface or prefer Japanese when the provider offers a Japanese name. Recording IDs and playback clients stay unchanged. Regression fixtures cover switching, restarting, stale requests, and a cover staying distinct. Japanese display is not guaranteed for every track, and cross-source lyric matching has not changed.

Japanese and English YouTube Music names can now be used as lyric-search aliases only when the source confirms the same recording ID and a close duration. The alias round rejects different take/version markers and missing or mismatched durations, without lowering the scoring threshold or changing manual selections.

QQ lyric matching now makes at most one short extra check for an exact catalog duplicate with the same title, artist, album and nearly identical runtime. It upgrades to verified word timing only, keeps usable line timing on failure, and leaves manually selected lyrics alone. Cloud/live catalog behavior has not yet been verified.

Lyrics settings now offer Smart, QQ Music first, and QQ Music only for new automatic searches. An imported or previously saved selection stays untouched. QQ-only permits original lyrics when no reliable QQ replacement is available; it does not search another provider for a replacement.

Personally uploaded tracks are no longer discarded on owner-authenticated playlist pages when the pinned parser omits the row ID. Mixed and continued pages keep the verified upload ID without exposing it to the guest path. Private tracks open on YouTube Music; Folia-native playback and the standalone uploads library are not yet supported.

Owner-uploaded albums now appear in the album library after saved catalog albums and open their original track pages, including continuation pages. The owner-only reads preserve private recording IDs separately from similarly named catalog albums. No native stream playback or standalone all-uploads track view is included.

A separate Uploaded songs collection now opens the owner’s entire upload library. Its list and continuation cursors are restricted to the active account, including cached results from a previous account. Private recordings still play on the official YouTube Music page, not through a Folia stream.

YouTube Music Mix cards from the signed-in feed now open the account's queue instead of a guest queue. Cached pages cannot cross login sessions; an unconfirmed response is not silently replaced with guest radio. Folia Personal FM is unchanged. The reproduced regression, 395 mocked YouTube Music tests and type checking passed. Real account comparisons and a release are still pending.

Windows x64 qualification built, installed and ran the actual local-only player in CI. It imported a generated WAV/LRC pair offline, played, sought to the expected lyric, paused, and uninstalled while preserving both fixture profiles. The comparison installation was a fixture, not the original app. [Qualification run](https://github.com/Chancecmh1019/Folia/actions/runs/49304328567). Integration does not ship an installer.

Opening a Personal FM scene no longer changes the current stream while the new selection is loading. The scene becomes active only when its queue takes over; a superseded or canceled launch leaves the previous mode intact. 190 related local tests and type checking passed. Live provider and native-window handoff validation are not part of this change.

A desktop window rebuild now carries the playing station and its accepted scene. If the new catalog no longer offers that scene, the mode falls back to default. A delayed Stage handoff cannot replace a song selected in the new window. 213 simulated playback and Electron handoff checks plus type checking passed; no native installer or live source was tested.

The first integrated candidate combines verified playback, lyric import, and library-wall changes with the desktop handoff stack. Candidate Web artifacts are built and verified from a pinned revision. This is not a published release or a native installer.


## Desktop release candidate: YouTube Music catalog language

In desktop settings, choose Auto (follow app language), Japanese, Korean, Traditional Chinese, Simplified Chinese, or English. The choice persists and refreshes catalog pages without changing the app language, account, or audio transport. Localized names depend on what YouTube Music returns. This does not change lyric matching and is not included in Web Preview 2.

## Lyric canvas quality presets

Animation and performance settings offer Economy, Balanced and Detail presets for Canvas and WebGL lyric styles. Each changes canvas resolution and anti-aliasing together. Manual adjustments stay available and appear as custom settings; style-specific overrides still take precedence. The settings-flow regression verifies that manual settings persist on reopening. No device performance or release claim.

### Batch editing artist credits

Selected tracks can be assigned ordered artist credits in the existing folder batch editor. The preview displays replacements before applying them, and the last batch can be undone during the same session if its assignments have not changed. The operation changes only the Folia library, not audio files, embedded tags or album assignments. Focused local UI and data tests passed. No native installer or release was produced for this change.

### Batch numbering within one disc

The folder editor can preview consecutive track numbers in the displayed selection order, starting at a chosen number. It rejects mixed-disc selections and can undo the most recent edit if the track numbers have not since changed. The operation is library-only and does not modify audio files, tags or unselected tracks. Focused local UI and persistence tests passed.

### Local image overrides in the metadata editor

Users can select a PNG or JPEG, compare it with the current cover and apply it to the Folia library. The editor verifies image format, size and decoding before saving. The image stays separate from the original media; removing the override restores the previous cover source. Local component and persistence tests passed with a controlled image decoder. No embedded tag writing or new release is included.

Guest playback (C11): builders can opt into an isolated Audius Web preview. Public tracks can be searched and played without a source account when the provider permits it. The preview links to the provider's terms and privacy policy; it does not keep Audius tracks in permanent Folia collections. Simulated browsing and playback verified the notice, temporary search artwork and app storage behavior. The public website and GitHub Releases are unchanged.
