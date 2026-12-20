<p align="center"><a href="README.md">繁體中文</a> &nbsp; / &nbsp; <a href="README.en.md">English</a> &nbsp; / &nbsp; <a href="README.ja.md">日本語</a> &nbsp; / &nbsp; <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/media/folia-cover.svg" width="100%" alt="Folia — Open Source Music Player"></p>

<h2 align="center">음악의 흐름에 맞춰 가사가 움직입니다.</h2>
<p align="center">데스크톱과 브라우저에서 음악을 정리하고 앨범을 재생하며 전체 화면으로 가사를 감상하세요.</p>

<p align="center">
  <a href="https://folia-one.pages.dev/"><strong>웹 플레이어 열기</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/Chancecmh1019/Folia/releases"><strong>데스크톱 앱 다운로드</strong></a> &nbsp; · &nbsp;
  <a href="https://folia-one.pages.dev/guide/ko.html">사용 가이드</a> &nbsp; · &nbsp;
  <a href="docs/README.ko.md">문서</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img alt="Distribution checks" src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img alt="GitHub releases" src="https://img.shields.io/github/v/release/Chancecmh1019/Folia?include_prereleases&amp;label=release&amp;color=287560"></a>
  <a href="LICENSE"><img alt="AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-287560"></a>
</p>

## 음악 보관함에서 전체 화면 가사까지

![Folia 가사 시각화](docs/media/visualizer.png)

<table>
<tr>
<td width="45%" valign="middle"><img src="test/ui/app.screenshot.spec.ts-snapshots/navidrome-home-linux.png" alt="Folia · Navidrome" width="100%"></td>
<td width="55%" valign="middle">

**음악 모아 보기**

로컬 파일을 가져오거나 Navidrome에 연결하세요. 앨범 표지를 보며 듣고 싶은 곡을 재생 대기열에 추가할 수 있습니다.

**가사 따라가기**

글꼴과 배경을 고르고 한 줄씩 가사를 확인하세요. 단어별 시간 정보가 있으면 노래에 맞춰 각 단어가 강조됩니다.

</td>
</tr>
</table>

## 버전 선택

공개된 미리 보기 버전 &nbsp; [v0.0.1-dev.3](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.3) &nbsp; · &nbsp; 소스 코드 &nbsp; **v0.0.1-dev.4**

| 플랫폼 | 지원 환경 | 시작하기 |
| :--- | :--- | :--- |
| **Web** | 최신 브라우저 | [Folia One](https://folia-one.pages.dev/) · [tar.gz](https://github.com/Chancecmh1019/Folia/releases) |
| **Windows** | x64 | [EXE](https://github.com/Chancecmh1019/Folia/releases) |
| **macOS** | Apple Silicon | [DMG](https://github.com/Chancecmh1019/Folia/releases) · [설치 도움말](docs/desktop/macos-app-damaged.ko.md) |
| **Linux** | x64 | [DEB](https://github.com/Chancecmh1019/Folia/releases) |

> [!NOTE]
> 데스크톱 앱은 수동으로 업데이트하세요. 웹 플레이어는 [v0.0.1-dev.3](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-dev.3) 버전과 다를 수 있습니다.

## 개발 및 확장

<details>
<summary><strong>소스에서 실행</strong> &nbsp; · &nbsp; Node.js 24+ / npm</summary>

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

- [아키텍처](docs/technical.ko.md) · [로컬 보관함](docs/local-library-management.ko.md)
- [Folium API](docs/folium/api.md) · [Cloudflare](deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](deploy/docker/README.md)
- [기여 방법](CONTRIBUTING.ko.md) · [문제 신고](https://github.com/Chancecmh1019/Folia/issues/new/choose) · [릴리스 정책](docs/release-policy.ko.md)

---

<p align="center"><img src="public/icon.svg" width="42" alt="Folia"></p>
<p align="center"><a href="https://github.com/chthollyphile/folia-major">원본 프로젝트</a> &nbsp; · &nbsp; 독립적으로 관리되는 배포판</p>
<p align="center"><a href="CONTRIBUTORS.md">기여자</a> &nbsp; · &nbsp; <a href="NOTICE">NOTICE</a> &nbsp; · &nbsp; <a href="LICENSE">AGPL-3.0</a></p>

[릴리스 노트](updates/latest.ko.md)
