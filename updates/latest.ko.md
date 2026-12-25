# Folia v0.0.1-dev.7

Folia v0.0.1-dev.6에서 v0.0.1-dev.7까지의 변경 사항.

- 배포 채널: Dev (사전 출시)
- [v0.0.1-dev.6 이후 변경 사항 비교](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.6...v0.0.1-dev.7)

## 기능

- `feat(director):` Render five lyric compositions on the shared Pixi stage
  Director는 공용 Pixi 스테이지에서 재생 위치와 후렴 구간에 맞춰 다섯 가지 가사 구도를 표시합니다. 박자에 맞춘 컷 전환은 선택 사항이며, 계획된 전체 템플릿은 포함되지 않습니다.
- `feat(visualizer):` Draw sung characters in stroke order
  지원되는 가사 장면에서 히라가나를 포함한 한중일 문자를 필순대로 그립니다. 표시 글꼴의 굵기별로 획을 계산하고 캐시하며, 시작된 줄의 타이밍은 유지합니다.
- `feat(visualizer):` Add daylight and snowy views to Nebbia
  Nebbia에 낮 풍경과 눈 내리는 거리를 추가했습니다. 창밖 풍경과 유리를 따로 선택할 수 있으며, 분리 음원 분석이 있으면 눈과 버스 움직임이 각각 보컬과 킥 드럼에 반응합니다.
- `feat(library):` Improve local cover matching
  커버가 없는 곡에 로컬 앨범 커버를 표시할 수 있습니다. 일괄 매칭에서는 앨범이 일치하는 온라인 커버로 교체하거나 아티스트가 다른 후보를 검토할 수 있습니다. 오디오 파일 태그는 변경하지 않습니다.
- `feat(library):` Choose the wide Bravais home info strip
  Bravais 홈의 넓은 정보 표시줄을 두 열 또는 좁은 책등 형태로 전환할 수 있습니다. 가로 정보 표시줄은 그대로 유지됩니다.
- `feat(windows):` Register Windows media controls from Folia
  Windows에서 Chromium 대신 Folia가 시스템 미디어 컨트롤을 등록하도록 설정하고 커버 해상도를 선택할 수 있습니다. 다시 시작하면 적용됩니다.
- `feat(spotify):` Add opt-in Spotify Connect controls
  데스크톱 Spotify Connect는 기본적으로 꺼져 있습니다. 기기 간 전환, 원격 대기열 및 재생목록 조작, 볼륨과 상태 동기화를 지원하며 프록시, 시간 초과, 재시도 간격을 반영합니다. 실제 계정 호환성은 확인하지 않았습니다.
- `feat(folium):` Expand source and scene capabilities in Folium 2.5
  Folium 2.5에서 모듈이 저장된 분석과 실시간 측정값을 읽고, 장면을 나열하거나 권한이 있을 때 전환할 수 있습니다. 소스별 로그인 양식과 재생 커버 URL도 지원합니다.

## 수정

- `fix(language):` Follow the system language and preserve original track text
  최초 실행은 시스템 언어를 따르며 수동 선택이 우선합니다. 원격 제어, 시스템 미디어 정보, 스테이지, Discord 및 OBS의 표시를 번체 중국어로 변환해도 원본 데이터나 검색 키는 바뀌지 않습니다. 곡별로 원문을 유지할 수도 있습니다.
- `fix(library):` Keep filtered views distinct from the playback queue
  필터링한 목록에서 곡을 선택해도 기본적으로 전체 모음을 재생합니다. 표시된 곡만 대기열에 넣도록 설정할 수 있으며 전체 재생, 셔플, 일괄 추가는 필터에 따릅니다.
- `fix(ytm):` Remove the extra link from private-upload playback
  비공개 업로드는 Folia의 기존 재생 진입점을 사용하며 별도 플레이어 링크를 표시하지 않습니다. 실제 계정 재생 및 데스크톱 업그레이드는 아직 확인하지 않았습니다.
- `fix(ytm):` Distinguish unknown sign-in signals after restart
  민감 정보를 제거한 API 관찰 기록을 다시 시작한 뒤에도 보관하고, 수집할 수 없는 브라우저 신호는 알 수 없음으로 표시합니다. 진단 개선이며 세션 갱신 방식은 바꾸지 않았습니다.
- `fix(lyrics):` Handle additional LRC timestamps and embedded SYLT
  LRC의 정수 초, 이중 괄호 및 줄 시작의 연속 시간 태그를 정규화합니다. 업데이트한 메타데이터 리더가 내장 SYLT 단어를 가사 줄로 병합합니다.
- `fix(wallpaper):` Allow text entry in wallpaper mode
  배경화면 모드에서 별도의 입력 오버레이가 입력한 텍스트를 원래 필드로 전달하며, 기본 배경화면을 잠그지 않습니다.
- `fix(updater):` Discard stale Windows differential update maps
  Windows 설치 파일과 일치하지 않는 차등 업데이트 캐시를 제거하고, 업데이트 진단을 별도의 로그에 기록합니다.
- `fix(build):` Restore four-language coverage after upstream integration
  번체 중국어, 일본어, 한국어 인터페이스의 누락 항목을 채우고 기존 모듈 레이블과 로컬 라이브러리 안내를 수정했습니다. 검증 기준은 그대로입니다.

## 지원 범위

- `scope(release):` Keep platform and account limits explicit
  Windows x64, macOS Apple silicon, Linux x64 및 Web이 대상입니다. YouTube Music 게스트 스트리밍, 무인 설치 또는 검토 범위 밖의 업스트림 소스는 추가하지 않았습니다.
