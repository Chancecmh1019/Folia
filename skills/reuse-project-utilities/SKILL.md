---
name: reuse-project-utilities
description: Use before writing a new utility function, hand-rolling something a library might cover, or reviewing code that may duplicate existing helpers in this repository - text measurement and layout, lyrics timing and segmentation, visualizer runtime, font and color helpers, dialogs, outside links and clipboard, list virtualization, playback identity, service access.
---

# Reuse Project Utilities

寫新工具函式之前，先用 rg 在同一個領域裡找現成的；專案已裝的庫能做的事不手寫低配版。

- 現成的 helper 不夠用：擴充套件它的引數或返回值（保持現有呼叫相容、補單測），不另起一個名字相近的 `formatXxx` / `parseXxx` / `measureXxx` / `mixXxx`。
- 只有職責確實不同、擴充套件會讓原 helper 變亂時才新建。

## 先看哪里

每個檔案匯出什麼，讀檔案本身；這裡只說哪類事去哪找。

| 要做的事 | 去處 |
| --- | --- |
| 文字測量、換行、排版 | `@chenglou/pretext`（見下面“文字測量”） |
| visualizer 的當前行、上一行、下一行、預熱視窗 | `src/components/visualizer/runtime.ts`（`useVisualizerRuntime` 等）。不重寫掃描邏輯 |
| 一行歌詞視覺上何時結束、短行的快速 reveal | `src/utils/lyrics/renderHints.ts`。不直接假設 `line.endTime` 就是渲染結束時間 |
| CJK 語義分組、sticky 標點、英文 contraction | `src/utils/lyrics/cjkSemanticLayout.ts` 的 layout units |
| 按詞分詞 | `src/utils/lyrics/wordSegmentation.ts`（見下面“按詞分詞”） |
| 逐字、逐 grapheme 的時間 | `src/utils/lyrics/graphemeTiming.ts`。不用字串搜尋猜重複詞、空格、標點的時間範圍 |
| 字型棧、字重 | `src/utils/fontStacks.ts`；自定義字型 `src/services/customLyricsFont.ts`。CSS `fontFamily`、canvas `font`、pretext `fontSpec` 都從這裡取；字重規則見 `frontend-runtime-guardrails` |
| 顏色混合、加 alpha | `src/utils/colorMix.ts` 的 `colorWithAlpha`、`mixColors`。不重寫 hex / rgb 解析 |
| 主題、封面取色、快取 | `src/hooks/themeControllerState.ts`、`src/utils/colorExtractor.ts`、`src/services/themeCache.ts`、`src/services/coverCache.ts` |
| 彈窗 | `src/components/shared/Sheet.tsx`（見下面“彈窗”） |
| 長列表 | `react-window` 的 `List`、`useListRef`。佇列、字型列表、大量歌曲不用普通 `.map()` 渲染 |
| 動畫 | `framer-motion`；高頻路徑見 `frontend-runtime-guardrails` |
| 到應用外面開啟一個地址 | `openOutsideLink`（`src/utils/system/outsideLink.ts`）。不自己寫 `window.electron?.openExternalUrl` 或 `window.open` |
| 把文字放上剪貼簿 | `copyText`（`src/utils/system/clipboard.ts`）。不直接寫 `navigator.clipboard`；成功和失敗的提示呼叫方自己管 |
| 把丟擲的錯拆成欄位或一句話 | `errorFields` / `errorMessage`（`src/utils/errorText.ts`）。打日志能直接交 Error 本身就直接交 |
| 這是不是 Mac / Windows | `src/utils/platform.ts` |
| 播放佇列、播放結構適配 | `src/services/playbackAdapters.ts`、`src/utils/appPlaybackHelpers.ts` |
| 兩首歌是不是同一首、去重 | `src/utils/appPlaybackGuards.ts`（帶 `sourceRef` / `providerId`，不只比 `song.id`） |
| 線上歌曲的一切 | `src/services/onlineMusic/omni.ts`，見 `online-song-omni-routing` |
| Navidrome / 本機音樂 | `src/services/navidromeService.ts`、`src/services/localMusicService.ts`；本地庫索引 `src/utils/localLibraryIndex.ts` |
| IndexedDB、佇列預取 | `src/services/db.ts`、`src/services/prefetchService.ts` |
| 同步服務 | `src/services/sync/*`（動作經 `syncCoordinator.ts`）。不直接對同步服務發 fetch，不直接讀寫主題同步 registry |
| Stage / OBS / PlayerCap 的資料轉換 | `src/utils/appStageHelpers.ts`、`src/utils/stagePlayerSnapshot.ts`、`src/utils/obs*.ts`、`src/utils/playerCap*.ts` |
| app 級的 props、導航和動作組裝 | `src/components/app/*/build*.ts`、`create*.ts`。不在 `App.tsx` 再抄一套映射 |
| 設定、命令面板 | 見 `settings-feature-integration` |

