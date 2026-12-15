# Folia release train

CI candidates are not GitHub Releases. Record the complete source SHA, checkout exactly that commit, run the candidate checks, and verify its checksum and source manifest before relying on the artifact. Use reviewed PRs for main. Do not use a candidate to change native eligibility.

The independent distribution uses SemVer. Determine the next unused tag from GitHub history: patch for compatible bug fixes, minor for new compatible functionality, major for breaking changes. Use beta or rc for test milestones. For an actual release, commit the version through npm package/lock metadata, verify the derived application and Electron versions, check each supported platform manifest and changelog, then rebuild the final SHA. Never retag a published artifact. Scope every release and its distribution instructions accurately.

The scheduled manager evaluates a coordinated release or no release daily at 17:00 Asia/Taipei. For a stable release, require all five targets (Web, Windows, macOS, Linux, Android) at one source SHA and public version. A scoped prerelease may distribute only verified packages, with omissions stated. Review exact package receipts and linked acceptance evidence. Internal artifacts do not qualify by their existence alone. A seven-day gap prompts a blocker review, not forced publication. The engineering watchdog is not a publisher. Use the same persistent computer and the kernel flock via `project/with-folia-repository-lease.sh` for mutations. A diagnostic owner record identifies the operation, not ownership. Across computers or unverified writers, defer any conflicting mutation. GitHub workflow concurrency only protects runs; it is not a Git write lock.

## Bootstrap branch audit

Remote main: `13b87711fac774bbcab551f230907d55714cce62`. Counts are commit ancestry, not unique code; overlapping histories are accounted for in the disposition.

| Engineering branch | Head | Merge base | Ahead / behind | Disposition |
|---|---|---|---|---|
| automix-scope | `91850f009` | `13b87711f` | 21 / 0 | Import code and tests from 91850f0; exact CI 49334214367 passed. |
| bravais-cull | `610edfe73` | `13b87711f` | 21 / 0 | Included through the seam-wheel stack; exact CI 49329189290 passed. |
| bravais-seam-wheel | `fb274cd65` | `13b87711f` | 23 / 0 | Import stack through fb274cd; exact CI 49338388562 passed; physical trackpad not verified. |
| desktop-fm-handoff | `b92927e98` | `13b87711f` | 22 / 0 | Candidate base, exact Distribution CI 49340655495 passed. Native handoff only mocked. |
| fm-accepted-scene | `68330354b` | `13b87711f` | 21 / 0 | Ancestor of the candidate, exact Distribution CI 49338913152 passed. |
| h07-profile-isolation | `09b1a15af` | `09b1a15af` | 0 / 7 | Superseded by later independent desktop identity and scoped installs; do not merge it twice. |
| integration-playback | `de079a53d` | `13b87711f` | 20 / 0 | Ancestor of the candidate; existing local-only Windows x64 qualification cannot carry over to new SHA. |
| lrc-line-heads | `b7fa055b7` | `13b87711f` | 21 / 0 | Import code and tests from b7fa055; exact CI 49335198883 passed. |
| requirements-reliability | `e4b5539ac` | `e4b5539ac` | 0 / 9 | Earlier requirements/reliability milestone is already represented in main/stack; no separate merge. |
| spotify-queue | `fdecd7b94` | `13b87711f` | 21 / 0 | Import code and tests from fdecd7b; exact CI 49332731616 passed; real Windows/Spotify ordering not verified. |
| windows-coexistence | `eb0afd57d` | `13b87711f` | 8 / 0 | Historical Windows test branch is represented by the integration stack; keep native gate pinned. |
| ytm-auth-continuity | `6118c69d8` | `13b87711f` | 2 / 0 | Covered by the YTM stack. Live macOS remains unverified; do not enable or relabel the provider. |
| ytm-metadata-locale | `d88635e8e` | `13b87711f` | 10 / 0 | Covered by the integration/handoff stack. Owner-only upload handling stays isolated; no live private-stream claim. |

## Release evidence

Web: build, four Chromium viewports, targeted integration and locale regression checks, commit manifest and SHA-256. Locale checks are not a claim of human review or complete native localization. Native Windows: keep the previously qualified exact local-only scope and installer coexistence gates; no candidate installer without a fresh valid run and the required real-original/upgrade checks. macOS: missing native compatibility/install/signed validation and live session evidence. Linux: native package acceptance not complete. Android: emulator playback has passed for an internal APK; signed distribution remains unverified.

### Downloadable installation receipts

Record a `directInstall` receipt for each public file, with the exact SHA-256, an Actions evidence link, a tested environment, the expected install method and result. Publish only artifacts that users can install with ordinary platform tools. An emulator or hosted clean machine is acceptable when it exercises the same end-user path. Android requires the stock installer UI on the final signed APK; an AAB or a temporary signature is not public evidence. macOS requires first launch from a downloaded image under normal platform protections; a mounted DMG in CI does not by itself qualify. Windows and Linux require their regular installer flows, and the Web package must serve as built. Do not require user build tools or turning off system protection.

### Change coverage

For every release, audit the Git range from the previous published tag of the applicable channel to the immutable candidate commit (including merge history and the effective file diff). Classify user-visible changes in the exact package, fixes and setup/compatibility limitations; exclude drafts and features unavailable in the package. Link the comparison in GitHub release notes, and align the installed version's localized What's New with the same reviewed scope. Verify the actual built package and the rendered notes before publishing.
