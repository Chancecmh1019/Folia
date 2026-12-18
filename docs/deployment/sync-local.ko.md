# Folia 동기화 서버 로컬 운영

[繁體中文](sync-local.md) · [English](sync-local.en.md) · [日本語](sync-local.ja.md) · **한국어**

동기화 서버는 Folia One과 별개이며 Cloudflare 배포로 실행되지 않습니다. 이 안내에서는 Docker Compose와 SQLite를 사용하며 같은 컴퓨터에서만 접속합니다. 다른 기기에서 접속하려면 관리되는 사설 네트워크 또는 HTTPS, 접근 제어, 백업을 별도로 구성하세요. 루프백 바인딩만 해제해 서버를 공개하지 마세요.

## 시작

Docker Compose v2를 설치합니다. 저장소 루트에서 `sync-server/.env`를 만들고 암호 관리자로 생성한 32자 이상의 무작위 문자열을 `SYNC_TOKEN`에 설정합니다. 이 토큰은 동기화 데이터 읽기와 쓰기 권한을 부여합니다. 파일을 커밋하거나 공유하지 말고 `DASHBOARD_TOKEN`은 설정하지 마세요. 다음 명령은 Bash에서 실행합니다.

```bash
export FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_SYNC_PORT=13000
docker compose -f deploy/docker/compose.sync.yaml config --quiet
docker compose -f deploy/docker/compose.sync.yaml up --build -d
curl --fail http://127.0.0.1:13000/health
```

## 검증

`/health`의 정상 응답은 서버가 실행 중이라는 뜻이며 인증이나 데이터 전송을 검증하지는 않습니다. 같은 컴퓨터의 Folia 동기화 설정에 `http://127.0.0.1:13000`과 동일한 토큰을 입력한 뒤, 삭제해도 되는 데이터로 업로드와 복원을 먼저 확인하세요. 응답이 없으면 컨테이너 상태와 포트를 확인하세요. 자격 증명이 포함된 설정이나 로그를 공개 이슈에 올리지 마세요.

## 백업

같은 Compose 파일을 지정해 `stop`으로 서비스를 중지한 뒤, SQLite 보조 파일이 있으면 함께 포함하여 `sync-server/data/` 디렉터리 전체를 백업하세요. 백업은 암호화하고 격리된 환경에서 복원을 검증하세요. 동기화는 별도 백업을 대신하지 않습니다.

[문서 목록](../README.ko.md)
