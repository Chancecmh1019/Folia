# Vercel에서 Folia 웹 앱 호스팅

[繁體中文](vercel.md) · [English](vercel.en.md) · [日本語](vercel.ja.md) · **한국어**

이 설정은 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia)의 웹 프런트엔드를 빌드하고 기존 API 진입점을 유지합니다. 데스크톱이나 모바일 설치 파일, 음악 계정, 음원 서비스를 제공하지는 않습니다.

## GitHub 연결

[Vercel 프로젝트 가져오기](https://vercel.com/new/import)에서 원본 프로젝트가 아닌 **Chancecmh1019/Folia**를 선택하세요. 배포할 브랜치에 [이 배포판의 Vercel 설정](../../vercel.json)이 있는지 확인하세요. 루트는 `public/`이나 `dist/`가 아닌 저장소 루트입니다. Node.js 24 호환 환경을 사용하세요.

| 항목 | 설정 |
| --- | --- |
| Framework Preset | Vite |
| Install Command | `npm ci --ignore-scripts --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

미리 보기 전에 Production Branch를 확인하세요. 연결된 다른 브랜치는 Preview로 빌드됩니다. 처음 가져올 때 **Deploy**를 선택하면 프로덕션 배포가 생성될 수 있으므로, 공개하지 않을 경우 빌드하거나 링크를 공유하기 전에 접근 설정을 확인하세요. [Git 연동](https://vercel.com/docs/git)과 [Vite 공식 문서](https://vercel.com/docs/frameworks/frontend/vite)를 참고하세요.

## 서비스 및 라우팅

`folia-one`은 공개 Vite 서비스입니다. 브라우저는 동일 출처의 `/api/qq`, `/api/qq/…`, `/api/lyric-proxy`를 계속 사용하며, `folia-one`의 서버 함수가 요청을 비공개 `folia-one-api`로 전달합니다. Vercel은 실행 시 `FOLIA_WEB_API_URL`을 주입합니다. 직접 설정하거나 `VITE_*`에 포함하지 마세요. 이 구성은 Windows 배경 화면 도우미, Docker 백엔드, 동기화 서버를 배포하지 않습니다. 유료 AI 기능을 활성화하기 전에 접근을 제한하세요.

## 먼저 프런트엔드를 확인하고 음원을 설정

처음에는 음원 또는 AI 키 없이 화면과 안내를 확인할 수 있습니다. 설정하지 않은 음원은 재생 가능한 상태가 아닙니다.

- KuGou: 접속 가능하고 사용할 권한이 있는 관리 서비스의 주소를 `VITE_KUGOU_API_BASE`에 지정할 수 있습니다.
- QQ Music: 검증된 API를 사용하거나, 내장 Vercel 핸들러를 사용할 경우 `VITE_QQ_API_BASE=/api/qq`로 설정하고 `QQ_SESSION_SECRET`을 Vercel의 서버 비밀로 저장하세요. `/api/qq/...`가 홈페이지가 아닌 API로 연결되는지 확인하세요. [QQ Music 배포 참고 자료](../qq-music-deployment.md)를 확인하세요.
- AI는 선택 사항입니다. `GEMINI_API_KEY`, `OPENAI_API_KEY`에는 `VITE_`를 붙이지 말고 GitHub나 공개 로그에도 올리지 마세요. 외부 음원 모듈은 검토한 소스에서만 불러오세요. [환경 변수 예시](../../.env.example)를 참고하세요.

## 배포 확인

홈페이지를 열고 `/guide/index.html`에서 번체 중국어, 영어, 일본어, 한국어로 전환한 뒤 플레이어로 돌아가 보세요. API를 활성화했다면 사용 권한이 있는 계정으로 응답, 로그인과 재생을 확인하세요. 화면이 열린다고 재생까지 검증된 것은 아닙니다. Preview를 확인하고 나서 프로덕션 URL 공개를 판단하세요.

현재 호스팅된 URL이 제공된다는 의미는 아닙니다. `npm run build`와 `npm run preview`는 로컬 확인용이며 Vercel Functions를 검증하거나 사이트를 배포하지 않습니다.
