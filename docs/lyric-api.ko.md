# 데스크톱 가사 API

[繁體中文](lyric-api.md) · [English](lyric-api.en.md) · [日本語](lyric-api.ja.md) · **한국어**

## 활성화 및 연결

Electron 데스크톱 앱 설정에서 가사 API를 켭니다. 명령 팔레트에서도 전환할 수 있으며 재시작 후에도 설정이 유지됩니다. 서버는 IPv4 루프백 `127.0.0.1:32109`에서만 수신합니다. IPv6로 해석될 수 있는 `localhost` 대신 이 주소를 사용하세요. 연결이 거부되면 앱 실행 여부, API 설정, 포트 사용 여부를 확인하세요. Folia One 웹 API는 아닙니다.

```bash
curl --fail --silent --show-error http://127.0.0.1:32109/v1/lyric
```

## HTTP 응답

| 상태 | 의미 |
| --- | --- |
| `GET /v1/lyric` → `200` | 성공: 가사 JSON 또는 JSON `null`(가사 없음) |
| `OPTIONS /v1/lyric` → `204` | 사전 요청 성공, 본문 없음 |
| `404` | 알 수 없는 경로 |
| `405` | 지원하지 않는 메서드. `Allow: GET, OPTIONS` 반환 |

## 응답 구조, 시간 및 호환성

읽기 전용 스냅숏입니다. 재생 위치나 상태, 현재 가사 줄 번호, 재생 제어는 포함하지 않습니다. JSON 필드의 순서는 보장되지 않습니다.

```ts
type LyricResponse = LyricData | null;

interface LyricData {
  offset: number;
  clipStartMs: number;
  lines: LyricLine[];
  wordByWord: boolean;
  title?: string;
  artist?: string;
}

interface LyricLine {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
  backgroundVocals?: BackgroundVocal[];
}

interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
}

interface BackgroundVocal {
  text: string;
  startTime: number;
  endTime: number;
  words: LyricWord[];
  translation?: string;
  romanization?: string;
}
```

`startTime`과 `endTime`은 초, `offset`과 `clipStartMs`는 밀리초입니다. 양수 `offset`은 가사를 늦춥니다. 가사 시간은 미리 듣기 재생 시간(초) + (clipStartMs − offset) / 1000으로 계산합니다. 예를 들어 원곡 64.3초에서 시작한 미리 듣기가 9초 재생되었다면 오프셋이 없을 때 가사 시간은 73.3초입니다. 표시되는 재생 위치나 길이는 바꾸지 마세요. 이전 v1에서 `clipStartMs`가 없으면 0으로 처리합니다.

`wordByWord: true`는 원본의 단어별 시각을 뜻합니다. `false`이면 원본의 정확한 단어별 시각이 아닙니다. 줄 단위 가사도 보통 추정된 `words`를 제공하지만 빈 배열을 허용해야 합니다. 번역, 로마자 표기, 배경 보컬은 해당 데이터가 있을 때만 포함됩니다. 내부 식별자, 시각 효과, TTML 렌더링 정보는 공개 규격이 아닙니다.

### 최소 응답 예시

```json
{
  "offset": 0,
  "clipStartMs": 0,
  "lines": [{"text": "Hello", "startTime": 1.2, "endTime": 2, "words": [{"text": "Hello", "startTime": 1.2, "endTime": 2}]}],
  "wordByWord": true
}
```

## 접근 제한

인증이 없고 `Access-Control-Allow-Origin: *`를 반환합니다. 신뢰할 수 있는 로컬 프로그램에서만 사용하세요. 포트 포워딩이나 공개 리버스 프록시로 네트워크에 노출하지 마세요. 브라우저가 루프백 요청을 별도로 제한할 수 있습니다. 곡 전환을 감지하려면 낮은 빈도로 요청하세요.

[구현 및 테스트](../electron/lyricApi.cjs) · [HTTP contract tests](../test/unit/electron/lyricApi.test.ts)
