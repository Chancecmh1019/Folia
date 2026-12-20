# bravais 效能探針（`?probe=bravaisPerf`）

真實的 `BravaisStage`（與宿主 `GridViewOverlayHost` 給的 props 同形）+ 合成的集合 / 首頁層描述（走 surface 用的
同一套投影），底下可選掛一個真實 visualizer（預設繪光 full，`showText: false`，與真實首頁一致）。按任務矩陣一輪一輪地跑：
每輪重新掛 stage（量首屏）→ 預熱 → 運動 → 停穩，記幀間隔、長動畫幀、塊底板的重畫與新掛、磁貼渲染與 stage 的 React 提交。
（B12b 起透光底板按塊畫：每個已掛載的 12×8 塊一張內聯 SVG，在世界層裡、磁貼之下，隨相機平移；不再有全屏遮罩底板。）

它測的是真實 stage；`folia-veil-probe` 里的 `bravaisVeil` 臺架測的是簡化牆（只用來比較底板的幾種寫法）。

## 開啟

| 場景 | 做法 |
| --- | --- |
| 開發機 / 測試機的瀏覽器 | `npm run dev`，開啟 `http://localhost:3000/dev-probe.html?probe=bravaisPerf`（或 `npm run dev:probe` 後在索引頁點它）。空閒時是一份可拖動、可點的預覽，面板上可切條目數 / 檔位 / 窗數 / 層 |
| 一條命令跑整套矩陣 | dev server 開著時 `npm run manual:bravais-perf -- --query "&repeats=3"`：指令碼自己開一個有介面的 Chromium（視窗最大化、系統 DPR），跑完把 JSON 寫到臨時目錄並列印結果表；每輪「停穩」時按程序採一次工作集（gpu-process / renderer），用來比較實色檔解除安裝 visualizer 前後的記憶體。引數見 `test/manual/bravais-perf-probe.mjs` 檔案頭 |
| Electron（開發建置） | `npm run dev:electron`（Electron + vite 3000，自動開 DevTools），在 DevTools Console 執行 `location.href = 'http://localhost:3000/dev-probe.html?probe=bravaisPerf&autorun=1&repeats=3'`。跑完 `copy(window.__bravaisPerfProbe.table())` 拿 Markdown 表，或點面板上的「匯出 JSON」。回應用：`location.href = 'http://localhost:3000/'` |
| Electron 正式包 | **探針打不開**：正式包從 `dist/index.html`（file://）載入，`dev-probe.html` 不在 `vite.config.ts` 的 `build.rollupOptions.input` 里，而且 `countRender` 在生產建置裡是空函式（磁貼渲染計數全是 0）。正式包里量的是**真實首頁**：見下面「正式包裡量真實首頁」 |

Electron 開發建置與正式包用的是同一個 Chromium、同一組 GPU 開關（`electron/main.cjs` 頂部的 `appendSwitch`），合成與 GPU 的成本一致；
差別是 React 開發版的 JS 開銷更高、探針頁面開著 StrictMode。所以探針裡看**相對差異**（檔位之間、有無 visualizer），絕對幀時間以正式包為準。

**開發版 React 的額外開銷隨條目數漲**：React 19 開發版在每次提交後給變了的 props 做差異記錄（`logComponentRender`，
給 Performance 面板的元件軌道用），層描述裡 5000 項的 `items` 也會被遍歷——本機 5000 首換頁籤的 50–120ms 長幀主要是它，
500 首沒有。正式建置沒有這段。所以 500 與 5000 的差異在探針裡會被放大，以正式包的真實首頁為準。

**只開一個探針頁面**：兩個頁面同時跑繪光會爭同一塊 GPU，讀數作廢（訂正文件裡遇到過）。頁面要保持前臺、視窗不要最小化或被完全遮住
（後臺標籤頁的 rAF 會被節流；探針檢測到切後臺會停下，已完成的結果保留）。

## URL 引數

