# Folia 개발, 구조 및 배포

[繁體中文](technical.md) · [English](technical.en.md) · [日本語](technical.ja.md) · **한국어**

이 문서는 독립 배포판 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia)에 적용됩니다. 실제 산출물은 [Folia Releases](https://github.com/Chancecmh1019/Folia/releases)에서 확인하세요. 공개된 프리뷰는 웹 프런트엔드 아카이브입니다. 이 배포판의 안정 데스크톱 또는 모바일 설치 파일은 공개되지 않았습니다. 원본 프로젝트의 릴리스 채널, AUR 패키지, 배포 버튼과 다운로드 링크는 이 배포판에 적용되지 않습니다.

## 소스에서 개발하기

[.nvmrc](../.nvmrc)에 지정된 Node.js 24를 사용하고 저장소 루트에서 실행하세요. 스크립트 정의는 [package.json](../package.json)을 참고하세요.

```bash
npm ci --ignore-scripts
npm run dev
```

변경 후 [기여 안내](../CONTRIBUTING.ko.md)에 따라 타입과 테스트를 확인하세요. 웹 프런트엔드를 빌드하고 로컬에서 미리 보려면 다음을 실행하세요.

```bash
npm run build
npm run preview
```

`npm run preview`는 로컬 확인용입니다. 웹 프런트엔드를 호스팅하려면 검토한 리비전에서 빌드한 `dist/`를 정적 웹으로 제공하세요. 이 단계에서는 음원 서비스나 API가 실행되지 않으며 GitHub Release도 생성되지 않습니다. Cloudflare API 기능을 사용하려면 [Cloudflare 배포](../deploy/web/CLOUDFLARE_MIGRATION.md)과 서버 진입점을 별도로 검토하세요. 정적 파일만 업로드해도 활성화되는 기능은 아닙니다.

## 음원 및 환경 설정

설정은 [환경 변수 예시](../.env.example)를 참고하세요. 음원 인터페이스가 화면에 보인다고 해서 서비스가 연결되어 있음을 뜻하지는 않습니다.

| 변수 | 용도와 조건 |
| --- | --- |
| `VITE_KUGOU_API_BASE`, `VITE_QQ_API_BASE` | 선택적 웹 API 주소입니다. 접속 가능하고 사용 권한이 있는 음원 서비스가 필요합니다. |
| `VITE_FOLIA_WEB_SOURCES` | 선택적 외부 음원 모듈 목록입니다. 브라우저에서 실행되므로 검토했고 신뢰하는 모듈만 불러오세요. |
| `GEMINI_API_KEY`, `OPENAI_API_KEY` | 선택적 서버 키입니다. `VITE_*`, 프런트엔드 아카이브, 버전 관리 또는 공개 로그에 포함하지 마세요. |

[웹 음원 모듈](folium/web-sources.ko.md), [QQ Music 배포 참고 자료](qq-music-deployment.md), [Docker 기술 참고 자료](../deploy/docker/README.md)를 참고하세요. 세부 문서는 개별 검토가 필요하며 이 배포판에서 호스팅한 음원, 이미지 또는 공개 서비스가 제공된다는 뜻은 아닙니다.

## 데스크톱 개발, 연동 및 릴리스

필요한 의존성을 설치한 후 `npm run dev:electron`으로 개발 환경을 실행할 수 있습니다. 설치 프로그램은 아닙니다. 데스크톱 패키지는 독립 식별자, 데이터 분리와 공존 여부를 검증해야 합니다. 웹 검사로 이 요구 사항을 대신할 수 없습니다. 자동 업데이트는 꺼진 상태입니다. [릴리스 정책](release-policy.ko.md)과 [macOS 보안 경고 지침](desktop/macos-app-damaged.ko.md)을 확인하세요.

`npm run stage:client`로 로컬 [Stage API 테스트 클라이언트](../test/manual/stage-client/README.md)를 열 수 있습니다. Electron [가사 API](lyric-api.ko.md)를 활성화하면 로컬의 `GET http://127.0.0.1:32109/v1/lyric`에 접근할 수 있습니다. 검증되지 않은 로컬 인터페이스를 인터넷에 공개하지 마세요. Linux 패널과 창 관리자 규칙에는 원본 프로젝트의 창 클래스를 그대로 사용하지 말고 실제 빌드와 식별자를 확인하세요.

## 주요 코드 위치

| 분야 | 경로 |
| --- | --- |
| 앱, 플레이어, 재생 대기열 | `src/App.tsx`, `src/components/app/playback/` |
| 설정, 명령 팔레트, 인터페이스 언어 | `src/components/modal/settings/`, `src/components/command-palette/`, `src/i18n/` |
| 가사와 시각화 | `src/utils/lyrics/`, `src/components/visualizer/` |
| 로컬 음악, 전환, 음원 서비스 | `src/services/localMusicService.ts`, `src/services/automix/`, `sources/` |
| 데스크톱 프로세스 및 패키징 | `electron/`, `build/`, `packaging/` |

문서는 네 언어로 관리합니다. 앱의 언어 리소스는 별도로 유지하며, 문서 현지화를 이유로 앱의 간체 중국어 리소스를 삭제하지 않습니다.

[이전 개발 문서](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/technical.md)에서 원본 프로젝트 연동 및 Linux 창 규칙 관련 기록을 확인할 수 있습니다. 이 배포판의 현재 다운로드, 업데이트, 배포 지침은 아닙니다.
