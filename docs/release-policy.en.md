# Folia distribution and release policy

[繁體中文](release-policy.zh-TW.md) · **English** · [日本語](release-policy.ja.md) · [한국어](release-policy.ko.md)

This policy governs the independently maintained [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) distribution, not releases from the upstream project. It establishes acceptance criteria; it does not assert that any currently missing build is ready.

## Release channels

| Channel | Delivery requirements |
| --- | --- |
| Stable | All five platform targets must have verified distributable artifacts, platform acceptance, correct versions and checksums. Unavailable platform = no stable release. |
| Beta / Dev / Preview | Partial platform coverage permitted only with an explicit matrix of available and unavailable assets. Never label a partial build stable. |

Stable releases use immutable `vMAJOR.MINOR.PATCH` Git tags. Beta and Dev use semantically ordered prerelease identifiers (for example, `v0.8.5-beta.1`) and are published as GitHub prereleases. The existing upstream Realeco/Limo/Cielo channel names are legacy implementation identifiers; they must be mapped and tested before they are presented to users as the independent distribution's stable/beta/dev channels.

## Required stable platform matrix

Every stable release must include independently verified installable/distributable artifacts for **Windows, macOS, Linux, Android and iOS**, plus all update metadata needed by the supported installation methods. A browser/Web package is additionally supported but is not a substitute for a native mobile platform.

| Target | Required qualifying evidence | Typical artifact(s), subject to actual support |
| --- | --- | --- |
| Windows | Native install, launch, playback, update and uninstall; coexistence and preservation of original Folia data | x64/arm64 installer as validated |
| macOS | Intel/Apple silicon native build, launch, playback, user-data isolation, update and package verification; signing/notarization where applicable | DMG, ZIP or other approved native distribution |
| Linux | Supported architecture and format matrix, installation/portable launch, playback, desktop integration and update handling | DEB, RPM, tar.gz or approved equivalent |
| Android | Native install, audio, media controls, background lifecycle and device compatibility | Verified APK and/or AAB |
| iOS | Genuine native build, application lifecycle, audio/media integration and an authorized, appropriately signed distribution | Signed IPA/TestFlight/App Store delivery where available |

Never claim a platform has passed based solely on another platform's browser or mocked tests. Artifact omission, missing credentials, incomplete signing or a failed acceptance criterion blocks **stable** publication. Continue building independently verified platforms as CI artifacts or clearly scoped prereleases without weakening those gates.

## Artifact naming

Names must describe the exact version, platform, architecture, format and channel when relevant. Use ASCII filenames with `Folia` branding, while maintaining the independent application ID, update provider, installation profile and executable/shortcut identity required for safe coexistence.

| Example | Meaning |
| --- | --- |
| `Folia-0.8.5-windows-x64-setup.exe` | Windows NSIS installer |
| `Folia-0.8.5-macos-arm64.dmg` | macOS Apple silicon disk image |
| `Folia-0.8.5-macos-x64.zip` | macOS Intel archive |
| `Folia-0.8.5-linux-x64.deb` | Linux Debian package |
| `Folia-0.8.5-android-arm64.apk` | Android device package |
| `Folia-0.8.5-ios-arm64.ipa` | iOS signed package, only if authorized and valid |
| `Folia-0.8.5-web.tar.gz` | Self-hosted Web artifact |

Examples are naming conventions, **not** claims that these versions or packages exist. For preview builds, include the exact prerelease version. Native packages with OS-specific conventions (for example Debian package identifiers) may keep required lowercase internal metadata while using professional outward-facing download names. Update metadata such as `latest.yml`, `latest-mac.yml` or architecture-specific blockmaps must retain the filenames and asset references expected by the updater.

## Version and release-note integrity

The version in `package.json`, `package-lock.json`, native app manifests, downloadable asset names, Release tag and in-app version display must describe the **same build**. A version bump must update the corresponding localized in-app release notes and startup display. Never display inherited upstream `v0.8.4` features as notes for a newer distribution release.

A release must contain a factual changelog, upgrade notes, known limitations, platform matrix, source commit SHA, artifact hashes and verifiable CI/build references. Publish GitHub Release descriptions in English only, without a language heading. In-app release notes remain localized. Keep the README and four-language introductory documentation consistent with actual release availability.

## Update security and migration

The desktop code already contains GitHub Release discovery, but the independent distribution's update toggle remains **off** (`foliaDistributionUpdatesEnabled: false`). Do not enable it until independent update endpoints, verified update metadata, signatures where required, installation/rollback and original Folia data isolation have been tested end-to-end. Never query the upstream repository as an update authority for this distribution.

Document how channel selection, rollback, skipped prereleases and unsupported platforms behave. Publishing a release and enabling in-app unattended installation are **separate approvals**.

## Release workflow and concurrency

The ten-minute development watchdog and the scheduled release manager must not simultaneously modify the same branch. Use exclusive leases/atomic concurrency where available; GitHub Actions concurrency groups alone do not coordinate external workers. Every candidate is based on an immutable source SHA.

Review unmerged engineering branches for overlaps and provenance, open focused PRs, run CI, merge approved work, package from the selected commit, verify and checksum assets, and then publish. Never create artificial changes to meet a release date. If evidence is incomplete, record a release blocker and continue independent safe development.

## Attribution and license

Folia originated with [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major). Preserve upstream commit history, original author/contributor recognition, AGPL-3.0 and third-party notices. Independent branding does not imply upstream endorsement.
