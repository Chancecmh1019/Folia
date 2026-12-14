# Folium 음원 모드 개발

[繁體中文](source-start.md) · [English](source-start.en.md) · [日本語](source-start.ja.md) · **한국어**

## 용도에 맞는 인터페이스 선택

음원 모드는 데스크톱 Folia에 새 음원을 등록합니다. 활성화된 음원에서 검색하거나 가사를 읽기만 한다면 `folium.omni`를 먼저 사용하세요. 웹용 음원을 만들 때는 데스크톱 진입점 대신 [웹 음원 가이드](web-sources.ko.md)를 참고하세요.

## 오프라인 예제로 시작

[전체 예제 매니페스트](../../dev/folium/sample-source-full/mod.json)를 살펴보세요. 이 예제는 합성 오디오와 테스트 데이터를 사용하며 외부 서비스나 로그인이 필요하지 않습니다. 저장소 루트에서 아래 검사를 실행한 뒤 [데스크톱 개발 절차](quickstart.ko.md)에 따라 테스트 환경에서 모드를 불러오세요. 정적 검사로 재생 동작까지 검증할 수는 없습니다.

```bash
npm run folium:check dev/folium/sample-source-full
```

## 먼저 등록하고 결과를 구분

`mod.json`에 `"folium": 2`, `client` 진입점과 비어 있지 않은 `sources`를 선언합니다. `export default function activate(folium)`을 내보낸 뒤 첫 비동기 대기 전에 `folium.sources.register`를 호출합니다. 등록할 음원 ID는 매니페스트와 일치해야 하며, 필요한 표준 기능 버전은 `requires`에 적습니다.

해당 데이터가 없음을 확인한 경우에만 빈 결과를 반환합니다. 연결 실패, 시간 초과, 해석할 수 없는 응답은 `folium.sources.error`로 분류한 오류를 던져 일시적 장애가 가사 없음으로 기록되지 않게 합니다.

정확한 반환 타입과 기능은 [음원 계약](../../src/mods/folium/sources/contract.ts)과 [상세 레퍼런스](sources.md)를 참고하세요.
