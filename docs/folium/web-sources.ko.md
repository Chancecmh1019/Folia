# 외부 웹 음원 모듈(웹 및 Docker)

[繁體中文](web-sources.md) · [English](web-sources.en.md) · [日本語](web-sources.ja.md) · **한국어**

웹 앱에서는 데스크톱 모듈을 실행하지 않습니다. 사이트 관리자가 빌드 또는 배포할 때 V1 ES 모듈을 추가할 수 있습니다. 데스크톱 연동은 음원 모듈 가이드를 참고하세요.

[Folium sources](sources.md) · [Cloudflare](../../deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](../../deploy/docker/README.md)

## 배포 설정

정적 호스팅과 Vercel은 빌드 시 JSON 배열을 읽습니다. 값을 바꾸면 다시 빌드해야 합니다. 다음 주소는 예시이며 실제 서비스가 아닙니다.

```env
VITE_FOLIA_WEB_SOURCES=[{"module":"https://source.example/_folia/web.mjs","apiBase":"https://source.example"}]
```

Docker에서는 `FOLIA_EXTRA_SOURCES=<id>=<upstream>`으로 `/runtime-config.js`에 `webSources`를 등록하고 `/<id>/`를 해당 서비스로 전달합니다. 서비스는 `/_folia/web.mjs`에서 모듈을 제공해야 합니다. Docker 설정을 먼저 읽고 같은 모듈 URL은 첫 항목만 사용합니다. `module`은 페이지 상대 경로 또는 HTTP(S) URL, `apiBase`는 동일 출처 절대 경로 또는 절대 HTTP(S) URL을 허용합니다. `//host`는 허용하지 않으며 끝의 슬래시는 제거됩니다.

## 모듈 규격 V1

```ts
export const foliaWebSource = 1;
export const manifest = { /* mod.json */ };
export const locales = { en: { /* ... */ } };
export function createSource(env) { /* FoliumSourceDef or FoliumSourceDef[] */ }
```

매니페스트는 데스크톱 `mod.json`과 같습니다. `id`, `name`, `version`, 한 개 이상의 `sources` 항목을 지정합니다. 모듈 ID는 `[a-z0-9][a-z0-9-]*`, 음원 ID는 `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` 형식이며 모듈 접두사를 붙이지 않습니다. 음원 이름은 문자열 또는 언어별 매핑이며 `requires`, `keepForMatching`은 선택 사항입니다. 간체에서 번체를 자동 생성하지 않으므로 언어 데이터를 따로 넣으세요.

`createSource(env)`는 단일 정의 또는 배열을 반환합니다. 각 ID가 매니페스트에 있어야 하며 하나라도 유효하지 않으면 해당 모듈은 등록되지 않습니다. `env`는 `modId`, `text`, `translate`, `error`, `isPureMusicText`, `pageStore`, `web.apiBase`를 제공합니다. 데스크톱 메인 프로세스가 없어 `env.call`은 사용할 수 없습니다.

[Types](api.md#foliumsourcedef) · [Loader](../../src/services/onlineMusic/web/externalWebSources.ts) · [Configuration parser](../../src/services/onlineMusic/web/externalWebSourceConfig.ts)

## 로딩, 문제 해결 및 권한

모듈은 병렬로 불러오며 개별 제한 시간은 15초입니다. 설정 순서대로 등록하고 앱 시작과 세션 복구 시 최대 3초 동안 기다립니다. 실패한 항목은 다른 항목에 영향을 주지 않습니다. `[ExternalWebSources]` 로그를 확인하세요. 기존 또는 내장 ID와 중복될 수 없습니다.

의존성을 번들에 포함하고 HTTPS 사이트에서는 HTTPS 모듈을 쓰세요. 교차 출처에서는 모듈과 API가 사이트 출처를 허용해야 하고 모듈은 JavaScript MIME 유형으로 응답해야 합니다. CSP를 쓰는 경우 `script-src`와 `connect-src`에는 필요한 출처만 추가하세요. ZIP이나 강제 다운로드 첨부 파일은 모듈 URL이 아닙니다.

외부 모듈은 페이지 안에서 실행되어 해당 페이지가 읽을 수 있는 로컬 데이터에 접근합니다. 데스크톱 샌드박스와 다르므로 검토한 모듈만 로드하고 프런트엔드 빌드 변수에 인증 정보를 넣지 마세요.

## 익명 가사 대체 기능

동일 출처의 `/api/lyric-proxy`를 사용합니다. Cloudflare Pages에서는 연결된 Folia Worker가 요청을 처리하며 정적 호스팅에는 이 엔드포인트가 없습니다. 웹 기본값은 QQ Music과 KuGou이고 데스크톱과 Docker는 NetEase도 포함합니다. `FOLIA_LYRIC_FALLBACK_PLATFORMS`는 빌드와 백엔드에서 같은 값(쉼표 구분, 비우면 비활성화)으로 지정하고 해당 음원의 곡 ID 형식은 호스트와 일치시킵니다.
