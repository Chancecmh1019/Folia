# Vercel에서 Folia 웹 앱 호스팅

[繁體中文](vercel.md) · [English](vercel.en.md) · [日本語](vercel.ja.md) · **한국어**

이 설정은 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia)의 웹 프런트엔드를 빌드하고 기존 API 진입점을 유지합니다. 데스크톱이나 모바일 설치 파일, 음악 계정, 음원 서비스를 제공하지는 않습니다.

## GitHub 연결

[Vercel 프로젝트 가져오기](https://vercel.com/new/import)에서 원본 프로젝트가 아닌 **Chancecmh1019/Folia**를 선택하세요. 배포할 브랜치에 [이 배포판의 Vercel 설정](../../vercel.json)이 있는지 확인하세요. 루트는 `public/`이나 `dist/`가 아닌 저장소 루트입니다. Node.js 24 호환 환경을 사용하세요.

GitHub에 푸시하거나 병합해도 자동으로 배포되지 않습니다. 코드 검증은 계속 GitHub Actions에서 진행합니다. 웹 미리보기나 릴리스가 필요할 때는 연결된 Vercel 프로젝트에서 전체 커밋 SHA로 배포를 만들고 환경과 접근 설정을 확인하세요. 보호된 미리보기에서 동일한 커밋을 검증한 후 프로덕션으로 승격합니다. 첫 가져오기에서 즉시 배포될 수 있으므로 접근 설정을 먼저 확인하세요. [Git 배포 설정](https://vercel.com/docs/project-configuration/git-configuration)과 [배포 승격](https://vercel.com/docs/deployments/promoting-a-deployment)을 참고하세요.

## 서비스 및 라우팅

`folia-one`은 Vite로 웹사이트와 가이드를 빌드하고 호스팅합니다. Express 기반의 `folia-one-gateway`는 기존 동일 출처의 QQ, 가사 및 선택적 AI 경로를 처리합니다. QQ 및 가사 요청은 Vercel 실행 시 주입되는 `FOLIA_WEB_API_URL`을 통해 비공개 `folia-one-api`로 전달됩니다. 바인딩을 직접 설정하거나 `VITE_*`에 포함하지 마세요. Windows 배경 화면 도우미, Docker 백엔드, 동기화 서버는 배포하지 않습니다. 유료 AI 기능을 활성화하기 전에 사이트 접근을 제한하세요.

## 먼저 프런트엔드를 확인하고 음원을 설정

처음에는 음원 또는 AI 키 없이 화면과 안내를 확인할 수 있습니다. 설정하지 않은 음원은 재생 가능한 상태가 아닙니다.

보호된 미리 보기에서 서버 전용 `FOLIA_KUGOU_CATALOG_ORIGIN`에 사용 권한이 있는 HTTPS 카탈로그 서비스의 출처를 설정하실 수 있습니다. 경로, 인증 정보, 쿼리는 포함하지 마세요. `GET /api/kugou-catalog/search`는 곡, 앨범 및 공개 재생목록 검색을 지원합니다. 인증 정보는 전달하지 않으며 로그인, 재생 또는 가사는 지원하지 않습니다. 전체 음악 소스의 `VITE_KUGOU_API_BASE`로 지정하지 마세요. 같은 미리 보기에서 `VITE_KUGOU_GUEST_CATALOG=true`를 설정하고 다시 빌드하면 기존 KuGou 검색 화면에서 게스트 카탈로그를 이용할 수 있습니다. 기본값은 꺼짐입니다. 전체 음악 소스가 설정된 경우 해당 소스를 우선합니다.

Vercel 게이트웨이에서 `FOLIA_KUGOU_GUEST_CATALOG=true`를 설정하면 게스트 검색이 켜지고, `false`를 설정하면 꺼집니다. 게이트웨이의 `/runtime-config.js`는 스위치 상태만 공개하며 카탈로그 서비스 URL은 공개하지 않습니다. 값을 바꾼 뒤에는 게이트웨이를 다시 배포해 주세요. 프런트엔드를 다시 빌드할 필요는 없습니다. 카탈로그 출처가 없거나 유효하지 않으면 게스트 검색은 꺼진 상태로 유지됩니다.

- KuGou: 접속 가능하고 사용할 권한이 있는 관리 서비스의 주소를 `VITE_KUGOU_API_BASE`에 지정할 수 있습니다. 같은 사이트에서 승인된 KuGou 백엔드를 이미 제공한다면, `/runtime-config.js`의 `musicApiBases.kugou`에 `/api/kugou`와 같은 경로를 지정할 수 있습니다. 프런트엔드 재빌드는 필요하지 않습니다. 이 설정은 백엔드를 생성하지 않으며 공개 설정에 인증 정보나 키를 넣지 마세요.
- QQ Music: 검증된 API를 사용하거나, 내장 Vercel 핸들러를 사용할 경우 `VITE_QQ_API_BASE=/api/qq`로 설정하고 `QQ_SESSION_SECRET`을 Vercel의 서버 비밀로 저장하세요. `/api/qq/...`가 홈페이지가 아닌 API로 연결되는지 확인하세요. [QQ Music 배포 참고 자료](qq-vercel.ko.md)를 확인하세요.
- AI는 선택 사항입니다. `GEMINI_API_KEY`, `OPENAI_API_KEY`에는 `VITE_`를 붙이지 말고 GitHub나 공개 로그에도 올리지 마세요. 외부 음원 모듈은 검토한 소스에서만 불러오세요. [환경 변수 예시](../../.env.example)를 참고하세요.

## 배포 확인

홈페이지를 열고 `/guide/index.html`에서 번체 중국어, 영어, 일본어, 한국어로 전환한 뒤 플레이어로 돌아가 보세요. API를 활성화했다면 사용 권한이 있는 계정으로 응답, 로그인과 재생을 확인하세요. 화면이 열린다고 재생까지 검증된 것은 아닙니다. Preview를 확인하고 나서 프로덕션 URL 공개를 판단하세요.

현재 호스팅된 URL이 제공된다는 의미는 아닙니다. `npm run build`와 `npm run preview`는 로컬 확인용이며 Vercel Functions를 검증하거나 사이트를 배포하지 않습니다.
