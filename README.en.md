<p align="center"><a href="README.md">繁體中文</a> &nbsp; / &nbsp; <a href="README.en.md">English</a> &nbsp; / &nbsp; <a href="README.ja.md">日本語</a> &nbsp; / &nbsp; <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/media/folia-cover.svg" width="100%" alt="Folia — Open Source Music Player"></p>

<h2 align="center">See the words as the music plays.</h2>
<p align="center">Organize your library, play an album and follow synchronized lyrics on desktop or in a browser.</p>

<p align="center">
  <a href="https://folia-one.pages.dev/"><strong>Open web player</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/Chancecmh1019/Folia/releases"><strong>Get the desktop app</strong></a> &nbsp; · &nbsp;
  <a href="https://folia-one.pages.dev/guide/en.html">User guide</a> &nbsp; · &nbsp;
  <a href="docs/README.en.md">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img alt="Distribution checks" src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img alt="GitHub releases" src="https://img.shields.io/github/v/release/Chancecmh1019/Folia?include_prereleases&amp;label=release&amp;color=287560"></a>
  <a href="LICENSE"><img alt="AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-287560"></a>
</p>

## From your library to full-screen lyrics

![Folia lyric visualizations](docs/media/visualizer.png)

<table>
<tr>
<td width="45%" valign="middle"><img src="test/ui/app.screenshot.spec.ts-snapshots/navidrome-home-linux.png" alt="Folia · Navidrome" width="100%"></td>
<td width="55%" valign="middle">

**Bring your collection together**

Import local files or connect to Navidrome. Browse album artwork and queue the tracks you want to hear next.

**Follow each line**

Choose a typeface and background. Follow each line or each word when the lyric file includes word timing.

</td>
</tr>
</table>

## Choose your edition

Published preview &nbsp; [v0.0.1-dev.3](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.3) &nbsp; · &nbsp; Source &nbsp; **v0.0.1-dev.4**

| Platform | Architecture | Get started |
| :--- | :--- | :--- |
| **Web** | Modern browsers | [Folia One](https://folia-one.pages.dev/) · [tar.gz](https://github.com/Chancecmh1019/Folia/releases) |
| **Windows** | x64 | [EXE](https://github.com/Chancecmh1019/Folia/releases) |
| **macOS** | Apple Silicon | [DMG](https://github.com/Chancecmh1019/Folia/releases) · [Install guide](docs/desktop/macos-app-damaged.en.md) |
| **Linux** | x64 | [DEB](https://github.com/Chancecmh1019/Folia/releases) |

> [!NOTE]
> Desktop updates require a manual download. The live web player may differ from [v0.0.1-dev.3](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.3).

## Develop and extend

<details>
<summary><strong>Run from source</strong> &nbsp; · &nbsp; Node.js 24+ / npm</summary>

~~~sh
git clone https://github.com/Chancecmh1019/Folia.git
cd Folia
npm ci
npm run dev
~~~

~~~sh
npm run typecheck
npm run test:unit
npm run build
~~~

</details>

- [Architecture](docs/technical.en.md) · [Local library](docs/local-library-management.en.md)
- [Folium API](docs/folium/api.md) · [Cloudflare](deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](deploy/docker/README.md)
- [Contribute](CONTRIBUTING.en.md) · [Report an issue](https://github.com/Chancecmh1019/Folia/issues/new/choose) · [Release policy](docs/release-policy.en.md)

---

<p align="center"><img src="public/icon.svg" width="42" alt="Folia"></p>
<p align="center"><a href="https://github.com/chthollyphile/folia-major">Original project</a> &nbsp; · &nbsp; Independently maintained edition</p>
<p align="center"><a href="CONTRIBUTORS.md">Credits</a> &nbsp; · &nbsp; <a href="NOTICE">NOTICE</a> &nbsp; · &nbsp; <a href="LICENSE">AGPL-3.0</a></p>

[Release notes](updates/latest.en.md)