| 引數 | 預設 | 說明 |
| --- | --- | --- |
| `items` | `500,5000` | 條目數（集合層曲目數；`tab` 場景是每個頁籤的卡片數） |
| `looks` | `solid,solid-keep,partial,clear` | 透光檔。`solid` 照真實應用：stage 報遮擋後解除安裝 visualizer；`solid-keep` 是對照組：實色但 visualizer 仍挂着 |
| `windows` | `1,3,6` | 部分透明的每塊窗數（只對 `partial` 生效） |
| `scenarios` | `idle,pan,flip,expand,tab` | 另有 `drift`（小範圍拖動，迴歸用）。見下表 |
| `blur` | `0` | 縫的亞克力 blur：`0,1` 兩組都跑（只對透明檔生效；與 `bravais.css` 的 `has-seam-blur` 同一條規則） |
| `repeats` | `1` | 重複次數；重複之間輪換檔位順序 |
| `seconds` / `warmup` / `settle` | `6` / `2500` / `1200` | 運動秒數、預熱與停穩毫秒 |
| `vis` | `lumiere` | `none` 不挂 visualizer；也可以是別的模式（`pendolo`、`sonnet`…） |
| `quality` | `full` | 繪光畫質 `full` / `balanced` / `low` |
| `text` | `0` | `1` 讓 visualizer 渲染歌詞（播放頁條件，比首頁重） |
| `fps` | `off` | 全局 visualizer 幀率限制 `60` / `90` / `120`（`utils/frameRateLimiter`，與設定裡的幀率限制同一個開關；它會限住整頁的 rAF，探針的取樣用原生 rAF） |
| `autorun` | — | `1`：封面生成完就跑整套矩陣 |

場景：

| 場景 | 層 | 動作 |
| --- | --- | --- |
| `idle` | 集合 | 不動 |
| `pan` | 集合 | 經真實滾輪處理的大範圍往返平移（x 一個來回 ±2.2 屏、y 兩個來回 ±1.6 屏），跨越大量塊邊界：重新裁剪、加掛磁貼與新塊的底板（已掛的塊底板不重畫） |
| `drift` | 集合 | 同一條軌跡縮到 ±110 / ±70px，停在已裁剪的範圍裡：只該寫兩個世界層的 transform（底板隨之平移） |
| `flip` | 集合 | 每 1.5s 進 / 出一次有限態過濾（每 7 首留 1 首，`planCount` 仍是全量），從縫的兩側邊緣整面翻 |
| `expand` | 集合 | 每 0.9s 點另一個塊裡的一張曲目磁貼：新塊讓位重排（只有這一塊的底板逐幀重畫）、舊塊瞬時歸位（重畫一次） |
| `tab` | 首頁 | 每 1.3s 換一次頁籤（歌單 ↔ 專輯）：整牆出場 → 入場 |

## 讀數

結果表每行是同一組（條目數 × 場景 × 檔位）各次重複的中位數；JSON 裡有每一輪的完整讀數。

| 字段 | 含義 |
| --- | --- |
| fps / p95 / p99 / >33ms | 運動階段的 rAF 間隔。基準是 `1000 / 刷新率`（120Hz = 8.3ms）。rAF 間隔反映主執行緒與合成器交付幀的節奏，**不是 GPU 耗時** |
| LoAF | 長動畫幀（>50ms 的一幀）數量 |
| 底板重畫 | 已掛塊底板的 `<path d>` 被改寫的次數（MutationObserver；含聚焦卡讓位期間的逐幀重畫）。JSON 裡另有重畫過的塊數 `plateRedrawBlocks` 與其中不是展開 / 收起聚焦卡那幾塊的 `strayPlateRedraws`（應為 0） |
| 新挂底板 | 運動階段新掛進 DOM 的塊底板（重新裁剪帶進來的塊） |
| 磁貼渲染 | `BravaisTile` 函式體執行次數（StrictMode 下掛載 / 更新各算兩次） |
| stage 提交 | stage 子樹的 React 提交次數（`React.Profiler`） |
| 動畫磁貼峰值 | 一次觸發裡在動的磁貼數（翻牌上限 400；JSON 里 `maxOffscreen` 是其中落在翻牌範圍之外的） |
| 首塊 ms / 首屏長任務 ms | 挂 stage 到第一張有內容的磁貼出現；預熱階段最長的長任務 / 長動畫幀 |
| JS 堆 MB | `performance.memory.usedJSHeapSize`（Chromium 才有；GPU 紋理不在裡面） |
| visualizer | 運動結束時牆下有沒有 visualizer 的 canvas（`掛著的輪數/總輪數`；實色檔應為 0） |

