<p align="center">
  <img src="https://github.com/user-attachments/assets/b5d0e863-48be-497b-b0e9-4bd8d8ce9bf0" alt="Folia project banner" width="100%">
</p>

<h1 align="center">Folia</h1>
<p align="center"><strong>Music, experienced through lyrics.</strong></p>
<p align="center">An immersive lyrics player with a personal music library and an extensible source architecture.</p>

<p align="center">
  <a href="README.md">繁體中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="AGPL-3.0 license"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img src="https://img.shields.io/badge/releases-GitHub-24292f" alt="Releases"></a>
</p>

**Independently maintained distribution.** This repository is maintained by [Chancecmh1019](https://github.com/Chancecmh1019) and is derived from [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major). Original Git history, copyright notices, contributors, and the AGPL-3.0 license are retained. This distribution is not presented as an official upstream release or endorsement.

## About Folia

Folia brings synchronized lyrics, full-screen visual experiences, and music playback into a single interface. The codebase contains an Electron desktop application and a self-hostable web application. The Folium extension system supports additional music sources, lyrics capabilities, and visual components.

This distribution focuses on playback reliability, accurate lyric matching, performance, internationalization, and an independent installation and update identity that does not disturb the original Folia installation. Feature availability is determined by verified builds and release evidence, not planned work.

## Downloads and release status

**Only [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases) are releases of this distribution.** Upstream and third-party installers are separate products and must not be represented as our assets.

| Target | Distribution status |
| --- | --- |
| Web | Try [Folia One](https://foliamusic-one.vercel.app/) or get the frontend archive from [v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4). |
| Windows | Desktop sources and validation workflows exist; a public installer still requires target-specific acceptance |
| macOS | Desktop sources exist; no official installer from this distribution has been published |
| Linux | Desktop sources exist; no official package from this distribution has been published |
| Android | Native application development and verification remain outstanding |
| iOS | Native development has resumed, starting with local playback; no public installer is available |

Future stable and prerelease versions must deliver **Web, Windows, macOS, Linux, Android, and iOS** together, with the same version and source revision. See the [release policy](docs/release-policy.en.md).

## Capabilities

- **Immersive lyrics.** Synchronized display, visual styles, and configurable playback surfaces. Word-level timing depends on the actual lyric source and available data.
- **Music sources.** The inherited architecture includes local files, QQ Music, Kugou, Navidrome, and other source integrations. Desktop extensions also include YouTube Music. Availability depends on authorization, service terms, and version.
- **Local library.** Import local audio and associated lyric files. Advanced storage and native permission behavior require platform-specific verification.
- **Folium extensions.** Extend supported sources, player experiences, and visual components.
- **Responsive experience.** A four-language introductory guide has been tested across mobile, tablet, and desktop browser viewports; this does not imply that the native Android app is complete.

<p align="center"><img src="docs/media/visualizer.png" alt="Folia lyrics visualization preview" width="88%"></p>

## Getting started

**Web preview:** Open [Folia One](https://foliamusic-one.vercel.app/) or download the frontend archive from [v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4). The archive does not include a music-provider backend or a sign-in service.

**Host the web app yourself:** See the [Vercel deployment guide](docs/deployment/vercel.en.md).

**Read the introductory guide:** [繁體中文](public/guide/index.html) · [English](public/guide/en.html) · [日本語](public/guide/ja.html) · [한국어](public/guide/ko.html).

**Develop from source:** Node.js 24 or later is required. After cloning this repository, review dependency installation hooks for your environment, then use `npm ci`, `npm run typecheck`, `npm run test:unit`, and `npm run build`. Native packaging requires platform toolchains and must not bypass the current installation safety gate.

Technical references: [Architecture](docs/technical.en.md) · [Local library](docs/local-library-management.en.md) · [Folium API](docs/folium/api.md).

## Updates and release notes

The desktop codebase includes GitHub Release discovery and an in-app release-notes dialog. **Automatic updates remain disabled for this independent distribution** until installer identity, signing, update metadata, installation, and recovery have been verified. In-app notes are currently version-bound; every new release must update its corresponding localized notes before publication.

Release information: [GitHub Releases](https://github.com/Chancecmh1019/Folia/releases) · [Traditional Chinese updates](updates/latest.zh-TW.md) · [English updates](updates/latest.en.md) · [Release policy](docs/release-policy.en.md).

## Contributing

Reproducible bug reports, compatibility findings, localization improvements, and tested patches are welcome. Review the [contribution guide](CONTRIBUTING.en.md) and [documentation index](docs/README.en.md) before submitting. External issues, pull requests, attachments, and code are subject to security review. Never disclose cookies, tokens, or other credentials in public reports.

Changes should be supported by a clear problem statement, repeatable validation, considered branch integration, and release artifacts where applicable. Planned capabilities are not equivalent to shipped functionality.

## Upstream, contributors, and license

Folia was originally developed by [chthollyphile](https://github.com/chthollyphile) and the [upstream contributors](CONTRIBUTORS.md). This independent distribution builds upon their source and Git history, with appreciation for that work. Existing copyright and third-party notices are retained.

This repository is distributed under the [GNU Affero General Public License v3.0](LICENSE). Redistribution, modification, and network service deployments must comply with the license and applicable corresponding-source obligations.
