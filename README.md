<p align="center"><a href="README.md">繁體中文</a> &nbsp; / &nbsp; <a href="README.en.md">English</a> &nbsp; / &nbsp; <a href="README.ja.md">日本語</a> &nbsp; / &nbsp; <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/media/folia-cover.svg" width="100%" alt="Folia — Open Source Music Player"></p>

<h2 align="center">每一句歌詞，都跟得上音樂。</h2>
<p align="center">在桌面或瀏覽器整理音樂、播放專輯，讓同步歌詞佔滿螢幕。</p>

<p align="center">
  <a href="https://folia-one.pages.dev/"><strong>開啟網頁版</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/Chancecmh1019/Folia/releases"><strong>下載桌面版</strong></a> &nbsp; · &nbsp;
  <a href="https://folia-one.pages.dev/guide/index.html">使用指南</a> &nbsp; · &nbsp;
  <a href="docs/README.md">文件</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img alt="Distribution checks" src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img alt="GitHub releases" src="https://img.shields.io/github/v/release/Chancecmh1019/Folia?include_prereleases&amp;label=release&amp;color=287560"></a>
  <a href="LICENSE"><img alt="AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-287560"></a>
</p>

## 從音樂庫到全螢幕歌詞

![Folia 歌詞視覺效果](docs/media/visualizer.png)

<table>
<tr>
<td width="45%" valign="middle"><img src="test/ui/app.screenshot.spec.ts-snapshots/navidrome-home-linux.png" alt="Folia · Navidrome" width="100%"></td>
<td width="55%" valign="middle">

**整理您的收藏**

匯入本機音樂，或連接 Navidrome 伺服器。從專輯封面瀏覽收藏，把喜歡的曲目加入播放佇列。

**跟著歌詞唱**

自訂歌詞字型與背景。歌詞檔若包含逐字時間資訊，播放時就能逐字醒目顯示。

</td>
</tr>
</table>

## 選擇版本

已發布的預覽版 &nbsp; [v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.4) &nbsp; · &nbsp; 原始碼 &nbsp; **v0.0.1-dev.4**

| 平台 | 支援環境 | 下載與使用 |
| :--- | :--- | :--- |
| **Web** | 現代瀏覽器 | [Folia One](https://folia-one.pages.dev/) · [tar.gz](https://github.com/Chancecmh1019/Folia/releases) |
| **Windows** | x64 | [EXE](https://github.com/Chancecmh1019/Folia/releases) |
| **macOS** | Apple Silicon | [DMG](https://github.com/Chancecmh1019/Folia/releases) · [安裝說明](docs/desktop/macos-app-damaged.md) |
| **Linux** | x64 | [DEB](https://github.com/Chancecmh1019/Folia/releases) |

> [!NOTE]
> 桌面版目前需手動下載更新。網頁版的功能可能與 [v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.4) 不同。

## 開發與擴充

<details>
<summary><strong>從原始碼執行</strong> &nbsp; · &nbsp; Node.js 24+ / npm</summary>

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

- [系統架構](docs/technical.md) · [本機音樂庫](docs/local-library-management.md)
- [Folium API](docs/folium/api.md) · [Cloudflare](deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](deploy/docker/README.md)
- [參與開發](CONTRIBUTING.md) · [回報問題](https://github.com/Chancecmh1019/Folia/issues/new/choose) · [發行政策](docs/release-policy.zh-TW.md)

---

<p align="center"><img src="public/icon.svg" width="42" alt="Folia"></p>
<p align="center"><a href="https://github.com/chthollyphile/folia-major">原始專案</a> &nbsp; · &nbsp; 此發行版由社群獨立維護</p>
<p align="center"><a href="CONTRIBUTORS.md">致謝</a> &nbsp; · &nbsp; <a href="NOTICE">NOTICE</a> &nbsp; · &nbsp; <a href="LICENSE">AGPL-3.0</a></p>

[更新內容](updates/latest.zh-TW.md)