新資料流放哪，見 `file-modularization`。

## 文字測量

```ts
import { prepareWithSegments, layoutWithLines } from '@chenglou/pretext';

const prepared = prepareWithSegments(text, fontSpec);
const layout = layoutWithLines(prepared, maxWidth, lineHeightPx);
```

`text.length * fontSize` 只能當 fallback，不當主測量邏輯。

### 測量必須和真實渲染結構一致

`prepareWithSegments(fullText, fontSpec)` 把整行當成一個可以任意斷開的字串，只有 DOM 裡這行也是普通 inline 文本流時才成立。

渲染時把每個詞包成 `display: inline-block`（逐字掃光、逐詞上色、chip 都會這樣）時，它是原子行內盒，內部不斷行，瀏覽器只能在 token 之間斷。中日文詞間沒有空格，pretext 會在任意字之間斷，行數會少算一兩行，預留高度不夠，多出來的行壓到下一個區塊。這時用 rich-inline，把原子 token 標成 `break: 'never'`：

```ts
import { measureRichInlineStats, prepareRichInline, type RichInlineItem } from '@chenglou/pretext/rich-inline';

const items: RichInlineItem[] = tokens.map(token => ({
    text: token.text,
    font: fontSpec,
    break: token.timed ? 'never' : 'normal',   // 'never' == inline-block 原子盒
}));
const { lineCount } = measureRichInlineStats(prepareRichInline(items), maxWidthPx);
```

參考實現：`measureLyricLineStats`（`src/components/visualizer/monet/monetLyricsModel.ts`）。

其它要對齊的地方：

- **`whiteSpace`**：`prepare()` / `prepareWithSegments()` 預設按 `white-space: normal`。DOM 上寫了 `whitespace-pre-wrap` 就傳 `{ whiteSpace: 'pre-wrap' }`，否則連續空格被摺疊，行數少算。
- **`letterSpacing` / `wordBreak`**：CSS 上有 `letter-spacing`、`word-break: keep-all` 時同樣作為 options 傳進去。
- **零寬字元擋不住斷行**：U+2060、U+FEFF 寬度為 0，斷點照舊。要原子性就用 rich-inline 的 `break: 'never'`。
- **超寬 token 仍不准**：token 自然寬度超過列寬時，瀏覽器對 `inline-block` 是溢位而不是內部換行，rich-inline 沒有建模。這種情形不靠測量值，改用內容自撐高度。
- **`system-ui` 不可靠**：pretext 不保證對 `system-ui` 的精度，字型棧裡優先落到具名字型。
- **單測要 mock 子路徑**：`vi.mock('@chenglou/pretext')` 不覆蓋 `@chenglou/pretext/rich-inline`，兩個都要 mock，否則 node 環境拋 `Text measurement requires OffscreenCanvas or a DOM canvas context.`。

## 按詞分詞

歌詞按詞分詞只有一個入口 `src/utils/lyrics/wordSegmentation.ts`：`segmentLyricWords(line)`（有使用者儲存的精細分詞就用它，否則 `Intl.Segmenter`）、沒有 `Line` 時的 `segmentTextWords(text)`。

不在別處寫 `new Intl.Segmenter(..., { granularity: 'word' })`：使用者儲存的精細分詞（命令 `lyric-segmentation`）只有經過這個入口才生效。`granularity: 'grapheme'` 不在此列，走 `graphemeTiming.ts`。

新的按詞排版的 visualizer 在 `entry.tsx` 上標 `usesWordSegmentation: true`，面板快捷按鈕和命令的可用性讀這個欄位。

## 顏色

元件顏色從當前 `Theme` / `DualTheme` 派生（`theme.backgroundColor`、`primaryColor`、`accentColor`、`secondaryColor`），不把只适合一种明暗背景的固定 hex / rgba 寫死成主色；alpha、shadow、gradient 也從主題色用 `colorWithAlpha` / `mixColors` 生成。明暗兩套都要有可讀的對比。

## 彈窗

彈窗的外框只有 `src/components/shared/Sheet.tsx`。Esc 只關最上面一層、焦點進出、明暗主題和動效都在外框裡，新彈窗不自己寫遮罩和鍵盤監聽。

- 一句話加兩個按鈕的確認：`ConfirmDialog`；會刪除或覆蓋東西的傳 `confirmVariant="danger"`。
- 非同步流程中間要問一句：`useConfirmDialog`（`await ask(...)` 得到 true / false）。
- 帶標題、說明和自己內容的彈窗：`ThemedDialog`，底部按鈕用 `SheetButton`。
- 不用瀏覽器自帶的 `confirm()` / `alert()` / `prompt()`；只是告知結果用 `setStatusMessage`。

## 驗證

- 純工具、歌詞、顏色、字型：補或跑相關 Vitest 單測。
- service 改動：照現有 service 單測或相鄰的 mock 寫法，不打真實的外部服務。
