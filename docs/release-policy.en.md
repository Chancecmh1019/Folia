# Folia distribution and release policy

[繁體中文](release-policy.zh-TW.md) · **English** · [日本語](release-policy.ja.md) · [한국어](release-policy.ko.md)

This policy governs the independently maintained [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) distribution, not releases from the upstream project. It establishes acceptance criteria; it does not assert that any currently missing build is ready.

## Coordinated release requirements

Stable and Dev releases require verified delivery for **Web, Windows, macOS, Linux, and Android** together, at one immutable source SHA and public version. Do not publish individual platform downloads as a separate release. A debug APK or Web/PWA cannot substitute for native acceptance.

| Target | Required qualifying evidence |
| --- | --- |
| Web | Production build, hosted or downloadable package, mobile and desktop browser acceptance, and checksums |
| Windows | Native install, launch, playback, update and uninstall; coexistence and preservation of original Folia data |
| macOS | Native build, launch, playback, data isolation, update and package verification; signing/notarization where applicable |
| Linux | Supported package/architecture, native launch and playback, desktop integration and update handling |
| Android | Native package installation, audio, media controls, lifecycle, compatibility, and eligible signed distribution; hosted devices or emulators may be used for behaviors they faithfully exercise |

Run `node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>` before either channel is published. The offline check validates the five-target manifest and file hashes; review the linked acceptance and delivery evidence separately.

## Artifact naming

Names must describe the exact version, platform, architecture, format and channel when relevant. Use ASCII filenames with `Folia` branding, while maintaining the independent application ID, update provider, installation profile and executable/shortcut identity required for safe coexistence.

| Example | Meaning |
| --- | --- |
| `Folia-0.8.5-windows-x64-setup.exe` | Windows NSIS installer |
| `Folia-0.8.5-macos-arm64.dmg` | macOS Apple silicon disk image |
| `Folia-0.8.5-macos-x64.zip` | macOS Intel archive |
| `Folia-0.8.5-linux-x64.deb` | Linux Debian package |
| `Folia-0.8.5-android-arm64.apk` | Android device package |
| `Folia-0.8.5-web.tar.gz` | Self-hosted Web artifact |

Examples are naming conventions, **not** claims that these versions or packages exist. For Dev builds, include the exact Dev version. Native packages with OS-specific conventions (for example Debian package identifiers) may keep required lowercase internal metadata while using professional outward-facing download names. Update metadata such as `latest.yml`, `latest-mac.yml` or architecture-specific blockmaps must retain the filenames and asset references expected by the updater.

## Dev channel and cumulative notes

The only public test channel is **Dev**. Use `vX.Y.Z-dev.N` with positive consecutive numbers in the same series, for example `v0.0.2-dev.1`, `v0.0.2-dev.2` and `v0.0.2-dev.3`. Use the full version in every download name and do not publish separate Web, preview or beta tags. Stable tags have no suffix.

Each Dev build keeps deduplicated, still-applicable changes from earlier Dev builds in its own version series and adds verified new changes. The app shows the exact installed version; a removed change is not described as shipped. An intentionally scheduled version-only Dev may still ship all verified packages. Its What's New page must explicitly state that there are no new functional changes and retain the existing cumulative list. Do not invent fixes or publish a platform subset. Stable remains the default update channel.

## Version and release-note integrity

The version in `package.json`, `package-lock.json`, native app manifests, downloadable asset names, Release tag and in-app version display must describe the **same build**. A version bump must update the corresponding localized in-app release notes and startup display. Never display inherited upstream `v0.8.4` features as notes for a newer distribution release.

A release must contain a factual changelog, upgrade notes, known limitations, platform matrix, source commit SHA, artifact hashes and verifiable CI/build references. Publish GitHub release notes in English only; keep installed release notes localized. Keep the README and four-language introductory documentation consistent with actual release availability.

## Update security and migration

The desktop code already contains GitHub Release discovery, but the independent distribution's update toggle remains **off** (`foliaDistributionUpdatesEnabled: false`). Do not enable it until independent update endpoints, verified update metadata, signatures where required, installation/rollback and original Folia data isolation have been tested end-to-end. Never query the upstream repository as an update authority for this distribution.

Document how channel selection, rollback, skipped Dev releases and unsupported platforms behave. Publishing a release and enabling in-app unattended installation are **separate approvals**.

## Release workflow and concurrency

The ten-minute development watchdog and the scheduled release manager must not simultaneously modify the same branch. Use exclusive leases/atomic concurrency where available; GitHub Actions concurrency groups alone do not coordinate external workers. Every candidate is based on an immutable source SHA.

Review unmerged engineering branches for overlaps and provenance, open focused PRs, run CI, merge approved work, package from the selected commit, verify and checksum assets, and then publish. Never create artificial changes to meet a release date. If evidence is incomplete, record a release blocker and continue independent safe development.

## Attribution and license

Folia originated with [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major). Preserve upstream commit history, original author/contributor recognition, AGPL-3.0 and third-party notices. Independent branding does not imply upstream endorsement.
