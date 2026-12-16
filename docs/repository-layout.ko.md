# Folia 저장소 구조

[繁體中文](repository-layout.md) · [English](repository-layout.en.md) · [日本語](repository-layout.ja.md) · **한국어**

[문서 목차](README.ko.md), [기여 안내](../CONTRIBUTING.ko.md), [릴리스 정책](release-policy.ko.md)을 참고하세요. 웹과 데스크톱 앱은 하나의 공통 인터페이스를 사용합니다.

| 영역 | 위치 |
| --- | --- |
| 공통 UI·재생·가사 | [애플리케이션](../src/), [브라우저 진입점](../index.html) |
| 공개 웹사이트 안내 및 자료 | [공개 자료](../public/) |
| 웹 API 및 배포 | [API 핸들러](../api/), [TypeScript API 소스](../api-ts/), [Vercel 서비스](../deploy/vercel/), [자체 호스팅 서비스](../deploy/docker/) |
| Windows·macOS·Linux | [Electron 프로세스 및 브리지](../electron/), [플랫폼 패키징](../packaging/), [빌드 도구](../build/) |
| Android | [네이티브 앱 및 인수 테스트](../native/android/) |
| 음원·플러그인·라이브러리 | [음원](../sources/), [플러그인](../mods/), [라이브러리](../packages/), [공유 코드](../shared/) |
| 개발 및 릴리스 | [개발 도구](../dev/), [테스트](../test/), [CI](../.github/workflows/), [요구 사항 및 릴리스 검증](../project/), [두 언어로 제공되는 업데이트](../updates/) |

Android 앱은 공통 웹 UI를 사용하지 않습니다. 호환 계층, 저장 키, 라이선스 및 저작자 표기를 보존하세요. README 이미지는 [문서 이미지](media/)에, 비교 전용 이미지는 [테스트 픽스처](../test/fixtures/artwork-comparison/)에 보관하며 공개 사이트에 포함하지 않습니다. [유지보수 도구 목록](repository-layout.md#維護工具索引)도 참고하세요.
