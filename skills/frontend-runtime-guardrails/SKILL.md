---
name: frontend-runtime-guardrails
description: Use when adding, refactoring, or reviewing frontend runtime behavior in this repository, especially visualizers, lyrics animation, Framer Motion usage, useMotionValueEvent, requestAnimationFrame, ResizeObserver, high CPU reports, jank, per-character or per-frame animation, React state update frequency, and performance-sensitive UI paths.
---

# Frontend Runtime Guardrails

用於歌詞 visualizer、全屏播放、預覽面板和動畫密集的元件：分清「離散 UI 狀態」和「逐幀運動資料」，前者進 React state，後者不進。

## React State

高頻路徑指這些回撥：

- `useMotionValueEvent(currentTime, 'change', ...)`
- `requestAnimationFrame`
- `ResizeObserver`
- audio analyser / 播放輪詢
- pointer move / scroll / resize

規則：

- 連續變化的值不進 React state、store 或 reducer：當前精確時間（`currentTime.get()`、`audio.currentTime`、RAF 時間戳、MotionValue 的每次變化）、每幀的 `scale` / `opacity` / `transform` / 座標、逐字元強度陣列。它們由 `MotionValue` / `useTransform`、CSS 或 Framer Motion 動畫、canvas draw loop，或 `useRef` 加直接寫 DOM 來驅動。
- 只有離散變化可以進 state：當前行、播放狀態、可見段落、`waiting | active | passed` 這類階段。
- 在高頻回撥裡更新 state，至少滿足一條：先比較新舊值、值沒變就不更新；限流到明確的低頻節奏；只在可見、active、mounted 且確實變化時更新。更新的是少量穩定標量，不是按字、按詞、按畫素展開的陣列或物件。
- 不讓每個字元、每個詞各自訂閱同一個 MotionValue；不可見或 inactive 的元素不繼續更新。
- 高頻回撥裡無條件寫 state、註冊了不清理，ESLint 會報（D440、D441）；上面其餘幾條要自己判斷。

## Visualizer Patterns

寫新模式前先看一個做法相近的現有模式：

- `classic` / `partita`：每個詞只持有 `waiting | active | passed`，狀態變化時才 `setState`。
- `cappella`：字元數量和時間戳進 state，setter 做相等保護。
- `cadenza` / `fume`：重動畫用 refs、快取、canvas、DOM overlay 和 RAF draw loop。
- `claddagh`：`buildLineGraphemeTimeline` 保留逐字時間，`pretext` 測字元間距，在 `useLayoutEffect` 裡直接寫有限幾條 ring line 的 DOM 樣式；中心線的音訊響應由獨立 RAF 驅動。只渲染中心行附近的有限幾行，字元測量走有界快取。
- `diorama`：React Three Fiber 場景負責粒子、相機和光柵化文字，每幀的場景資料不提升到 React state。
- `pendolo`：`PendoloClockworkCanvas`、timeline 和 bounded text layout 負責連續動畫；React 只保留 tuning 與離散的歌詞切換。
- `sonnet`：`VisualizerSonnet` 是 React 外殼，`createSonnetPixiRuntime` 是 Pixi director；解除安裝時銷燬 Pixi runtime、紋理池和 RAF。
- `VisPlayground`：預覽時間推進 MotionValue，派生到 React state 的只有當前行這類低頻狀態。

共享執行時邊界是 `VisualizerRenderer.tsx` -> `runtime.ts` / `registry.tsx` / `VisualizerShell.tsx`，App、ThemePark、VisPlayground 和 OBS source 共用它。新模式沿 `entry.tsx` 接入 registry，不在各宿主複製渲染分支。加一個模式的完整步驟見 `src/components/visualizer/README.md` 的“加一個歌詞動畫樣式”。

### 字重

歌詞和字幕的字重一律用 `src/utils/fontStacks.ts` 的 `resolveThemeFontWeight(theme, modeFallback)`。模式的設計字重只作 fallback，不用 `font-bold`、`font-medium`、固定的內聯 `fontWeight` 或字型規格里的硬編碼數字蓋掉使用者設定。DOM、Canvas、pretext 和光柵化用同一個結果；測量規格、memo 依賴和佈局快取鍵也要包含它。

