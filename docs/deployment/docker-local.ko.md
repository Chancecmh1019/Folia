# 소스에서 Docker 로컬 테스트 구성 실행

[繁體中文](docker-local.md) · [English](docker-local.en.md) · [日本語](docker-local.ja.md) · **한국어**

이 가이드는 이 저장소의 소스로 웹과 동기화 서비스의 테스트 구성을 빌드합니다. 업스트림 배포 이미지 사용이나 이 배포판의 이미지 제공을 뜻하지 않습니다. Vercel과 별개이며 로컬 데이터는 Folia One에 동기화되지 않습니다.

## 별도의 Docker 환경에서 실행

Docker Engine, Compose v2, OpenSSL, curl이 필요합니다. 기존 서비스를 운영하는 환경과 분리하고 저장소 루트에서 실행하세요. 웹과 동기화 포트는 `127.0.0.1`에만 바인딩됩니다. 포트가 사용 중이면 `FOLIA_HTTP_PORT` 또는 `FOLIA_SYNC_PORT`를 변경하고 새 포트로 확인하세요. 기존 컨테이너는 변경하지 마세요.

```bash
export FOLIA_IMAGE_NAMESPACE=folia-local
export SYNC_TOKEN="$(openssl rand -hex 32)"
export FOLIA_HTTP_BIND=127.0.0.1 FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_HTTP_PORT=18080 FOLIA_SYNC_PORT=13000
export FOLIA_SYNC_DATA_DIR="$(mktemp -d)"

folia_compose() {
  docker compose -p folia-local-check \
    -f deploy/docker/compose.yaml -f deploy/docker/compose.build.yaml "$@"
}

folia_compose config --quiet
folia_compose build
folia_compose up -d --wait
folia_compose ps
curl --fail --silent --show-error http://127.0.0.1:18080/healthz
curl --fail --silent --show-error http://127.0.0.1:18080/api/healthz
curl --fail --silent --show-error http://127.0.0.1:13000/health
```

## 확인 및 종료

상태 확인이 성공하면 같은 컴퓨터에서 `http://127.0.0.1:18080`을 여세요. 음원 로그인이나 재생을 테스트하는 것은 아닙니다. 아래 명령은 같은 셸에서 실행하며 파일이나 Docker 볼륨을 삭제하지 않습니다. 동기화 데이터는 이번 실행용 임시 디렉터리에 저장됩니다. 필요한 데이터는 백업하세요.

```bash
folia_compose down
```

## 배포 범위

웹 게이트웨이와 분리된 동기화 서버만 호스트 포트에 매핑됩니다. 웹 API, QQ, KuGou에 개별 공개 포트가 필요하지 않습니다. 테스트 HTTP 서비스를 외부에 공개하거나 토큰, API 키, 환경 파일을 커밋하지 마세요. 현재 Compose 소스 기준이며 전체 참고 자료에는 업스트림의 이전 정보도 포함됩니다.

[기본 Compose 구성](../../deploy/docker/compose.yaml) · [로컬 빌드 오버라이드](../../deploy/docker/compose.build.yaml) · [전체 Docker 참고 자료](../../deploy/docker/README.md) · [Cloudflare 가이드](../../deploy/web/CLOUDFLARE_MIGRATION.md)
