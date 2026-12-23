# Folia v0.0.1-dev.6

Folia v0.0.1-dev.5에서 v0.0.1-dev.6까지의 변경 사항입니다.

## 새 기능

- `feat(visualizer):` Compose bilingual lyrics in Director
  여섯 가지 이중 언어 가사 스타일을 선택할 수 있습니다. 후렴 레이아웃을 유지하고 포스터 이미지를 저장하거나 가사를 제외한 구성을 공유할 수 있습니다.

## 수정

- `fix(ytm):` Keep Mixes and radio on the signed-in account
  복원한 믹스 링크와 곡 라디오에 로그인한 계정을 사용하며 게스트 대기열로 대체하지 않습니다. 실제 계정의 맞춤 추천은 검증하지 않았습니다.
- `fix(ytm):` Keep redacted session evidence across restarts
  다시 시작해도 민감한 정보를 제외한 로그인·복구 기록을 유지하며 짧은 시간에 반복된 신호는 줄입니다. 불명확한 응답이 계속되면 다시 로그인하도록 안내하되 로그아웃으로 확정하지 않습니다.
- `fix(ytm):` Keep private uploads out of shared track caches
  비공개 업로드 곡은 공용 곡 캐시에 저장하지 않으며, 제목에서 오디오 확장자와 파일명 형식의 번호를 제거합니다. 실제 계정의 재생은 검증하지 않았습니다.
- `fix(lyrics):` Match lyrics across catalog languages without changing recordings
  같은 곡의 일본어·영어 대체 표기로 가사를 찾고 녹음 버전을 확인합니다. 재생과 미리 불러오기에 같은 일치 확인 방식을 적용합니다.
- `fix(sources):` Clarify source build and packaging errors
  음원 빌드·패키징에서 누락된 의존성, 잘못된 진입점, 패키지 제한을 영어로 안내합니다. 일치 확인 규약을 테스트와 Folium 문서에 반영했습니다.
- `fix(ponder):` Report cycles in derived anchors
  Ponder 파생 앵커에 순환 참조가 생기면 관련 앵커의 순서를 표시합니다.

## 지원 플랫폼

- `scope(release):` Keep platform and account limits explicit
  Windows x64, Apple Silicon macOS, Linux x64, 웹을 지원합니다. YouTube Music 게스트 스트리밍이나 무인 설치는 추가되지 않았습니다.
