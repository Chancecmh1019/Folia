# 클라이언트 로그

[繁體中文](client-logging.md) · [English](client-logging.en.md) · [日本語](client-logging.ja.md) · **한국어**

## 보기, 필터링 및 저장

설정의 개발자 항목을 열거나 플레이어에서 Alt+Shift+D를 누르고 Console을 선택합니다. 두 곳은 같은 수집 스위치를 사용합니다. 끄면 패널 수집과 데스크톱 실행 로그 파일 기록이 모두 중지됩니다. 패널에는 최근 1,000개 항목을 메모리에 저장하므로 종료한 세션은 복구할 수 없습니다. 데스크톱에서 `logs/runtime/`에 저장하는 옵션은 기본적으로 꺼져 있습니다. 패널을 지워도 이미 저장된 파일은 삭제되지 않습니다.

패널을 비우고 문제를 한 번 재현한 다음 검색어, 수준 또는 모듈로 좁힙니다. 관련 구간만 복사하세요. 선택하지 않은 상태에서 복사하면 화면에 보이는 행만 복사되며, 전체 버퍼는 복사되지 않습니다. 숨긴 모듈과 수준은 유지됩니다.

## 공유 전 확인

패널로 전달되는 데스크톱 메인 프로세스 로그와 데스크톱 실행 로그 파일은 일부 인식 가능한 쿠키 값을 가립니다. 모든 자격 증명, URL, 개인정보를 제거하지는 않으며 렌더러가 패널에 직접 수집한 내용에는 적용되지 않습니다. 공개 전에 쿠키, Authorization 헤더, 토큰, API 키, 내부 네트워크 주소, 이메일, 비공개 파일 경로, 공유 URL을 지우세요. 오류 유형, 발생 위치, 시각, 재현 단계는 남깁니다.

## 개발 시 기록 규칙

`console.log`, `info`, `warn`, `error`, `debug`를 직접 호출합니다. 줄 앞에 공백이 없는 일관된 `[Module]` 태그를 붙입니다. 렌더링할 때마다 반복하는 대신 판단 근거, 결과와 소요 시간을 남깁니다. 마스킹만 믿고 자격 증명을 기록하지 마세요.

```js
console.info('[Audio] Playback initialization completed', { elapsedMs: 42 });
```

메인 프로세스 로그는 기록기가 설치된 뒤부터 전달되며 새 창은 이전 메인 프로세스 항목을 최대 300개 받을 수 있습니다. 설치 전에 `console.log` 참조를 저장하지 말고 기록하는 시점에 호출하세요. 렌더러는 기록기가 설치된 이후 창 오류와 처리되지 않은 Promise 거부도 수집합니다.

## 구현 참조

- [`consoleLogBuffer.ts`](../src/utils/consoleLogBuffer.ts)
- [`consoleLogFilters.ts`](../src/utils/consoleLogFilters.ts)
- [`ConsoleLogPanel.tsx`](../src/components/shared/ConsoleLogPanel.tsx)
- [`debugHost.cjs`](../electron/debug/debugHost.cjs)