`manual:bravais-perf` 另列印一張程序記憶體表（每輪停穩時取樣的 gpu-process / renderer 工作集中位數）。

## 換機實測（B12，合併前，使用者執行）

目標機器：**低性能 + 高刷新率**（集顯 / 老獨顯 + 120Hz 以上），最好就是當年 Grid3D 全屏 blur 出過 GPU 過載的那類。

### 0. 準備

- 拉取分支、`npm ci`；記下 CPU / GPU 型號、螢幕解析度、縮放、重新整理率（Windows：設定 → 顯示 → 高階顯示）。
- 關掉其它佔 GPU 的程式（瀏覽器影片、遊戲、錄屏）；接電源、電源模式「最佳效能」。
- 只開一個探針頁面 / 一個 Folia 窗口。

### 1. 探針矩陣（瀏覽器，約 30 分鐘）

```
npm run dev
npm run manual:bravais-perf -- --query "&repeats=3"
```

再跑三組補充（各約 5–10 分鐘）：

```
# 縫要不要 blur：兩個透明檔 × blur 開 / 關
npm run manual:bravais-perf -- --query "&looks=partial,clear&windows=3&blur=0,1&scenarios=idle,pan,flip&repeats=3"
# 幀率限制：60fps 上限下的同一組
npm run manual:bravais-perf -- --query "&looks=solid,partial,clear&windows=3&scenarios=idle,pan,flip&fps=60&repeats=3"
# 實色檔解除安裝 visualizer 前後：記憶體 / 幀時間（看列印的程序記憶體表）
npm run manual:bravais-perf -- --query "&items=500&looks=solid,solid-keep&scenarios=idle,pan&repeats=5"
```

跑的同時開著工作管理員（見第 3 步）。把輸出的 JSON 路徑與終端裡的兩張表一起發回來。

### 2. Electron 真實首頁（正式包）

1. 托盤 → 退出 Folia（單例項鎖：已有例項時帶引數啟動會直接交給舊例項）。
2. 帶遠端除錯埠啟動正式包：快捷方式「屬性 → 目標」末尾加 ` --remote-debugging-port=9222`，或命令行
   `"<安裝目錄>\Folia.exe" --remote-debugging-port=9222`。
3. Chrome 開啟 `chrome://inspect` → Configure 加 `localhost:9222` → 在 Folia 主視窗下點 inspect，得到 DevTools。
4. 設定 → 介面設定 → 資料庫介面選 bravais；放一首歌（visualizer 選繪光、畫質與平時一致），回首頁。
5. 每種條件下，在 Console 貼上下面的幀計，回車後 10 秒內一直做同一個動作（大範圍拖動牆面 / 反覆開關過濾 / 換頁籤），
   記下 `console.table` 的結果與同一時段工作管理員裡的 GPU 占用：
   - 透光三檔（命令面板「透光」或執行鍵 `p`），部分透明下每塊 1 / 3 / 6 窗；
   - 動作：靜止、拖動、翻牌（集合頁過濾進出）、換頁籤（F6）；
   - 對照：同一臺機器上 grid 首頁（設定裡換回 grid；首頁全屏 4px blur）與 Lattice（實色、visualizer 解除安裝）。

