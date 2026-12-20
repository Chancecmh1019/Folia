# Stage API 請求與響應 Schema

本文件描述桌面端本地 Stage API 的 HTTP / WebSocket 契約。預設服務地址為 `http://127.0.0.1:32107`，實際連線埠以 Folia 設定中的 Stage 埠為準。

## 通用約定

- 除 `GET /stage/health` 外，所有 HTTP 接口都需要 `Authorization: Bearer <token>`。會話封面（`GET /stage/media/session/<id>/cover` 等媒體地址）也不需要，頁面直接用 `<img>` 讀。
- 本機程式不必讓使用者複製 token：Stage API 開著時，Folia 把地址和 token 寫進連線檔案（見下面「連線檔案」），關掉、退出時刪掉，重新生成 token 時改寫。
- `WS /stage/player/ws` 支持 `Authorization: Bearer <token>`，也支持 `?token=<token>`。
- HTTP JSON 請求請使用 `Content-Type: application/json`。
- `POST /stage/session` 支持 `application/json` 和 `multipart/form-data`。
- 時間欄位如 `positionMs`、`durationMs`、`sampledAtMs`、`updatedAt` 均為毫秒；其中 `sampledAtMs`、`updatedAt` 是 Unix epoch 毫秒。
- HTTP 錯誤通常返回 `ErrorPayload`。少數基礎拒絕路徑只返回 `{ "error": string }`，例如未授權、Stage 未啟用或路由不存在。

```ts
type StageSource = 'stage-api' | 'now-playing';
type StageActiveEntryKind = 'lyrics' | 'media';
type PlayerState = 'IDLE' | 'PLAYING' | 'PAUSED';
type StagePlayerPlaybackContext =
  | 'normal-playback'
  | 'stage-session'
  | 'external-playback-source';

interface ErrorPayload {
  error: string;
  code?: string;
  details?: Record<string, unknown> | null;
}

interface StageInputMetadata {
  domain: 'stage-input';
  direction: 'outside-in';
}

interface StagePlayerInsideOutMetadata {
  domain: 'player-playback';
  direction: 'inside-out';
}

interface StagePlayerOutsideInMetadata {
  domain: 'player-playback';
  direction: 'outside-in';
}
```

## 公共物件

### StageStatus

`GET /stage/status`、`POST /stage/lyrics`、`POST /stage/session`、`DELETE /stage/state` 都返回該物件。

```ts
interface StageStatus extends StageInputMetadata {
  enabled: boolean;
  modeEnabled: boolean;
  source: StageSource | null;
  port: number;
  token: string | null;
  activeEntryKind: StageActiveEntryKind | null;
  lyricsSession: StageLyricsSession | null;
  mediaSession: StageMediaSession | null;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `enabled` | `boolean` | Stage API 服務是否啟用。 |
| `modeEnabled` | `boolean` | Folia 舞臺模式是否啟用。 |
| `source` | `StageSource \| null` | 當前舞臺輸入來源；未啟用舞臺模式時為 `null`。 |
| `port` | `number` | 當前 Stage API 連接埠。 |
| `token` | `string \| null` | 當前 Bearer token。 |
| `activeEntryKind` | `'lyrics' \| 'media' \| null` | 當前外部注入的是歌詞、媒體會話，還是空狀態。 |
| `lyricsSession` | `StageLyricsSession \| null` | 當前歌詞會話。 |
| `mediaSession` | `StageMediaSession \| null` | 當前媒體會話。 |

### StageLyricsSession

```ts
interface StageLyricsSession {
  title?: string;
  artist?: string;
  album?: string;
  lyricSource?: StageLyricSource;
  durationMs?: number;
  coverUrl?: string;
  clock?: StageLyricsClock;
  updatedAt: number;
}

