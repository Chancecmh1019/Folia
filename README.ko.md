<p align="center">
  <img src="https://github.com/user-attachments/assets/b5d0e863-48be-497b-b0e9-4bd8d8ce9bf0" alt="Folia 프로젝트 배너" width="100%">
</p>

<h1 align="center">Folia</h1>
<p align="center"><strong>가사를 중심으로 다시 경험하는 음악.</strong></p>
<p align="center">몰입형 가사 플레이어, 개인 음악 라이브러리, 확장 가능한 음악 소스 구조.</p>

<p align="center">
  <a href="README.md">繁體中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main" alt="CI 상태"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="AGPL-3.0 라이선스"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img src="https://img.shields.io/badge/releases-GitHub-24292f" alt="릴리스"></a>
</p>

**독립 유지보수 배포판.** 이 저장소는 [Chancecmh1019](https://github.com/Chancecmh1019)가 유지보수하며, [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)를 기반으로 합니다. 원본 Git 기록, 저작권 고지, 기여자 정보 및 AGPL-3.0 라이선스를 유지합니다. 원본 프로젝트의 공식 릴리스 또는 승인을 의미하지 않습니다.

## Folia 소개

Folia는 동기화된 가사, 전체 화면 시각 효과 및 음악 재생을 하나의 경험으로 결합한 플레이어입니다. Electron 데스크톱 애플리케이션과 자체 호스팅 가능한 웹 애플리케이션을 포함하며, Folium 확장 시스템으로 음악 소스, 가사 기능 및 시각 구성 요소를 확장할 수 있습니다.

이 배포판은 안정적인 재생, 정확한 가사 매칭, 성능, 다국어 지원, 원본 Folia의 사용자 데이터에 영향을 주지 않는 독립 설치 및 업데이트 구조를 중점적으로 개선합니다. 기능 지원 여부는 계획이 아닌 검증된 빌드와 릴리스 기록으로 판단합니다.

## 다운로드 및 배포 상태

**이 배포판의 다운로드는 [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases)를 기준으로 합니다.** 원본 프로젝트와 다른 커뮤니티의 설치 파일은 별도의 배포물입니다.

| 대상 | 현재 상태 |
| --- | --- |
| Web | [Folia One](https://foliamusic-one.vercel.app/)을 열거나 [v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4)에서 프런트엔드 압축 파일을 받을 수 있습니다. |
| Windows | 데스크톱 소스와 검증 워크플로가 있으나 공개 설치 파일은 별도 검증이 필요합니다 |
| macOS | 데스크톱 소스가 있으며 이 배포판의 설치 파일은 아직 공개되지 않았습니다 |
| Linux | 데스크톱 소스가 있으며 이 배포판의 패키지는 아직 공개되지 않았습니다 |
| Android | 네이티브 버전은 개발 및 검증 단계입니다 |
| iOS | 로컬 재생 검증부터 네이티브 개발을 재개했으며, 공개 설치 파일은 없습니다 |

앞으로 안정 버전과 시험 버전 모두 **Web, Windows, macOS, Linux, Android, iOS**를 동일한 버전과 소스 커밋에서 검증하고 함께 배포합니다. 자세한 내용은 [릴리스 정책](docs/release-policy.ko.md)을 확인하세요.

## 주요 기능

- **몰입형 가사.** 동기화된 가사 표시, 시각 스타일 및 설정 가능한 재생 화면. 단어별 타이밍은 가사 소스와 데이터에 따라 다릅니다.
- **다양한 음악 소스.** 원본 아키텍처에 로컬 파일, QQ Music, Kugou, Navidrome 등이 포함됩니다. 데스크톱 확장에는 YouTube Music 등이 있습니다. 실제 사용 가능 여부는 인증, 서비스 약관, 버전에 따라 달라집니다.
- **로컬 라이브러리.** 로컬 오디오와 가사 파일을 가져올 수 있습니다. 고급 기능과 OS 권한 동작은 플랫폼별 검증이 필요합니다.
- **Folium 확장.** 음악 소스, 재생 화면 및 시각 구성 요소를 확장합니다.
- **반응형 환경.** 4개 언어 입문 안내서는 모바일·태블릿·데스크톱 브라우저 화면 크기에서 검증되었습니다. Android 네이티브 앱의 완성을 뜻하지 않습니다.

<p align="center"><img src="docs/media/visualizer.png" alt="Folia 가사 시각화 미리 보기" width="88%"></p>

## 시작하기

**웹 미리 보기:** [Folia One](https://foliamusic-one.vercel.app/)을 열거나 [v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4)에서 프런트엔드 압축 파일을 받으세요. 압축 파일에는 음원 제공자 백엔드나 로그인 서비스가 포함되지 않습니다.

**웹 앱 직접 호스팅:** [Vercel 배포 가이드](docs/deployment/vercel.ko.md)를 참고하세요.

**입문 안내:** [繁體中文](public/guide/index.html) · [English](public/guide/en.html) · [日本語](public/guide/ja.html) · [한국어](public/guide/ko.html).

**소스에서 개발:** Node.js 24 이상이 필요합니다. 의존성 설치 스크립트를 검토한 뒤 `npm ci`, `npm run typecheck`, `npm run test:unit`, `npm run build`를 실행하세요. 네이티브 패키징에는 운영체제별 도구가 필요합니다. 현재 적용된 설치 안전성 검증 절차를 우회하지 마세요.

기술 문서: [아키텍처](docs/technical.ko.md) · [로컬 라이브러리](docs/local-library-management.ko.md) · [Folium API](docs/folium/api.md).

## 업데이트 및 릴리스 노트

데스크톱 코드에는 GitHub Release 기반 업데이트 확인과 앱 내부 릴리스 노트 화면이 있습니다. 하지만 **이 독립 배포판의 자동 업데이트는 현재 비활성화되어 있습니다.** 설치 식별자, 서명, 업데이트 메타데이터, 설치 및 복구 동작이 검증될 때까지 활성화하지 않습니다. 앱 내부 릴리스 노트는 현재 특정 버전에 고정된 데이터이므로, 새 버전을 공개할 때 관련 언어 파일을 함께 업데이트해야 합니다.

[GitHub Releases](https://github.com/Chancecmh1019/Folia/releases) · [繁體中文 개발 기록](updates/latest.zh-TW.md) · [English updates](updates/latest.en.md) · [릴리스 정책](docs/release-policy.ko.md).

## 기여하기

재현 가능한 버그 보고, 호환성 검증, 번역 개선 및 테스트된 수정 사항을 환영합니다. 제출하기 전에 [기여 안내](CONTRIBUTING.ko.md)와 [문서 색인](docs/README.ko.md)를 확인하세요. 외부 이슈, Pull Request, 첨부 파일 및 코드는 보안 검토 대상입니다. Cookie, Token 등 민감한 인증 정보를 공개하지 마세요.

모든 변경은 명확한 근거와 반복 가능한 검증을 수반해야 합니다. 계획 단계의 기능을 이미 출시된 기능으로 표시하지 않습니다.

## 원본 프로젝트 및 라이선스

Folia는 [chthollyphile](https://github.com/chthollyphile)와 [원본 프로젝트 기여자](CONTRIBUTORS.md)가 개발했습니다. 이 독립 배포판은 그 소스와 Git 기록을 이어받으며, 원저작자의 기여에 감사드립니다. 기존 저작권 및 타사 라이선스 고지를 유지합니다.

이 저장소는 [GNU Affero General Public License v3.0](LICENSE)에 따라 배포됩니다. 재배포, 수정 및 네트워크 서비스 제공 시 라이선스와 해당 소스 코드 제공 의무를 준수해야 합니다.
