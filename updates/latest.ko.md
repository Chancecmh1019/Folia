# Folia v0.0.1-dev.4

YouTube Music 계정 연결 복구, 다국어 가사 매칭, 문서 및 Folium 모듈 호환성을 개선했습니다.

[v0.0.1-dev.3 → v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.3...v0.0.1-dev.4)

## 새 기능

- `feat(folium):` Support Folium 2.3 modules
  Folium 2.3의 소스별 로그인 양식과 웹 소스 API 버전 확인을 지원합니다. 기존 모듈 서명 및 호환성 검사는 유지됩니다.
- `feat(docs):` Redesign the project and documentation entry points
  프로젝트와 문서 첫 화면을 개편하고 플레이어, 플랫폼별 다운로드, 안내서 및 크레딧을 영어, 번체 중국어, 일본어, 한국어로 제공합니다.

## 수정

- `fix(ytm):` Add account-scoped playback actions for uploads
  데스크톱에서는 현재 계정의 보관함에 표시된 업로드 곡만 재생을 시도하며 YouTube Music 플레이어 열기도 제공합니다. 실제 계정에서의 재생은 확인하지 않았습니다.
- `fix(ytm):` Make upload-list failures recoverable
  그리드, Bravais 및 터미널 스타일 보기에서 일시적인 계정 조회 실패를 빈 목록으로 처리하지 않습니다. 재시도 시 불러온 곡을 유지하고 실패한 페이지부터 이어서 불러옵니다.
- `fix(ytm):` Verify session rejection before signing out
  별도의 계정 확인으로 실제 로그아웃과 일시적 오류를 구분합니다. 조건을 충족하는 조회만 재시도하고 쓰기는 다시 보내지 않습니다. 선택적 곡 정보 조회는 실패 후 잠시 중단됩니다.
- `fix(ytm):` Keep personal Mixes on the account route
  로그인 상태의 홈에서 가져온 개인 믹스는 해당 계정 정보를 유지하며 확인이 실패해도 게스트 결과로 대체하지 않습니다.
- `fix(ytm):` Honor catalog language and alternate artist credits
  곡 정보 언어로 일본어를 선택하면 일본어 카탈로그 설정을 사용합니다. 가사 일치 여부를 확인할 때 같은 녹음의 다른 언어 제목 또는 아티스트 이름으로 다시 시도할 수 있습니다.
- `fix(lyrics):` Honor the QQ Only setting throughout lookup
  QQ 음악만 사용하도록 설정하면 다른 소스의 캐시 가사가 잠깐 표시되거나 QQ에서 일치하는 가사를 찾지 못했을 때 그대로 남지 않습니다. 녹음 및 버전 확인은 유지됩니다.
- `fix(i18n):` Polish Traditional Chinese and Folia diagnostics
  인터페이스, 기본 제공 소스 및 도구 메시지의 번체 중국어 표현을 다듬었습니다. 빌드 진단에는 Folia 이름과 문제 확인에 필요한 리비전 정보가 표시됩니다.

## 지원 플랫폼

- `scope(release):` Separate four-platform release checks from live account tests
  릴리스 대상은 Windows x64, macOS Apple Silicon, Linux x64 및 웹입니다. 웹에 비로그인 YouTube Music 스트리밍을 추가하지 않았으며 자동 업데이트 설치는 비활성화되어 있습니다.