interface StageLyricsClock {
  positionMs: number;
  paused: boolean;
  sampledAtMs: number;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `title` | `string` 可選 | 歌名。 |
| `artist` | `string` 可選 | 藝術家。 |
| `album` | `string` 可選 | 專輯。 |
| `lyricSource` | `StageLyricSource` 可選 | parser-compatible 歌詞來源物件。沒有時只顯示曲目（歌名、歌手、封面、進度），不顯示歌詞。 |
| `durationMs` | `number` 可選 | 曲目長度。 |
| `coverUrl` | `string` 可選 | 封面地址：請求裡給的 http(s) 地址，或上傳的封面由本服務發出的地址。 |
| `clock` | `StageLyricsClock` 可選 | 外部播放器的時鐘：`positionMs` 是它報的位置，`sampledAtMs` 是服務端收到的時刻；沒暫停時 Folia 從這一刻往前推。 |
| `updatedAt` | `number` | 服務端寫入時間，也是這個會話的標識（`POST /stage/lyrics/clock` 的 `sessionUpdatedAt`）。 |

有 `clock` 的會話按外部播放器的時間走：從 0 起算到 `durationMs`（沒給長度時不設上限），播完停在末尾，不按 Folia 的迴圈模式重放；沒有 `clock` 的會話照舊從第一句歌詞放到最後一句。

### StageLyricSource

```ts
type StageLyricSource =
  | StageLocalLyricSource
  | StageEmbeddedLyricSource
  | StageNavidromeLyricSource
  | StageNeteaseLyricSource
  | StageQrcLyricSource;

interface StageLocalLyricSource {
  type: 'local';
  lrcContent: string;
  tLrcContent?: string;
  formatHint?: 'lrc' | 'enhanced-lrc' | 'vtt' | 'yrc' | 'qrc';
}

interface StageEmbeddedLyricSource {
  type: 'embedded';
  textContent?: string;
  translationContent?: string;
  usltTags?: StageEmbeddedUsltTag[];
}

interface StageEmbeddedUsltTag {
  language?: string;
  descriptor?: string;
  text: string;
}

interface StageNavidromeLyricSource {
  type: 'navidrome';
  structuredLyrics?: StageNavidromeStructuredLyricLine[];
  plainLyrics?: string;
}

interface StageNavidromeStructuredLyricLine {
  start?: number;
  value?: string;
}

interface StageNeteaseLyricSource {
  type: 'netease';
  lrc?: StageNeteaseLyricBranch & {
    yrc?: StageNeteaseLyricBranch;
    ytlrc?: StageNeteaseLyricBranch;
  };
  yrc?: StageNeteaseLyricBranch;
  ytlrc?: StageNeteaseLyricBranch;
  tlyric?: StageNeteaseLyricBranch;
  pureMusic?: boolean;
}

interface StageNeteaseLyricBranch {
  lyric?: string;
  pureMusic?: boolean;
}

interface StageQrcLyricSource {
  type: 'qrc';
  qrcContent: string;
  translationContent?: string;
}
```

| 變體 | 必填內容 | 說明 |
| --- | --- | --- |
| `local` | `lrcContent: string` | 本地 LRC / enhanced LRC / VTT / YRC / QRC 文本。 |
| `embedded` | `textContent`、`translationContent`、`usltTags` 至少一個有內容 | 音訊標籤中提取的歌詞形態。 |
| `navidrome` | `plainLyrics` 或 `structuredLyrics` 至少一個有內容 | Navidrome 歌詞形態。 |
| `netease` | 任一歌詞分支或 `pureMusic` | 網易雲歌詞響應形態。 |
| `qrc` | `qrcContent: string` | QRC 歌詞文本。 |

> 目前聯調頁的輸入校驗只開放 `embedded`、`local`、`navidrome`、`netease`，服務端 schema 還支援 `qrc`。

### StageMediaSession

```ts
interface StageMediaSession {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number | null;
  coverUrl?: string | null;
  coverArtUrl?: string | null;
  audioUrl?: string | null;
  audioSrc: string;
  audioMimeType?: string;
  coverMimeType?: string;
  lyricsText?: string | null;
  lyricsFormat?: 'lrc' | 'enhanced-lrc' | 'vtt' | 'yrc' | null;
  updatedAt: number;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `id` | `string` | 服務端生成的會話 ID。 |
| `title` | `string` | 歌名；未提供且無法從檔案讀取時為 `Stage Session`。 |
| `artist` | `string` | 藝術家；未提供且無法從檔案讀取時為 `Stage`。 |
| `album` | `string` 可選 | 專輯；預設空字串。 |
| `durationMs` | `number \| null` 可選 | 上傳音訊檔案時從 metadata 讀取的時長；URL 模式通常為 `null`。 |
| `coverUrl` / `coverArtUrl` | `string \| null` 可選 | 封面地址。上傳封面或讀取到內嵌封面時為本地 Stage media URL。 |
| `audioUrl` | `string \| null` 可選 | 請求中傳入的外部音訊 URL；上傳檔案時為 `null`。 |
| `audioSrc` | `string` | Folia 實際播放地址；URL 模式等于 `audioUrl`，檔案模式為本地 Stage media URL。 |
| `audioMimeType` | `string` 可選 | 上傳音訊檔案的 MIME 型別。 |
| `coverMimeType` | `string` 可選 | 上傳或內嵌封面的 MIME 型別。 |
| `lyricsText` | `string \| null` 可選 | 歌詞文本；可來自請求、歌詞檔案或音訊內嵌歌詞。 |
| `lyricsFormat` | `'lrc' \| 'enhanced-lrc' \| 'vtt' \| 'yrc' \| null` 可選 | 歌詞格式；未傳時會嘗試從文本檢測。 |
| `updatedAt` | `number` | 服務端寫入時間。 |

### 播放器公共物件

```ts
interface StagePlayerCurrent {
  id: string;
  source: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl: string | null;
}

interface StagePlayerControlCapabilities {
  play: boolean;
  pause: boolean;
  resume: boolean;
  seek: boolean;
  previous: boolean;
  next: boolean;
}

interface StagePlayerQueueCapabilities {
  append: boolean;
  insertNext: boolean;
  remove: boolean;
  move: boolean;
  select: boolean;
  clear: boolean;
}

interface StagePlayerQueueItem extends StagePlayerCurrent {
  queueItemId: string;
}

interface StagePlayerQueueSummary {
  currentIndex: number;
  length: number;
  revision?: string;
}

interface StagePlayerQueueWindow extends StagePlayerQueueSummary {
  items: StagePlayerQueueItem[];
  offset: number;
  limit: number;
  returned: number;
  hasMore: boolean;
  nextOffset: number | null;
}

type StagePlayerQueueDiffOp =
  | { op: 'insert'; index: number; item: StagePlayerQueueItem }
  | { op: 'remove'; index: number }
  | { op: 'move'; from: number; to: number }
  | { op: 'clear' }
  | { op: 'select'; index: number };

interface StagePlayerQueueDiff {
  baseRevision: string;
  revision: string;
  ops: StagePlayerQueueDiffOp[];
  requiresReload?: true;
}

interface StagePlayerSnapshot extends StagePlayerInsideOutMetadata {
  playbackContext: StagePlayerPlaybackContext;
  current: StagePlayerCurrent | null;
  playerState: PlayerState;
  positionMs: number;
  durationMs: number;
  sampledAtMs: number;
  updatedAt: number;
  controlCapabilities: StagePlayerControlCapabilities;
  queueCapabilities: StagePlayerQueueCapabilities;
  queue: StagePlayerQueueSummary;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `playbackContext` | `StagePlayerPlaybackContext` | 當前播放器上下文。`normal-playback` 支援正常佇列編輯；`stage-session` / `external-playback-source` 可能只讀或限制控制。 |
| `current` | `StagePlayerCurrent \| null` | 當前曲目。 |
| `playerState` | `'IDLE' \| 'PLAYING' \| 'PAUSED'` | 播放狀態。 |
| `positionMs` | `number` | 當前播放位置。播放中會根據 `sampledAtMs` 補償。 |
| `durationMs` | `number` | 當前曲目時長。 |
| `sampledAtMs` | `number` | 該時間取樣的本機時間。 |
| `updatedAt` | `number` | 播放快照更新時間。 |
| `controlCapabilities` | `StagePlayerControlCapabilities` | 當前上下文允許的播放控制。 |
| `queueCapabilities` | `StagePlayerQueueCapabilities` | 當前上下文允許的佇列操作。 |
| `queue` | `StagePlayerQueueSummary` | 佇列摘要；`GET /stage/player/status` 不返回完整 `items`。 |
| `StagePlayerQueueDiff.baseRevision` | `string` | 本次編輯前的佇列 revision。客戶端本地 revision 不一致時應重新拉取佇列。 |
| `StagePlayerQueueDiff.revision` | `string` | 本次編輯後的佇列 revision。 |
| `StagePlayerQueueDiff.ops` | `StagePlayerQueueDiffOp[]` | 可順序應用到 `baseRevision` 佇列上的緊湊操作。 |
| `StagePlayerQueueDiff.requiresReload` | `true` 可選 | 當前變化無法用緊湊 diff 安全表達；客戶端應忽略 `ops` 並呼叫 `GET /stage/player/queue` 重拉。 |

## `GET /stage/health`

用於最輕量的連通性探測。該介面不需要鑑權；即使 Stage 未啟用，也會返回當前配置狀態。

### 請求

無請求體、無查詢引數。

### 響應 `200`

```ts
interface StageHealthResponse {
  enabled: boolean;
  modeEnabled: boolean;
  source: StageSource | null;
  port: number;
  activeEntryKind: StageActiveEntryKind | null;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `enabled` | `boolean` | Stage API 服務是否啟用。 |
| `modeEnabled` | `boolean` | Folia 舞臺模式是否啟用。 |
| `source` | `StageSource \| null` | 當前舞臺輸入來源。 |
| `port` | `number` | 當前埠。 |
| `activeEntryKind` | `'lyrics' \| 'media' \| null` | 當前外部注入狀態。 |

## `GET /stage/status`

讀取當前外部 Stage 輸入狀態。

### 請求

無請求體、無查詢引數。

### 響應 `200`

返回 `StageStatus`。

## `POST /stage/lyrics`

寫入 parser-compatible 歌詞載荷，或者一個外部播放器正在放的曲目。該介面會把當前 Stage 輸入切換為 `activeEntryKind: "lyrics"`，並清空媒體會話。每次請求都是一個新會話（新的 `updatedAt`），舞臺會重新載入；只是進度變了請用 `POST /stage/lyrics/clock`。

### 請求

```ts
interface StageLyricsRequest {
  title?: string;
  artist?: string;
  album?: string;
  lyricSource?: StageLyricSource;
  durationMs?: number;
  coverUrl?: string;
  cover?: { mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; data: string };
  positionMs?: number;
  paused?: boolean;
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `title` | `string` | 沒有 `lyricSource` 時必填 | 歌名。空字串會被忽略。 |
| `artist` | `string` | 否 | 藝術家。空字串會被忽略。 |
| `album` | `string` | 否 | 專輯。空字串會被忽略。 |
| `lyricSource` | `StageLyricSource` | 否 | 歌詞來源物件，見公共 schema。外部播放器的歌詞還沒找到、找不到時不傳，只顯示曲目。 |
| `durationMs` | `number` | 否 | 曲目長度，正數。 |
| `coverUrl` | `string` | 否 | http(s) 封面地址。不能和 `cover` 同時給。 |
| `cover` | `object` | 否 | 封面圖片位元組：`data` 是標準 base64（不含換行），`mimeType` 是 png、jpeg、webp 或 gif 之一。外部播放器的封面常是 `file://`，頁面讀不到，讀出來傳這個；Folia 存下后在 `coverUrl` 裡給出本服務的地址（只在這個地址上，`/stage/media/current/cover` 不發它）。受 2 MiB 請求體限制。 |
| `positionMs` | `number` | 否 | 外部播放器現在的位置。給了就成為會話的 `clock`，按外部播放器的時間走。 |
| `paused` | `boolean` | 否 | 和 `positionMs` 一起給：外部播放器停著沒有，預設為在放。 |

### 響應 `200`

返回 `StageStatus`，其中：

- `activeEntryKind` 為 `'lyrics'`
- `lyricsSession` 為本次標準化後的歌詞會話
- `mediaSession` 為 `null`

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_LYRICS_JSON` | JSON 無法解析。 |
| `400` | `INVALID_STAGE_LYRICS` | 既沒有 `lyricSource` 也沒有 `title`，或 `lyricSource` 的 `type` 不合法、對應變體缺少必要內容。 |
| `400` | `INVALID_STAGE_COVER` | `coverUrl` 不是 http(s) 地址，`cover` 的型別或資料不對，或兩者同時給。 |
| `400` | `INVALID_STAGE_DURATION` | `durationMs` 不是正數。 |
| `400` | `INVALID_STAGE_LYRICS_CLOCK` | `positionMs` 是負數或不是數字，或 `paused` 不是布林值。 |
| `409` | `STAGE_INPUT_SUPERSEDED` | 上傳封面期間又來了新的推送或清空，這次推送作廢（按順序發請求就不會遇到）。 |
| `413` | `STAGE_BODY_TOO_LARGE` | JSON 請求體超過 2 MiB。 |

## `POST /stage/lyrics/clock`

移動當前歌詞會話的時鐘，不重新載入會話：外部播放器開始放、暫停、拖動進度時各發一次，平時隔幾秒發一次糾正漂移即可，不必每秒都發。只對推送時帶了 `positionMs` 的歌詞會話有效。在 Folia 裡按播放、暫停、拖動只動舞臺上的時鐘，不會傳給外部播放器，下一次時鐘推送會把它拉回來。

### 請求

```ts
interface StageLyricsClockRequest {
  positionMs: number;
  paused?: boolean;
  durationMs?: number;
  sessionUpdatedAt?: number;
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `positionMs` | `number` | 是 | 外部播放器現在的位置，非負。 |
| `paused` | `boolean` | 否 | 停著沒有；不傳時沿用上一次的。 |
| `durationMs` | `number` | 否 | 曲目長度變了（有的播放器開播後才報長度）時給。 |
| `sessionUpdatedAt` | `number` | 否 | 這個時鐘屬於哪個會話（`POST /stage/lyrics` 返回的 `lyricsSession.updatedAt`）。給了而會話已經換了，返回 `409`，不會把上一首的進度用到下一首上。 |

### 響應 `200`

```ts
interface StageLyricsClockResponse extends StageInputMetadata {
  sessionUpdatedAt: number;
  clock: StageLyricsClock;
  durationMs?: number;
}
```

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_LYRICS_CLOCK` | JSON 無法解析、`positionMs` 缺失或為負、`paused` 不是布林值。 |
| `400` | `INVALID_STAGE_DURATION` | `durationMs` 不是正數。 |
| `409` | `STAGE_LYRICS_SESSION_INACTIVE` | 當前沒有歌詞會話。 |
| `409` | `STAGE_LYRICS_SESSION_UNCLOCKED` | 當前歌詞會話推送時沒帶 `positionMs`，按 Folia 自己的時鐘走，不接受外部時鐘。 |
| `409` | `STAGE_LYRICS_SESSION_CHANGED` | `sessionUpdatedAt` 和當前會話不符；`details.sessionUpdatedAt` 是當前會話的。 |

## 連線檔案

Stage API 開著時，Folia 把連線資訊寫進一個只有當前使用者能讀的 JSON 檔案；本機的外部程式讀它就能連上，不用讓使用者去設定裡複製 token。

- Linux：`$XDG_RUNTIME_DIR/folia/stage.json`；沒有 `XDG_RUNTIME_DIR` 時同下。
- 其他系統：Folia 使用者資料目錄下的 `stage/connection.json`（Windows 一般是 `%APPDATA%/<應用名>/stage/connection.json`）。

```ts
interface StageConnectionFile {
  version: 1;
  pid: number;      // 寫它的 Folia 程序；程序不在了說明檔案是殘留的
  port: number;
  baseUrl: string;  // 'http://127.0.0.1:<port>'
  token: string;
}
```

關閉 Stage API、Folia 退出時刪除；重新生成 token 時改寫。檔案不存在就是 Stage API 沒開。

## 接入外部播放器

把另一個播放器正在放的歌顯示在 Folia 的舞台上（Folia 只顯示，播放仍由那個播放器負責），用 `stage-api` 來源：

1. 讀連線檔案，拿到 `baseUrl` 和 `token`。
2. 換歌時 `POST /stage/lyrics`：`title`、`artist`、`album`、`durationMs`、封面（`coverUrl` 或 `cover`）、`positionMs` 和 `paused`；歌詞已經有了就放進 `lyricSource`（逐字歌詞可以用 `{ type: 'local', lrcContent, formatHint: 'qrc' }`），還沒有就先不傳，拿到後再帶上 `lyricSource` 和當前位置重發一次。記下返回的 `lyricsSession.updatedAt`。
3. 播放、暫停、拖動時 `POST /stage/lyrics/clock`，帶上 `sessionUpdatedAt`；平時每隔幾秒發一次糾正漂移。
4. 播放器沒了（關掉、沒有在放的）時 `DELETE /stage/state`，舞臺回到等待狀態。

## `POST /stage/session`

寫入媒體會話。可以傳 JSON 描述，也可以用 multipart 上傳音訊、歌詞、封面檔案。該介面會把當前 Stage 輸入切換為 `activeEntryKind: "media"`，並清空歌詞會話。

### JSON 請求

```ts
interface StageSessionJsonRequest {
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  audioUrl: string;
  lyricsText?: string;
  lyricsFormat?: 'lrc' | 'enhanced-lrc' | 'vtt' | 'yrc';
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `title` | `string` | 否 | 歌名。 |
| `artist` | `string` | 否 | 藝術家。 |
| `album` | `string` | 否 | 專輯。 |
| `coverUrl` | `string` | 否 | 外部封面 URL。 |
| `audioUrl` | `string` | 是 | 外部音訊 URL。JSON 模式不能上傳 `audioFile`。 |
| `lyricsText` | `string` | 否 | 歌詞文本。 |
| `lyricsFormat` | `'lrc' \| 'enhanced-lrc' \| 'vtt' \| 'yrc'` | 否 | 歌詞格式。不傳時會嘗試自動檢測。 |

### Multipart 請求

```ts
interface StageSessionMultipartFields {
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  audioUrl?: string;
  lyricsText?: string;
  lyricsFormat?: 'lrc' | 'enhanced-lrc' | 'vtt' | 'yrc';
}

interface StageSessionMultipartFiles {
  audioFile?: File;
  lyricsFile?: File;
  coverFile?: File;
}
```

| 字段 / 文件 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `title` | form field `string` | 否 | 歌名。 |
| `artist` | form field `string` | 否 | 藝術家。 |
| `album` | form field `string` | 否 | 專輯。 |
| `coverUrl` | form field `string` | 否 | 外部封面 URL。 |
| `audioUrl` | form field `string` | 條件必填 | 與 `audioFile` 二選一，不能同時提供。 |
| `lyricsText` | form field `string` | 否 | 與 `lyricsFile` 不能同時提供。 |
| `lyricsFormat` | form field enum | 否 | `lrc`、`enhanced-lrc`、`vtt`、`yrc`。 |
| `audioFile` | file | 條件必填 | 與 `audioUrl` 二選一。上傳後服務端會嘗試讀取內嵌歌詞、封面和 metadata。 |
| `lyricsFile` | file | 否 | 獨立歌詞檔案，按 UTF-8 讀取。 |
| `coverFile` | file | 否 | 獨立封面檔案。 |

限制：

- JSON 請求體上限：2 MiB
- 單個 multipart field 上限：2 MiB
- 單個檔案上限：1 GiB
- 最多 3 個檔案、10 個 field、10 個 part

### 響應 `200`

返回 `StageStatus`，其中：

- `activeEntryKind` 為 `'media'`
- `mediaSession` 為本次標準化後的媒體會話
- `lyricsSession` 為 `null`

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_JSON` | JSON 無法解析。 |
| `400` | `INVALID_LYRICS_FORMAT` | `lyricsFormat` 不在允許列舉中。 |
| `400` | `INVALID_AUDIO_SOURCE` | 沒有提供音訊來源，或同時提供 `audioUrl` 與 `audioFile`。 |
| `400` | `INVALID_LYRICS_SOURCE` | 同時提供 `lyricsText` 與 `lyricsFile`。 |
| `413` | `STAGE_BODY_TOO_LARGE` | JSON 請求體超過 2 MiB。 |
| `413` | `STAGE_FILE_TOO_LARGE` | multipart 檔案超過 1 GiB。 |
| `422` | `AUDIO_METADATA_PARSE_FAILED` | 上傳音訊 metadata 解析失敗。 |
| `500` | `SESSION_COMMIT_FAILED` | multipart 檔案寫入或提交失敗。 |

## `POST /stage/player/search`

把搜尋請求轉交給 Folia 的搜尋通道，返回可供點播介面消費的候選結果。都經 omni 搜索，用的是 Folia 裡那個平臺的登入狀態：不傳 `provider` 時搜預設平臺網易雲（結果的形狀與加入 `provider` 之前一致，`songId` 是數字），傳了就在那個平臺搜尋。

### 請求

```ts
interface StagePlayerSearchRequest {
  query: string;
  limit?: number;
  provider?: string;
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `query` | `string` | 是 | 搜尋關鍵詞。空字串不合法。 |
| `limit` | `number` | 否 | 返回數量。服務端會歸一化到 `1..50`，預設 `10`。 |
| `provider` | `string` | 否 | omni 平台 id，如 `qq`、`kugou`、`netease`，模組的平臺是 `folium.<modid>.<name>`。字母開頭，只含字母、數字、`_`、`.`、`-`，最長 64 個字元。 |

### 響應 `200`

```ts
interface StageSearchResult {
  songId: number | string;
  title: string;
  artists: string[];
  album: string;
  durationMs: number | null;
  coverUrl: string | null;
  provider: string;
  songRef: string;
}

interface StagePlayerSearchResponse extends StagePlayerOutsideInMetadata {
  query: string;
  provider: string;
  songs: StageSearchResult[];
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `query` | `string` | 標準化後的搜尋關鍵詞。 |
| `provider` | `string` | 本次實際搜尋的平臺；不傳 `provider` 時是 `netease`。 |
| `songs` | `StageSearchResult[]` | 搜尋結果列表。 |
| `songs[].songId` | `number \| string` | 歌曲在它平台上的 ID，與用 `songRef` 點播時響應裡的 `songId` 相同：網易雲的歌是正整數（可以照舊直接傳給點播介面），其他平臺是字串。 |
| `songs[].provider` | `string` | 歌曲所在的平台。 |
| `songs[].songRef` | `string` | `<provider>:<songId>`，如 `qq:97773`。傳給 `/stage/player/play` 或佇列追加介面的 `songId`，任何平臺的歌都能這樣點。 |
| `songs[].title` | `string` | 歌名。 |
| `songs[].artists` | `string[]` | 藝術家列表。 |
| `songs[].album` | `string` | 專輯。 |
| `songs[].durationMs` | `number \| null` | 時長。 |
| `songs[].coverUrl` | `string \| null` | 封面 URL。 |

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_PLAYER_SEARCH_JSON` | JSON 無法解析。 |
| `400` | `INVALID_STAGE_PLAYER_SEARCH_QUERY` | `query` 為空。 |
| `400` | `INVALID_STAGE_PLAYER_SEARCH_PROVIDER` | `provider` 不是合法的平台 id。 |
| `503` | `STAGE_PLAYER_SEARCH_UNAVAILABLE` | Folia 主窗口不可用。 |
| `502` | `STAGE_SEARCH_REJECTED` | 平臺搜尋失敗，例如 Folia 裡沒有這個平臺（不傳 `provider` 而網易雲沒有啟用時也是這一條）。 |
| `504` | `STAGE_PLAYER_REQUEST_TIMEOUT` | 10 秒內沒有搜尋結果。 |

不傳 `provider` 時原來的 `NETEASE_API_UNAVAILABLE`（503）、`NETEASE_SEARCH_FAILED`（502）不再出現，換成上面三條（Folium 2.0：搜尋不再直連主程序裡網易雲的本機服務）。

## `POST /stage/player/play`

請求 Folia 主播放器播放或追加一首歌。

### 請求

```ts
interface StagePlayerPlayRequest {
  songId: number | string;
  appendToQueue?: boolean;
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `songId` | `number \| string` | 是 | 正整數（或純數字字串）是本機網易雲的歌曲 ID；`<provider>:<songId>`（搜尋結果的 `songRef`，如 `qq:97773`）是那個平臺的歌。`netease:<id>` 與 `<id>` 等价。 |
| `appendToQueue` | `boolean` | 否 | `true` 時追加到主播放器佇列，不打斷當前播放；預設 `false`。 |

### 響應 `200`

```ts
interface StagePlayerPlayResponse extends StagePlayerOutsideInMetadata {
  ok: true;
  songId: number | string;
  provider: string;
  songRef: string;
  appendToQueue: boolean;
  changed?: boolean;
  deduplicated?: boolean;
  affectedCount?: number;
  diff?: StagePlayerQueueDiff;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `ok` | `true` | 請求已被播放器接受。 |
| `songId` | `number \| string` | 本次請求的歌曲在它平臺上的 ID；本機網易雲的歌是數字。 |
| `provider` | `string` | 歌曲所在的平台。 |
| `songRef` | `string` | `<provider>:<songId>`。 |
| `appendToQueue` | `boolean` | 是否為佇列追加模式。 |
| `changed` | `boolean` 可選 | 佇列追加時，佇列是否發生變化。 |
| `deduplicated` | `boolean` 可選 | 佇列追加時，是否發生同源歌曲去重或移動。 |
| `affectedCount` | `number` 可選 | 佇列追加時，實際影響的歌曲數量。 |
| `diff` | `StagePlayerQueueDiff` 可選 | 佇列追加時的佇列差異。若 `requiresReload: true`，客戶端應重新呼叫 `GET /stage/player/queue` 校準本地佇列。 |

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_PLAYER_PLAY_JSON` | JSON 無法解析。 |
| `400` | `INVALID_STAGE_PLAYER_PLAY_SONG_ID` | `songId` 既不是正整數，也不是 `<provider>:<songId>`。 |
| `503` | `STAGE_PLAY_UNAVAILABLE` | Folia 主窗口不可用。 |
| `503` | `STAGE_PLAY_CANCELED` | 請求被取消，例如 Stage 狀態被清空。 |
| `504` | `STAGE_PLAY_TIMEOUT` | 播放器 15 秒內未完成響應。 |
| `502` | `STAGE_PLAY_REJECTED` | 渲染程序拒絕播放請求，例如找不到這首歌或 Folia 裡沒有這個平臺。 |

## `GET /stage/player/status`

讀取 Folia 播放器狀態。該介面返回佇列摘要，不返回完整佇列 `items`。

### 請求

無請求體、無查詢引數。

### 響應 `200`

返回 `StagePlayerSnapshot`。

## `GET /stage/player/time`

主動校準播放時間。相比完整播放器狀態，該介面只返回時間和狀態欄位。

### 請求

無請求體、無查詢引數。

### 響應 `200`

```ts
interface StagePlayerTimeResponse extends StagePlayerInsideOutMetadata {
  playbackContext: StagePlayerPlaybackContext;
  playerState: PlayerState;
  positionMs: number;
  durationMs: number;
  sampledAtMs: number;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `playbackContext` | `StagePlayerPlaybackContext` | 當前播放上下文。 |
| `playerState` | `PlayerState` | 當前播放狀態。 |
| `positionMs` | `number` | 當前播放位置。播放中會進行時間補償並限制在 `durationMs` 內。 |
| `durationMs` | `number` | 當前曲目時長。 |
| `sampledAtMs` | `number` | 取樣時間。 |

## `POST /stage/player/control`

傳送播放器控制指令。

### 請求

```ts
interface StagePlayerControlRequest {
  action: 'next' | 'prev' | 'pause' | 'resume' | 'seek';
  positionMs?: number;
}
```

| 字段 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `action` | enum | 是 | 控制動作。 |
| `positionMs` | `number` | `action: "seek"` 時必填 | 跳轉到指定毫秒位置，必須為非負整數；服務端會向下取整。 |

### 響應 `200`

```ts
interface StagePlayerControlResponse extends StagePlayerOutsideInMetadata {
  accepted: true;
  action: 'next' | 'prev' | 'pause' | 'resume' | 'seek';
  playbackContext: StagePlayerPlaybackContext;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `accepted` | `true` | 指令已被當前播放器上下文接受。 |
| `action` | enum | 本次動作。 |
| `playbackContext` | `StagePlayerPlaybackContext` | 接受指令時的播放上下文。 |

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_PLAYER_CONTROL_JSON` | JSON 無法解析。 |
| `400` | `INVALID_STAGE_PLAYER_CONTROL_ACTION` | `action` 不在允許列舉中。 |
| `400` | `INVALID_STAGE_PLAYER_SEEK_POSITION` | `seek` 未提供合法非負 `positionMs`。 |
| `409` | `STAGE_PLAYER_CONTROL_UNSUPPORTED` | 當前播放上下文不支援該動作。 |
| `503` | `STAGE_PLAYER_CONTROL_UNAVAILABLE` | Folia 主窗口不可用或 Stage 服務停止。 |
| `504` | `STAGE_PLAYER_REQUEST_TIMEOUT` | 播放器 10 秒內未完成響應。 |
| `502` | `STAGE_PLAYER_REQUEST_REJECTED` | 渲染程序拒絕控制請求。 |

## `GET /stage/player/queue`

分頁讀取主播放器佇列詳情。

### 請求查詢引數

```ts
interface StagePlayerQueueQuery {
  offset?: number;
  limit?: number;
  around?: 'current';
}
```

| 引數 | 型別 | 預設 | 說明 |
| --- | --- | --- | --- |
| `offset` | `number` | `0` | 起始下標。負數會按 `0` 處理，超過長度會返回空視窗。 |
| `limit` | `number` | `100` | 返回數量，範圍 `1..500`。 |
| `around` | `'current'` | 無 | 傳 `current` 時忽略直接視窗語義，圍繞當前佇列項計算 `offset`。 |

### 響應 `200`

```ts
interface StagePlayerQueueGetResponse extends StagePlayerInsideOutMetadata {
  playbackContext: StagePlayerPlaybackContext;
  queueCapabilities: StagePlayerQueueCapabilities;
  queue: StagePlayerQueueWindow;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `playbackContext` | `StagePlayerPlaybackContext` | 當前播放上下文。 |
| `queueCapabilities` | `StagePlayerQueueCapabilities` | 當前佇列操作能力。 |
| `queue.currentIndex` | `number` | 當前播放項下標；無當前項時為 `-1`。 |
| `queue.length` | `number` | 佇列總長度。 |
| `queue.revision` | `string` 可選 | 佇列內容摘要。 |
| `queue.items` | `StagePlayerQueueItem[]` | 當前頁佇列項。 |
| `queue.offset` | `number` | 實際返回視窗起點。 |
| `queue.limit` | `number` | 實際使用的 limit。 |
| `queue.returned` | `number` | 本頁返回數量。 |
| `queue.hasMore` | `boolean` | 後面是否還有更多佇列項。 |
| `queue.nextOffset` | `number \| null` | 下一頁 offset；沒有更多時為 `null`。 |

## `POST /stage/player/queue`

編輯主播放器佇列。Stage 外部推送 session 和外部播放源接入下的舞臺模式可能為只讀；具體以 `queueCapabilities` 為準。

### 請求

```ts
interface StagePlayerQueueRequest {
  action: 'append' | 'insert-next' | 'remove' | 'move' | 'select' | 'clear';
  songId?: number | string;
  songIds?: Array<number | string>;
  queueItemId?: string;
  fromQueueItemId?: string;
  fromIndex?: number;
  toIndex?: number;
  index?: number;
}
```

| 字段 | 型別 | 适用 action | 說明 |
| --- | --- | --- | --- |
| `action` | enum | 全部 | 佇列動作。 |
| `songId` | `number \| string` | `append`、`insert-next` | 追加或插到下一首的單首歌：正整數（本機網易雲）或 `<provider>:<songId>`，同 `/stage/player/play`。 |
| `songIds` | `Array<number \| string>` | `append`、`insert-next` | 批次追加或插到下一首的歌，每項同 `songId`，可以混著不同平臺。服務端會過濾讀不出來的項；有可用的項時忽略 `songId`。找不到的歌不加入，全部找不到時請求失敗。 |
| `queueItemId` | `string` | `remove`、`select` | 按佇列項 ID 刪除或選擇。 |
| `fromQueueItemId` | `string` | `move` | 按佇列項 ID 指定移動來源。 |
| `fromIndex` | `number` | `move` | 按下標指定移動來源。 |
| `toIndex` | `number` | `move` | 移動目標下標。 |
| `index` | `number` | `remove`、`select` | 按下標刪除或選擇。 |

動作要求：

- `append` / `insert-next`：至少提供 `songId` 或非空 `songIds`。
- `remove`：至少提供 `queueItemId` 或 `index`。
- `move`：至少提供 `fromQueueItemId` 或 `fromIndex`，並且必須提供 `toIndex`。
- `select`：至少提供 `queueItemId` 或 `index`。
- `clear`：不需要額外欄位。

### 響應 `200`

```ts
interface StagePlayerQueuePostResponse extends StagePlayerOutsideInMetadata {
  accepted: true;
  action: 'append' | 'insert-next' | 'remove' | 'move' | 'select' | 'clear';
  playbackContext: StagePlayerPlaybackContext;
  changed?: boolean;
  deduplicated?: boolean;
  affectedCount?: number;
  diff?: StagePlayerQueueDiff;
  queue: StagePlayerQueueSummary;
}
```

| 字段 | 型別 | 說明 |
| --- | --- | --- |
| `accepted` | `true` | 佇列指令已被當前播放器上下文接受。 |
| `action` | enum | 本次佇列動作。 |
| `playbackContext` | `StagePlayerPlaybackContext` | 接受指令時的播放上下文。 |
| `changed` | `boolean` 可選 | 佇列是否發生變化。 |
| `deduplicated` | `boolean` 可選 | 插入歌曲時是否發生同源歌曲去重或移動。 |
| `affectedCount` | `number` 可選 | 實際影響的佇列項數量。 |
| `diff` | `StagePlayerQueueDiff` 可選 | 操作前後佇列差異。若 `requiresReload: true`，客戶端應重新呼叫 `GET /stage/player/queue` 校準本地佇列。 |
| `queue` | `StagePlayerQueueSummary` | 操作後的佇列摘要，不包含完整 `items`。 |

### 主要錯誤

| HTTP | `code` | 條件 |
| --- | --- | --- |
| `400` | `INVALID_STAGE_PLAYER_QUEUE_JSON` | JSON 無法解析。 |
| `400` | `INVALID_STAGE_PLAYER_QUEUE_ACTION` | `action` 不在允許列舉中。 |
| `409` | `STAGE_PLAYER_QUEUE_UNSUPPORTED` | 當前播放上下文不支援該佇列動作。 |
| `503` | `STAGE_PLAYER_QUEUE_UNAVAILABLE` | Folia 主窗口不可用或 Stage 服務停止。 |
| `504` | `STAGE_PLAYER_REQUEST_TIMEOUT` | 播放器 10 秒內未完成響應。 |
| `502` | `STAGE_PLAYER_REQUEST_REJECTED` | 渲染程序拒絕佇列請求。 |

## `WS /stage/player/ws`

訂閱播放器狀態事件。

### 連線

```text
ws://127.0.0.1:32107/stage/player/ws?token=<token>
```

或通過 Header：

```http
Authorization: Bearer <token>
```

### 鑑權 / 連線錯誤

| HTTP | 條件 |
| --- | --- |
| `401 Unauthorized` | token 缺失或不匹配。 |
| `503 Service Unavailable` | Stage 未啟用。 |
| `404 Not Found` | WebSocket path 不是 `/stage/player/ws`。 |

### 事件

連線成功後會立刻收到一次 `STATUS`。之後只有在曲目、播放語義或佇列發生變化時推送增量事件。

```ts
type StagePlayerWebSocketMessage =
  | StagePlayerWebSocketStatusMessage
  | StagePlayerWebSocketTrackChangedMessage
  | StagePlayerWebSocketPlaybackUpdatedMessage
  | StagePlayerWebSocketQueueUpdatedMessage;

interface StagePlayerWebSocketStatusMessage extends StagePlayerSnapshot {
  event: 'STATUS';
}

interface StagePlayerWebSocketTrackChangedMessage
  extends StagePlayerInsideOutMetadata {
  event: 'TRACK_CHANGED';
  playbackContext: StagePlayerPlaybackContext;
  current: StagePlayerCurrent | null;
  playerState: PlayerState;
  sampledAtMs: number;
  updatedAt: number;
  controlCapabilities: StagePlayerControlCapabilities;
  queueCapabilities: StagePlayerQueueCapabilities;
  queue: StagePlayerQueueSummary;
}

interface StagePlayerWebSocketPlaybackUpdatedMessage
  extends StagePlayerInsideOutMetadata {
  event: 'PLAYBACK_UPDATED';
  playbackContext: StagePlayerPlaybackContext;
  playerState: PlayerState;
  positionMs: number;
  durationMs: number;
  sampledAtMs: number;
}

interface StagePlayerWebSocketQueueUpdatedMessage
  extends StagePlayerInsideOutMetadata {
  event: 'QUEUE_UPDATED';
  playbackContext: StagePlayerPlaybackContext;
  current: StagePlayerCurrent | null;
  queueCapabilities: StagePlayerQueueCapabilities;
  previousQueue?: StagePlayerQueueSummary;
  queue: StagePlayerQueueSummary;
}
```

| 事件 | 返回內容 |
| --- | --- |
| `STATUS` | 完整 `StagePlayerSnapshot`，但 `queue` 仍是摘要，不含完整 `items`。 |
| `TRACK_CHANGED` | 當前曲目、播放狀態、能力和佇列摘要；不包含 `positionMs` / `durationMs`。 |
| `PLAYBACK_UPDATED` | 播放時間和播放狀態；不包含當前曲目、能力、佇列。 |
| `QUEUE_UPDATED` | 當前曲目、佇列能力、變化前後佇列摘要；不包含完整 `items`。 |

需要完整佇列詳情時，呼叫 `GET /stage/player/queue`。

## `DELETE /stage/state`

清空當前 Stage 持有的外部輸入狀態。

### 請求

無請求體、無查詢引數。

### 響應 `200`

返回 `StageStatus`，其中：

- `activeEntryKind` 為 `null`
- `lyricsSession` 為 `null`
- `mediaSession` 為 `null`

## 相容舊介面

以下舊介面仍可用，但響應會額外標記 `deprecated: true` 和 `replacement`。

| 舊介面 | 替代接口 | 響應差異 |
| --- | --- | --- |
| `POST /stage/search` | `POST /stage/player/search` | `StagePlayerSearchResponse & { deprecated: true; replacement: '/stage/player/search' }` |
| `POST /stage/play` | `POST /stage/player/play` | `StagePlayerPlayResponse & { deprecated: true; replacement: '/stage/player/play' }` |