## 歌詞輸入契約

renderer 拿到的是整理好的 `LyricData` / `Line` / `Word`，不處理 `.lrc`、`.vtt`、`yrc`、`qrc`，也不做格式識別、翻譯對齊、純音樂判斷（解析在 `src/utils/lyrics/parserCore.ts`）。顯示文本、佈局單元和 `Line.words` 的時序是三層資料，不在 visualizer 裡臨時猜它們的對應關係。

- `currentLineIndex` 可能是 `-1`，`lines[currentLineIndex]` 可能不存在。
- `translation` 已按行對齊，可能為空；底部字幕和下一句提示交給共享 overlay。
- `fullText` 用於整句佈局，不保證等於 `words.map(word => word.text).join('')`：空格、標點和顯示文本可能對不齊。
- `words` 的粒度隨來源變：標點常是獨立的 `Word`，拉丁文本可能整詞一個 `Word`。字母級動畫在 renderer 內按 `word.text` 再拆。
- 英文 contraction 和 sticky 標點用 `buildPostLyricLayoutUnits` / `buildDisplayWordsFromLayoutUnits`，不手寫拼接規則。

`renderHints`：

- `line.endTime` 是安全邊界：到這裡之前歌詞主體必須已經展示完，要退場的模式也應能在這裡完成或被截斷。
- `renderHints.renderEndTime` 只是尾跡、殘影、退場特效可能多出來的時間，不保證可用：多數情況下一句開始時就直接切走。核心 reveal 和排版進入不能依賴它。
- 要清理尾跡或判斷「最晚還能留多久」時才用 `getLineRenderEndTime(line)`。

把 segment 或 layout unit 映射回 words 時，用分割函式返回的 `startOffset` / `endOffset`，或按前序 segment 累加游標，對到原始 `Line.words` 的字元範圍；不用字串搜尋推斷（重複文本會對錯）。任何歌詞分割都要保證：

- `segments.map(s => s.text).join('') === fullText`，空格、標點、CJK grapheme 不丟；
- 重複片段不復用錯誤的時間；
- 詞級 timing 仍來自 parser。

重複詞、CJK、標點、多空格和長句要有單測。

## 佈局與測量

- `ResizeObserver` 裡只在尺寸真的變了時 `setState`。
- 長文本測量和 `Intl.Segmenter` 的結果不在 render 裡反覆重算。
- 佈局快取的 key 要包含影響佈局的主題、字型（含最終字重）、尺寸、tuning 和歌詞內容；快取要有失效條件。
- RAF、timeout、observer 在 effect cleanup 裡釋放；舊的 DOM / canvas 節點要清理。

## 程式碼放哪

- 一個模式的全部程式碼（entry、tuning、設定面板、渲染器、layout、只給它用的純函式）放 `src/components/visualizer/<mode>/`；背景放 `backgrounds/<name>/`。當前有哪些模式看 `src/types/visualizerModes.ts` 的 `BUILTIN_VISUALIZER_MODES` 和 `BUILTIN_VISUALIZER_BACKGROUND_MODES`。
- 分詞、layout、時序對映的純函式：只給一個模式用的放那個模式的目錄，兩個以上模式用到才放 `src/utils/lyrics/*`。
- visualizer 的共享邏輯放 `src/components/visualizer/` 的 runtime、registry、shell 或相鄰檔案。
- 模式的主檔案不繼續變大，按 `file-modularization` 在模式目錄裡拆。

## 驗證

- 純歌詞分割、時序對映、layout util：跑相關 Vitest 單測。斷言不能比需求寬：放寬斷言換來的通過不算驗證。
- visualizer 互動、樣式、截圖迴歸：按 `testing-strategy` 判斷要不要跑 Playwright UI。
- CPU、jank、逐幀動畫：說明每秒大約幾次 React 更新、更新走哪條路徑，並用瀏覽器 Performance 或 Electron 實測確認；單測證明不了這一類。