```js
// 幀計：10 秒 rAF 間隔 + 長動畫幀。幀率限制開著時也量原生 rAF。
(async (seconds = 10) => {
  const gaps = []; const loafs = [];
  const observer = new PerformanceObserver(list => list.getEntries().forEach(entry => loafs.push(entry.duration)));
  try { observer.observe({ type: 'long-animation-frame' }); } catch {}
  const raf = (window.__foliaNativeRequestAnimationFrame ?? window.requestAnimationFrame).bind(window);
  let last = performance.now(); const end = last + seconds * 1000;
  await new Promise(done => raf(function tick(now) { gaps.push(now - last); last = now; if (now < end) raf(tick); else done(); }));
  observer.disconnect();
  const sorted = [...gaps].sort((a, b) => a - b); const q = p => sorted[Math.floor((sorted.length - 1) * p)];
  console.table({ fps: gaps.length * 1000 / gaps.reduce((a, b) => a + b, 0), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: sorted.at(-1), over33: gaps.filter(g => g > 33.4).length, loaf: loafs.length });
})(10);
```

### 3. 要看的 GPU 指標

- **工作管理員 → 性能 → GPU**：「3D」引擎利用率（靜止時與拖動時各看一眼），專用 / 共享 GPU 記憶體。
- **工作管理員 → 詳細資訊**：右鍵表頭加「GPU」「GPU 引擎」「專用 GPU 記憶體」列，看 Folia（或探針的 Chromium）里
  `--type=gpu-process` 那個程序的佔用。
- **DevTools → Performance** 錄 10 秒拖動：Frames 軌道里的 dropped / partially presented frames、GPU 軌道的忙碌佔比。
- **DevTools → Rendering → Frame Rendering Stats**：螢幕上的幀率、GPU 光柵化與 GPU 記憶體。
- macOS：活動監視器 → 窗口 → GPU 歷史記錄。

rAF 間隔看不到 GPU 過載的全部：GPU 滿載時幀會被合成器丟掉或延遲呈現，工作管理員的 3D 利用率與 Performance 面板的
dropped frames 才是判斷「GPU 過載」的依據。

### 4. 要決定的四件事（決定交使用者）

| 決定 | 看什麼 | 參考判據（建議，不是承諾） |
| --- | --- | --- |
| 縫要不要 blur | `blur=0,1` 兩組在 partial / clear 下的 GPU 3D 佔用與 p95 | 開 blur 后 3D 佔用明顯上升（例如 +10 個百分點以上）或 p95 超過一幀半，就不 blur（用較濃的主題色紙條，即現狀） |
| 透光是否接靜態模式 / 幀率限制 | partial / clear 在 `fps=off` 與 `fps=60` 下的 GPU 占用、>33ms 幀；靜態模式使用者的預期 | `fps=off` 時 3D 佔用接近飽和而 `fps=60` 時回落：透光照常、交給幀率限制；靜態模式開著時退到實色（或窗裡只顯示靜態光暈）只是一行判斷，成本低 |
| ~~部分透明是否保留預設~~（已定：2026-10-08 使用者改為預設實色，不再待實測） | partial·3 與 solid、與 grid 首頁（全屏 blur）的幀時間和 GPU 占用之差 | — |
| 是否需要連續掉幀自動降級 | 最慢一檔（clear 或 partial·6）在 pan / flip 下的 >33ms 幀佔比與 fps | 低端機上 >33ms 幀超過運動幀的約 5%，或 fps 低于刷新率的 80%：考慮「連續 N 秒掉幀 → 退到實色並提示」；否則不做 |

## 迴歸護欄

`test/component/bravaisPerf.spec.ts` 掛同一個探針（`vis: 'none'`）釘結構不變數：首屏磁貼數與條目數無關、整面翻牌不超過
400 張且屏外只換不翻、小範圍拖動塊底板不重畫 / 磁貼不重渲染 / stage 不提交、大範圍拖動只渲染新進來的磁貼並且只新掛塊底板、
聚焦放大隻重畫放大 / 收起的那幾塊、換頁籤不重畫塊底板。時間類只比 500 與 5000 首的差並兜寬天花板。它們是迴歸護欄，不是效能標準。
