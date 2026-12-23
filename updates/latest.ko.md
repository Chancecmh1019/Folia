# Folia v0.0.1-dev.6

Folia v0.0.1-dev.5에서 v0.0.1-dev.6까지의 변경 사항입니다.

## 새 기능

- `feat(visualizer):` Compose bilingual lyrics in Director
  여섯 가지 스타일을 선택하고 포스터를 저장하거나 가사를 제외한 구성을 공유할 수 있습니다.

## 문제 수정

- `fix(sources):` Clarify source build and packaging errors
  음원 빌드 및 패키징 도구가 누락된 의존성, 잘못된 진입점, 패키지 제한을 영어로 안내합니다.

- `fix(ytm):` Keep restored mixes on the signed-in account
  복원한 믹스와 라디오에 현재 계정을 사용하고 응답이 불명확하면 로그인을 유지합니다. 민감한 정보를 제외한 진단 기록을 제공합니다.

- `fix(lyrics):` Check recording editions across catalog languages
  같은 녹음의 일본어와 영어 정보를 비교하고 업로드한 곡 제목에서 오디오 파일 확장자를 제거합니다.
