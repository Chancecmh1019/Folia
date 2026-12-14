# Folium API 및 진입점 선택

[繁體中文](api-guide.md) · [English](api-guide.en.md) · [日本語](api-guide.ja.md) · **한국어**

## 호스트 호환성 확인

현재 소스 코드는 Folium 2.2를 구현합니다. 실행 중 모드에 제공되는 버전은 `folium.host.folium`에서 확인할 수 있습니다. `mod.json`에 `"folium": 1`을 선언한 모드에는 Folium 2 호스트에서도 1.10 인터페이스가 제공됩니다. Folia 앱이 업데이트되었다는 이유만으로 2.x에서 추가된 멤버를 호출하지 마세요. 앱과 Folium 계약의 버전은 서로 다릅니다.

## 실행 환경과 권한 선택

`client` 진입점은 `export default function activate(folium)`으로 활성화 함수를 내보냅니다. `folium.env.context`로 기본 창(`main`)과 동영상 내보내기 창(`export`)을 구분합니다. 이 `main` 값은 매니페스트의 `main` 진입점과 다릅니다. 후자는 데스크톱 Node.js 메인 프로세스에서 실행되며 `module.exports`로 함수를 내보냅니다. 메인 프로세스가 필요할 때만 추가하고 신뢰할 수 있는 모드만 불러오세요.

작업별로 권한을 선언합니다. 재생 제어에는 `playback.control`이, 재생 대기열 전체를 교체하려면 `playback.queue`가 필요합니다. 전자는 후자의 권한을 부여하지 않습니다. 모드를 비활성화하거나 다시 불러올 때 타이머와 리스너가 정리되는지 확인하세요.

## 시그니처 및 예제 확인

정확한 시그니처는 [자동 생성 API 레퍼런스](api.md) 또는 [타입 정의](../../mods/folium.d.ts)를 참고하세요. 자동 생성 문서와 계약 주석은 원문을 유지하며, 수동 수정 사항은 다시 생성할 때 덮어쓰입니다. 처음이라면 [모드 시작하기](quickstart.ko.md)부터 읽으세요. 웹 미리보기는 데스크톱 모드 지원을 검증하지 않습니다.
