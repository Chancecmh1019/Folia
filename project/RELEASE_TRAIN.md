# Folia release train

CI candidates are not GitHub Releases. Record the complete source SHA, checkout exactly that commit, run the candidate checks, and verify its checksum and source manifest before relying on the artifact. Use reviewed PRs for main. Do not use a candidate to change native eligibility.

The independent distribution uses SemVer. Verify the next unused tag against GitHub history: patch for compatible fixes, minor for meaningful backward-compatible features, and major for breaking changes. The first stable target is `v0.0.1`. The sole public test channel is `vX.Y.Z-dev.N` (for example, `v0.0.2-dev.1`); increment `N` within its target version. A planned version-only Dev rebuild still requires all targets and is not a new feature release. Keep the application, manifests, packages, changelog and release metadata on the same version. Never retag an artifact.

The Release Manager evaluates daily at 17:00 Asia/Taipei. It may publish an eligible milestone earlier; the schedule does not hold up ordinary feature integration. Stable and Dev releases both require Web, Windows, macOS, Linux, Android and iOS, with one exact immutable source SHA and public version. Do not issue a partial public release. Internal artifacts may be built independently but do not establish release eligibility. A seven-day gap prompts a blocker review, not forced publication. The engineering watchdog does not publish. Both jobs use the same persistent computer and nonblocking kernel lock via `project/with-folia-repository-lease.sh` for mutations. GitHub Actions concurrency and diagnostic owner records are not substitutes for the write lease.

## Historical bootstrap branch audit

The following snapshot records the initial branch audit, not current branch status. At that point, remote main was `13b87711fac774bbcab551f230907d55714cce62`. Counts are commit ancestry, not unique code; overlapping histories are accounted for in the disposition.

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

Use [the release record](RELEASE_STATE.json) for the current state. Evidence from a previous source SHA or a CI test copy does not qualify the final public artifact. Keep platform, signing, coexistence, data preservation and update-safety checks in force. Distinguish a software build, automated playback, authorized external-service acceptance and public installation.

### Downloadable installation receipts

Record a `directInstall` receipt for each public file, with the exact SHA-256, an Actions evidence link, a tested environment, the expected install method and result. Publish only artifacts that users can install with ordinary platform tools. An emulator or hosted clean machine is acceptable when it exercises the same end-user path. Android requires the stock installer UI on the final signed APK; an AAB or a temporary signature is not public evidence. macOS requires first launch from a downloaded image under normal platform protections; a mounted DMG in CI does not by itself qualify. Windows and Linux require their regular installer flows, and the Web package must serve as built. iOS requires a signed App Store distribution linked to the exact candidate and installation verified through the Taiwan storefront. An unsigned device archive or simulator build does not qualify. Do not require user build tools or turning off system protection.

### Change coverage

For every release, audit the Git range from the previous published tag of the applicable channel to the immutable candidate commit (including merge history and the effective file diff). Classify user-visible changes in the exact package, fixes and setup/compatibility limitations; exclude drafts and features unavailable in the package. Link the comparison in the English-only GitHub Release notes, without a language label. Align the installed version's localized What's New with the same reviewed scope. For a Dev series, aggregate still-applicable changes since the last stable baseline, distinguishing new items from earlier Dev changes; mark version-only releases accurately. Verify the actual built package and the rendered notes before publishing.
