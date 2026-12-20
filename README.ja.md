<p align="center"><a href="README.md">繁體中文</a> &nbsp; / &nbsp; <a href="README.en.md">English</a> &nbsp; / &nbsp; <a href="README.ja.md">日本語</a> &nbsp; / &nbsp; <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/media/folia-cover.svg" width="100%" alt="Folia — Open Source Music Player"></p>

<h2 align="center">音楽に合わせて、歌詞が動き出す。</h2>
<p align="center">デスクトップでもブラウザーでも、音楽を整理してアルバムを再生し、全画面で同期歌詞を楽しめます。</p>

<p align="center">
  <a href="https://folia-one.pages.dev/"><strong>ウェブ版を開く</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/Chancecmh1019/Folia/releases"><strong>デスクトップ版を入手</strong></a> &nbsp; · &nbsp;
  <a href="https://folia-one.pages.dev/guide/ja.html">使い方</a> &nbsp; · &nbsp;
  <a href="docs/README.ja.md">ドキュメント</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img alt="Distribution checks" src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img alt="GitHub releases" src="https://img.shields.io/github/v/release/Chancecmh1019/Folia?include_prereleases&amp;label=release&amp;color=287560"></a>
  <a href="LICENSE"><img alt="AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-287560"></a>
</p>

## ライブラリから全画面の歌詞へ

![Folia の歌詞ビジュアライザー](docs/media/visualizer.png)

<table>
<tr>
<td width="45%" valign="middle"><img src="test/ui/app.screenshot.spec.ts-snapshots/navidrome-home-linux.png" alt="Folia · Navidrome" width="100%"></td>
<td width="55%" valign="middle">

**コレクションを整理**

ローカルの音楽を取り込むか、Navidrome に接続します。ジャケットを眺めながら、聴きたい曲を再生キューに追加できます。

**歌詞を追う**

書体と背景を選び、行ごとに歌詞を表示できます。単語ごとの時刻情報があれば、歌に合わせて文字が強調されます。

</td>
</tr>
</table>

## 利用する環境を選ぶ

公開中のプレビュー版 &nbsp; [v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.4) &nbsp; · &nbsp; ソース &nbsp; **v0.0.1-dev.4**

| 環境 | 対象 | 入手方法 |
| :--- | :--- | :--- |
| **Web** | 主要ブラウザー | [Folia One](https://folia-one.pages.dev/) · [tar.gz](https://github.com/Chancecmh1019/Folia/releases) |
| **Windows** | x64 | [EXE](https://github.com/Chancecmh1019/Folia/releases) |
| **macOS** | Apple Silicon | [DMG](https://github.com/Chancecmh1019/Folia/releases) · [インストール](docs/desktop/macos-app-damaged.ja.md) |
| **Linux** | x64 | [DEB](https://github.com/Chancecmh1019/Folia/releases) |

> [!NOTE]
> デスクトップ版は手動で更新してください。ウェブ版の機能は [v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.4) と異なる場合があります。

## 開発と拡張

<details>
<summary><strong>ソースから起動</strong> &nbsp; · &nbsp; Node.js 24+ / npm</summary>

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

- [アーキテクチャ](docs/technical.ja.md) · [ローカルライブラリ](docs/local-library-management.ja.md)
- [Folium API](docs/folium/api.md) · [Cloudflare](deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](deploy/docker/README.md)
- [開発に参加](CONTRIBUTING.ja.md) · [問題を報告](https://github.com/Chancecmh1019/Folia/issues/new/choose) · [リリース方針](docs/release-policy.ja.md)

---

<p align="center"><img src="public/icon.svg" width="42" alt="Folia"></p>
<p align="center"><a href="https://github.com/chthollyphile/folia-major">オリジナル版</a> &nbsp; · &nbsp; 独自に保守されている配布版</p>
<p align="center"><a href="CONTRIBUTORS.md">謝辞</a> &nbsp; · &nbsp; <a href="NOTICE">NOTICE</a> &nbsp; · &nbsp; <a href="LICENSE">AGPL-3.0</a></p>

[更新履歴](updates/latest.ja.md)
