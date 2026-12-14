# Vercel에서 QQ Music 활성화

[繁體中文](qq-vercel.md) · [English](qq-vercel.en.md) · [日本語](qq-vercel.ja.md) · **한국어**

Folia One은 QQ 계정 없이 빌드됩니다. 아래는 관리자가 동일 출처의 QQ 음원을 선택적으로 설정하는 방법이며 로그인이나 사이트 공개를 수행하지 않습니다. 데스크톱, Docker, Cloudflare는 별도의 안내를 확인하세요.

## 설정 방법

Vercel에 웹 구성을 배포한 뒤 테스트하려는 환경에 아래 프런트엔드 기본 주소를 설정하고 다시 빌드하세요. 프런트엔드 환경 변수에는 비밀 값을 넣지 마세요.

```env
VITE_QQ_API_BASE=/api/qq
```

같은 환경에 서버 전용 `QQ_SESSION_SECRET`을 추가합니다. QQ 계정, 비밀번호, 로그인 쿠키가 아니며 새 무작위 값으로 생성합니다. `VITE_` 접두사를 쓰거나 커밋, 공개 로그, 화면 캡처에 포함하지 마세요. 프리뷰와 프로덕션의 값은 분리하고 변경 후 다시 배포하세요. `FOLIA_WEB_API_URL`은 Vercel이 게이트웨이에 주입하므로 직접 설정하지 않습니다.

## 설정, 로그인, 재생 확인

권한이 있는 Vercel 계정으로 자신의 배포 주소에서 `/api/qq/login/channels`를 여세요. Folia 홈페이지가 아니라 JSON이 반환되어야 합니다. `data.channels`와 `data.configured`를 확인하세요. `configured: false`는 서버 설정이 누락됐다는 뜻이며, `true`가 로그인이나 재생 성공을 뜻하지는 않습니다.

Vercel에서는 QQ 웹 로그인 및 WeChat QR 로그인을 사용할 수 있지만 QQ Music 앱 내 QR 스캔은 지원하지 않습니다. 설정 후 승인된 테스트 계정과 재생 가능한 곡으로 로그인과 재생을 각각 확인하세요. 실제 인증 정보를 테스트 자료나 Issue에 포함하지 마세요.

홈페이지 또는 404이면 동일 출처 경로와 배포 리비전을 확인하세요. 502 또는 503이면 내부 서비스를 공개하지 말고 게이트웨이와 내부 서비스 상태를 확인하세요. `wechat`만 나오면 QQ 웹 로그인을 포함한 리비전인지 점검하세요. 보호된 프리뷰에서 확인할 수 있으며 공개는 필요하지 않습니다.

[Vercel 설정](vercel.ko.md) · [다른 플랫폼의 QQ Music](../qq-music-deployment.md) · [경로 테스트](../../project/vercel-deployment.test.cjs)
