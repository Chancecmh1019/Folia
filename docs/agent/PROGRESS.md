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
