# 桌面歌詞 API

**繁體中文** · [English](lyric-api.en.md) · [日本語](lyric-api.ja.md) · [한국어](lyric-api.ko.md)

## 連線與啟用

在 Electron 桌面版的設定中搜尋「歌詞 API」或「歌詞介面」並啟用，也可從命令面板切換。設定會保留至下次啟動。服務只監聽 IPv4 回環位址 `127.0.0.1:32109`；請使用該位址，不要用可能解析到 IPv6 的 `localhost`。如果連線被拒，先確認桌面程式正在執行、功能已啟用且連接埠未被占用。此功能不是 Folia One 網頁版的 API。

```bash
curl --fail --silent --show-error http://127.0.0.1:32109/v1/lyric
```

## HTTP 回應

| 狀態 | 意義 |
| --- | --- |
| `GET /v1/lyric` → `200` | 成功：JSON 歌詞快照或 JSON `null`（尚無歌詞） |
| `OPTIONS /v1/lyric` → `204` | 預檢成功，沒有回應內容 |
| `404` | 找不到路徑 |
| `405` | 方法不支援；回傳 `Allow: GET, OPTIONS` |

## 資料格式、時間與相容性

這是只讀快照，不包含播放時間、播放狀態、目前行索引或播放控制。回應格式如下；JSON 欄位順序不保證固定。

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

`startTime`、`endTime` 一律以秒計；`offset` 和 `clipStartMs` 則以毫秒計。正的 `offset` 延後歌詞。播放位置來自播放器，對照歌詞時以「片段播放秒數 + (clipStartMs − offset) / 1000」計算；例如片段始於 64.3 秒、已播 9 秒、偏移為 0，歌詞時間為 73.3 秒。請勿用此值改寫播放器進度或時長。舊版 v1 缺少 `clipStartMs` 時以 0 處理。

`wordByWord: true` 表示來自資料源的逐字時間；`false` 表示並非原生逐字時間，不能當成精準逐字標記。逐行歌詞通常會轉成估算的 `words`；仍應容許空陣列。翻譯、羅馬字與背景人聲只有在有資料時才出現。內部識別碼、視覺效果和 TTML 渲染欄位不是公開契約。

### 最小回應範例

```json
{
  "offset": 0,
  "clipStartMs": 0,
  "lines": [{"text": "Hello", "startTime": 1.2, "endTime": 2, "words": [{"text": "Hello", "startTime": 1.2, "endTime": 2}]}],
  "wordByWord": true
}
```

## 存取限制

服務沒有驗證，且回傳 `Access-Control-Allow-Origin: *`。請只給信任的本機程式使用，不要轉送連接埠、對外反向代理或暴露在網路上。瀏覽器仍可能自行限制回環請求。若整合工具需要得知換歌，可低頻輪詢；不需在每一個畫面重繪時重複請求。

[實作與測試](../electron/lyricApi.cjs) · [HTTP contract tests](../test/unit/electron/lyricApi.test.ts)
