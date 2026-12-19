# Upstream issue intake

Reviewed 2026-12-14. Open reports are triage inputs, not reproduced defects in this distribution.

| Reference | Triage | Next verification |
| --- | --- | --- |
| [#1478](https://github.com/chthollyphile/folia-major/issues/1478) | Lyrics provider error classification | QQ boundary fixed in 8e005b1, verified with synthetic missing metadata, empty success, offline, HTTP error and malformed-body cases. Related KuGou audit found a separate chorus-cache fault and verified recovery from mocked failure in 01ae3dd. Independent host regression: stale lyric failures can no longer clear the next request, including a replay of the same song (a9e8af4). Current-track fallback, error messaging and cross-provider UI remain open. |
| [#1495](https://github.com/chthollyphile/folia-major/issues/1495) | Provider login reliability | Verify official integration behavior without collecting user credentials. |
| [#621](https://github.com/chthollyphile/folia-major/issues/621) | Desktop media control | Independent Linux MPRIS name and desktop launcher pass synthetic checks; validate coexistence and playback controls on native platforms. |

Upstream main remained at 72aba91 at review. [PR #1494](https://github.com/chthollyphile/folia-major/pull/1494) is already in the baseline. [PR #1442](https://github.com/chthollyphile/folia-major/pull/1442) is open; assess stale analysis writes with local fixtures before adoption. [PR #1496](https://github.com/chthollyphile/folia-major/pull/1496) is open and touches wallpaper input, outside the current profile change. No upstream patch was imported.

- **P0:** User reported more than five unexpected macOS sign-outs on December 14; the sanitized log shows the app deleted the stored web session. [Upstream discussion #1140](https://github.com/chthollyphile/folia-major/discussions/1140) is related, but its original reporter identified Windows. Current branch reproduced destructive handling of ambiguous guest replies, now fixed in 19c679c; no live macOS verification.
- **P1/P2 next:** [#1466](https://github.com/chthollyphile/folia-major/issues/1466) Japanese metadata/lyric matching; word-level lyric preference; [#1465](https://github.com/chthollyphile/folia-major/issues/1465) private uploads; verify whether account-specific Mix can be sourced legitimately. These are separate, unverified work items.

- **P2 Mix:** Existing signed-in feed cards opened through the guest-only `mix` path. A synthetic fixture reproduced the mismatch. Issued cards now use the current account route and a session-scoped cache; neither their `RD` prefix nor the account route establishes personalization. Keep Folia Personal FM separate. Real account comparison pending.

- [PR #1199](https://github.com/chthollyphile/folia-major/pull/1199): independently reproduced a home-card request persisting its Personal FM scene before playback and retaining it after supersession. The card now commits its selection at the exact queue landing. Queue restore, Stage, and other mode switches remain separate work. No upstream patch was imported.

- [PR #1199](https://github.com/chthollyphile/folia-major/pull/1199) desktop handoff: independently reproduced accepted station scenes resetting to default and delayed Stage handoff interrupting a newer play. Preserve the active station scene on handoff, validate it when the catalog arrives, and let the listener’s newer song stand. Only the current queue’s provider can restore a station.

- **YouTube Music signed-in catalog regression:** The distribution added an independent metadata preference in #31. Upstream baseline `72aba91dc` has no equivalent legacy key. Grant `ytm-metadata-language` to the built-in YTM source so its existing scoped store can serve library and Explore reads and persist the preference. The real host API rejects access from unrelated sources. The 412 local YTM tests use synthetic service replies. Live Windows QR sign-in and macOS session persistence remain open.

- [#1509](https://github.com/chthollyphile/folia-major/issues/1509): selecting a single filtered grid result now passes the full playable playlist to the player for pointer and keyboard selection. Bulk actions still use the filtered results. The side list already used the full playable playlist.

- [#1510](https://github.com/chthollyphile/folia-major/issues/1510): recommendations read bounded pages of the signed-in home feed independently of Explore. Mixes keep the authenticated route and recommended albums retain their collection type. The latest implementation uses synthetic responses for account provenance and pagination; live same-account comparison remains pending.
- [#1465](https://github.com/chthollyphile/folia-major/issues/1465): the user confirmed Windows sign-in and private-upload listing. Grid, Bravais, and TUI expose the exact track’s official YouTube Music playback page. Direct audio playback inside Folia Player remains outstanding.

- Intake enumeration on 2026-12-19 returned 744 Issues and 683 pull requests across open and closed states. This is a title and state inventory. It does not establish reproduction, applicability, or resolution for every entry. The current draft records the specific fixes for #1465, #1509, and #1510 above.
