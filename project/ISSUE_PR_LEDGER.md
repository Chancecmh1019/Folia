# Upstream issue intake

Reviewed 2026-12-14. Open reports are triage inputs, not reproduced defects in this distribution.

| Reference | Triage | Next verification |
| --- | --- | --- |
| [#1478](https://github.com/chthollyphile/folia-major/issues/1478) | Lyrics provider error classification | QQ boundary fixed in 8e005b1, verified with synthetic missing metadata, empty success, offline, HTTP error and malformed-body cases. Related KuGou audit found a separate chorus-cache fault and verified recovery from mocked failure in 01ae3dd. Independent host regression: stale lyric failures can no longer clear the next request, including a replay of the same song (a9e8af4). Current-track fallback, error messaging and cross-provider UI remain open. |
| [#1495](https://github.com/chthollyphile/folia-major/issues/1495) | Provider login reliability | Verify official integration behavior without collecting user credentials. |
| [#621](https://github.com/chthollyphile/folia-major/issues/621) | Desktop media control | Independent Linux MPRIS name and desktop launcher pass synthetic checks; validate coexistence and playback controls on native platforms. |

Upstream main remained at 72aba91 at review. [PR #1494](https://github.com/chthollyphile/folia-major/pull/1494) is already in the baseline. [PR #1442](https://github.com/chthollyphile/folia-major/pull/1442) is open; assess stale analysis writes with local fixtures before adoption. [PR #1496](https://github.com/chthollyphile/folia-major/pull/1496) is open and touches wallpaper input, outside the current profile change. No upstream patch was imported.
