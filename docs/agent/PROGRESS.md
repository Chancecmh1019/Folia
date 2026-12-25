# Folia v0.0.1-dev.7

Fork base f258e70be. Status describes automated evidence only unless explicitly verified by the owner. No release approval.

| Gate | Status | Evidence or dependency |
| --- | --- | --- |
| M1 Upload link and RPC | Passing tests | No action or alternate handler in Grid, Bravais or TUI. TrackListItem interaction and member audio fixture passed. Live playback unverified. |
| M1 First launch | Passing tests | System on fresh launch. Ignore the legacy main-process locale cache, then synchronize manual choices. |
| M1 Presentation | In progress | Confirmed the small window is Remote Control. See boundary inventory below. Device screenshots unverified. |
| M2 Input, beat grid, sections, timed words, motion, layout | In progress | Pixi host, media-time sampling, late beat grid handoff and five compositions. Targeted Vitest 577 passed. Typecheck exit 0. |
| M2 Five-template 30 second MP4 and approval | Verified by owner | Direction approved. 1280 x 720 at 24 fps. 20 changing frame pairs, matching seek, 20 live textures before and after 50 swaps. |
| M2 Four themes, fourteen templates, fitting and safety | Not started | Pixel differences, seek parity, reduced motion, hidden tab, 50 swaps. |
| M3A Diagnostics | Passing tests | Redacted API observation survives restart. Unknown browser signals stay unknown. Node 3 passed, targeted Vitest 88 passed, source types exit 0. |
| M3A Owner report, fix and 7 days on Mac | In progress | Owner declined uploading a test binary. No change to renewal. |
| M3B Inspector and remembered choices | Not started | Rejection reasons, timing and translation. |
| M3C Japanese metadata | Not started | Reuse same-recording guards and measure matches. |
| M3D Mix and uploads | Not started | Owner comparison and replay after restart. |
| M4 Pinned upstream integration | Integrated | Merged a5e21ea22 after owner approval in PR #144. Fixed Spotify Connect locale references and conflicting LRC normalization. Stroke weights stay out of the build fetch and installer. Open upstream PRs outside the pinned main history were not imported. |
| M4 Stroke, scene and beat API review | Not started | After integration. |
| M5 VJ keys | Not started | After slice approval. |
| M5 Song memory | Not started | Store seed and theme only. |
| M5 Chorus clip export | Not started | Landscape and portrait. |
| M5 Japanese readings | Not started | Reading, original and translation. |
| M5 Poster | Not started | Offscreen PNG. |
| M5 Timeline | Not started | Seek and lock shot. |
| M5 Cover direction | Not started | Palette and crop. |
| M6 Release | Not started | All gates, full checks, both desktop upgrades and explicit approval. |

## Presentation boundaries

| Destination | Handling |
| --- | --- |
| Remote title, artist, neighbors, queue and lyrics | Converted at playbackSyncBridge, playbackNeighbors and remoteQueueFeed. Search text and keys stay raw. |
| MediaSession, tray and taskbar | Labels converted by useMediaSessionBridge and playbackSyncBridge. Native UI unverified. |
| Discord and stage | Converted by playbackSyncBridge and stagePlayerSnapshot. |
| OBS | Title, artist, album and lyric display copy in useObsBrowserSourcePublisher. |
| Director and captured video | View data from useVisualizerRendererModel. Raw source tags preserved. |
| Grid, Bravais, TUI | Track labels converted in card, projection or row. Secondary collection surfaces still require review. |
| Mod API and matching | Preserve original metadata, lyrics, identifiers, cache and query text. |
| Notifications | Not yet verified across native surfaces. |

M1 evidence on Node 24.24.0: targeted Vitest (10 files, 149 passed), release and boundary checks (22 passed), npm run typecheck (exit 0).

## Historical notes

# Folia development verification

Snapshot on 2026-12-22. The two checklists use different numbering. The table uses T numbers and records the acceptance gates separately. A passing fixture is not a live account test.

| Task | Status | Evidence | Next check |
| --- | --- | --- | --- |
| T0 Baseline | IN_PROGRESS | df60f002b, npm ci and npm run typecheck passed. Baseline test collection failures under the nested worktree need investigation. | Reproduce outside the nested checkout. |
| T1 Upstream | IN_PROGRESS | git merge-tree against 20381e2ad reported conflicts. Hono 4.13.26 ported in 2e646c09d and pinned in 874ca94bc. npm run build:node --prefix sync-server passed. | Resolve conflicts in isolation after session acceptance. |
| T2 Mix | IMPLEMENTED_UNVERIFIED | 14c6508d4 and 70f8a6125, 425 YouTube Music tests passed including restored cards. | Compare 20 tracks per Mix with the account. |
| T3 Session | BLOCKED | Diagnostic change 701c47358, 423 YouTube Music tests and one redaction test passed. | Collect owner reports on macOS before choosing a renewal strategy. |
| T4 Labels | IMPLEMENTED_UNVERIFIED | 7401cbb4b, provider-specific labels and user titles. | Complete all suite and provider combinations. |
| T5 Uploads | IN_PROGRESS | c66f6d641, second-page restart regression passed with member playback fixtures. | Verify real audio and disk cache isolation. |
| T6 Metadata | TODO | No live comparison. | Audit original titles and aliases. |
| T7 Lyrics | TODO | Existing QQ support is partial. | Exercise provider errors and word timing decisions. |
| T8 Triage | IMPLEMENTED_UNVERIFIED | gh issue list and gh pr list returned 131 issues and 25 PRs. | b92ea1eed lists all 156 items. Reproduce individual reports before porting. |
| T9 Built-ins | TODO | No default changes. | Inventory built-in renderers. |
| T10 Bilingual lyrics | TODO | No rendering changes. | Prototype separate timing and layout. |
| T11 Director | BLOCKED | Design approval required before implementation. | Prepare three alternatives for owner review. |
| T12 Interaction | TODO | No interaction changes. | Test keyboard and reduced motion. |
| T13 Release | IN_PROGRESS | npm run test:formal passed 42 tests. Source and application builds passed. Three failing suites passed on rerun (316 tests). Full test runs stopped at owner request. Lint cleanup has not been rechecked. Dedicatus reported 43 registry errors. | Repeat on the final tree and run packaged smoke tests. |
| Desktop updates | IMPLEMENTED_UNVERIFIED | b018c05b6, node --test project/*.test.cjs passed 67 tests and npm run typecheck passed. | Verify notifications, cancellation and downloads on packaged platforms. Signed unattended installation is unavailable. |

## Session verification

Use the command palette to copy YouTube Music sign-in diagnostics after sign-in, after a guest response and before signing in again. A null observation means unavailable. The current run retains diagnostic observations in memory only. The expiry field is Unix time in seconds. Elapsed time is in milliseconds. Only share the redacted report.

Check at one hour, 24 hours, 48 hours and seven days. Include sleep and wake, app restart, machine restart, metadata language changes and simultaneous normal browser use. Open playlists, liked music and uploads after each event. Record unexpected prompts and failures separately.

A dedicated browser profile is approved only as a future opt-in, off by default, with deletion on logout. A browser-managed profile can refresh its own session but increases local exposure. An Electron partition offers isolation but may face embedded sign-in restrictions. A web player can retain browser playback semantics at the cost of native audio controls. Do not rotate shared sessions or assume that missing headers prove device binding.
