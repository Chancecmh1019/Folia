# Folia v0.0.1-dev.5

Folia v0.0.1-dev.4에서 v0.0.1-dev.5까지의 변경 사항입니다.

## 새 기능

- `feat(updates):` Notify and download desktop updates
  데스크톱 앱은 적용 가능한 업데이트를 주기적으로 확인하고, 백그라운드에서 설치 파일을 내려받아 SHA-256을 검증할 수 있습니다. 설치는 직접 시작해야 합니다.
- `feat(ytm):` Add redacted sign-in diagnostics
  쿠키나 토큰을 노출하지 않고 로그인 상태를 확인할 수 있습니다. 로그인 정책은 변경하지 않았습니다.
- `feat(docs):` Refresh the four-language project pages
  영어, 번체 중국어, 일본어, 한국어 README를 개편해 밝은 테마와 어두운 테마용 이미지 및 안내서와 다운로드 링크를 정리했습니다.

## 수정 사항

- `fix(library):` Localize YouTube Music library labels
  기본 업로드 및 좋아요 표시한 음악의 이름이 보관함 카드, 바로가기, 목록 제목에서 화면 언어를 따릅니다. 직접 만든 재생목록 이름은 유지하며 다른 서비스의 클라우드 저장소와 구분합니다.
- `fix(ytm):` Keep library and saved Mixes tied to the signed-in account
  보관함 조회와 재생목록 페이지 캐시를 계정별로 분리하고, 다시 시작한 뒤 저장한 믹스를 열기 전에 원래 계정을 확인합니다. 실제 계정의 맞춤 추천은 확인하지 않았습니다.
- `fix(ytm):` Revalidate restored private uploads
  비공개 업로드 곡을 다시 열 때 현재 계정의 업로드 목록을 페이지별로 조회해 소유 여부를 확인합니다. 실제 계정에서의 재생은 확인하지 않았습니다.
- `fix(backup):` Preserve legacy Ponder backup data
  백업과 복원 시 이전 버전의 Ponder 설정을 유지합니다.
- `fix(desktop):` Register existing metadata and language settings
  데스크톱 앱의 기존 메타데이터 통신 경로와 메타데이터 언어 설정을 등록했습니다.
- `fix(i18n):` Align Traditional Chinese tool messages and documentation
  개발 도구 진단과 이슈 분류 응답의 번체 중국어 문구를 다듬고 소스 매니페스트 테스트의 예상 문구를 맞췄습니다.
- `fix(sync):` Update the optional sync server dependency
  선택형 동기화 서버의 Hono 버전을 4.13.26으로 고정했습니다. 플레이어 배포 파일에는 동기화 서비스를 추가하지 않았습니다.

## 지원 플랫폼

- `scope(release):` Keep platform and account limits explicit
  Windows x64, macOS Apple Silicon, Linux x64 및 웹을 지원합니다. 게스트 YouTube Music 스트리밍과 무인 설치는 추가하지 않았습니다.
