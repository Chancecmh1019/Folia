# Automix — 智慧過渡

播放器「混音過渡」功能的全部實現。業務程式碼集中在本目錄，目錄外接線集中列在[目錄外接線點](#目錄外接線點)。
單元測試位於 `test/unit/automix/`，與本目錄檔案一一對應。

> **改動須知**：本目錄的引數和決策規則（門檻、權重、時長、曲線形狀、放置規則）只由 @AZURE-HUAI 修改，
> 其他人請不要改動。這些都是在 @AZURE-HUAI 的測試工作臺上逐條試聽、對比後定下的，程式碼和本文件只記了結論，
> 沒有完整的推導過程與資料：只看程式碼裡的引數，無法進行有效的升級與最佳化，改了聽感還可能變差。
>
> 會改變證據層輸出的改動也算在內（換模型、換推理執行時、改前處理），因為決策層讀的就是這些輸出。
> 只改 import 路徑、日誌文字、型別標註這類不改變結果的改動不受此限。

---

## 1. 概覽

Automix 回答一個問題：**上一首快放完了，下一首該怎麼接進來。**

它不是交叉淡化器——交叉淡化只是四種接法裡的兜底。完整流程包含離線音訊分析、神經網路推理
（拍點檢測 + 音軌分離）、樂理決策，以及 Web Audio 上的取樣級排程。

系統分四層，自下而上：

| 層 | 職責 | 輸入 | 輸出 |
| --- | --- | --- | --- |
| **證據** | 測量音訊的客觀事實 | PCM 取樣 | `TrackProfile`、`BeatGrid`、`TrackStems` |
| **決策** | 用樂理規則把事實變成方案 | 兩首歌的證據 | `TransitionPlan`（純資料） |
| **執行** | 把方案變成音訊節點上的事件 | `TransitionPlan` | 增益曲線、濾波器、緩衝源 |
| **繫結** | React / DOM 外殼 | — | 兩個 `<audio>` 元素 |

除 `useAutomixDecks.ts` 外，本目錄所有檔案均不依賴 React 或 DOM，故單元測試無需音訊裝置。

---

## 2. 檔案職責

### 證據層

| 文件 | 職責 |
| --- | --- |
| `trackProfile.ts` | 離線分析主體：BPM（全曲 + 尾段）、小節線位置、響度（LUFS）、首尾調性、三頻段佔比、段落邊界、前奏終點、結尾形態（收束 / 斷開） |
| `signalAnalysis.ts` | 上下層共用的數學：K 計權、自相關測速、`estimateDownbeat`、重拍相位、交叉曲線、分頻段曲線、平衡修正、`fft` |
| `profileService.ts` | `trackProfile` 的 I/O 側：位元組來源、何時允許下載、結果儲存、執行時快取 |
| `../analysis/beatThis.ts` | Beat This! 模型的**前處理契約**：梅爾頻譜、分塊、峰值挑選、結果折算成 `{offset, period}` 網格。**不含模型權重與推理** |
| `stems.ts` | htdemucs 分離的**窗口管理**：只分離首/尾各 30 秒，快取四個視窗，回答"本建置能否分離" |
| `stemGesture.ts` | 分離手法的**純算術**：人聲如何退場、鼓 / 貝斯 / 其餘各在何時交接。無音訊節點 |
| `expansionGesture.ts` | 表現模式的**純算術 + 取樣渲染**：build-up 打多重、落在哪几拍、把抽拉 / 升調 / 甩盤寫成樣本。無音訊節點（見 §6.7） |
| `deckAnalyser.ts` | 正在播放那一路的即時狀態：K 計權電平、下一拍時刻 |
| `deckClock.ts` | 該路**當前播放位置**：把 `currentTime` 的階梯讀數擬合成直線，精度進入毫秒級 |

### 決策層

| 文件 | 職責 |
| --- | --- |
| `musicalTime.ts` | 音樂單位：拍 / 小節 / 樂句取整、兩曲速度關係（含二倍速等價）、入場點對齊 |
| `transitionChooser.ts` | 選擇四種接法之一，並計算音色差、是否拋回聲 |
| `transitionPlanner.ts` | Automix 規劃器：過渡時長、出場曲落點、進場曲起點 |
| `crossfadePlanner.ts` | Crossfade 規劃器：固定形狀，只看使用者設定的秒數 |
| `transitionStrategy.ts` | 按模式選擇上述兩個規劃器之一 |

### 執行層

| 文件 | 職責 |
| --- | --- |
| `automixSession.ts` | 狀態機 `idle → armed → fading`，以及每一步的撤銷條件 |
| `crossfadeGraph.ts` | Web Audio 側：雙 deck 節點鏈、增益曲線、三頻段接縫、回聲拋擲、軟限幅、stem 匯流排 |
| `tempoBend.ts` | 變速對齊：`playbackRate` + `preservesPitch` |

### 繫結層

| 文件 | 職責 |
| --- | --- |
| `useAutomixDecks.ts` | React 外殼：兩個 `<audio>` 元素、當前活動 deck、各自渲染的 src |

---

## 3. 一次換歌的完整流程

```
        [ 預取階段，播放前數分鐘 ]
prefetchService
  └─ ensureTrackProfile(song)          profileService.ts
       ├─ fetch(Range) → decodeAudioData
       ├─ analyseBeatGrid(mono)        ../analysis/beatThis.ts → beatThisGpu.ts → 渲染程序 Worker（WebGPU）
       │                                             沒有 GPU 匯出或裝置時 → utilityProcess → ONNX
       └─ analyseTrack(pcm)            trackProfile.ts
            └─ TrackProfile { bpm, downbeatOffset, lufs, key, sections, leadOut, ... }

        [ 準備階段，當前曲目開始播放時 ]
useAutomixDecks
  └─ ensureStems({ song, role })       stems.ts      → 預設 GPU：analysis 排程層 → stemRange.ts（與智慧動感共用分段）
       │                                             沒有 GPU、GPU 失敗或趕不上截止時間 → utilityProcess → MNN htdemucs（排程層定執行緒檔）
       └─ TrackStems { drums, bass, other, vocals }  首尾各 30 秒

        [ 排程階段，距歌尾 AUTOMIX_ARM_LEAD_SEC 秒 ]
automixSession.checkTransitionPoint()
  └─ planForMode(settings, ...)        transitionStrategy.ts
       ├─ planCrossfade()              crossfadePlanner.ts   ← Crossfade 模式
       └─ planTransition()             transitionPlanner.ts  ← Automix 模式
            ├─ chooseTransitionStyle()  transitionChooser.ts  → beatCut / bassSwap / tailRide / plainBlend
            ├─ tempoMatch()             musicalTime.ts        → locked / near / stretchable / drifting / far
            └─ quantiseToMusic()        musicalTime.ts        → 長度取整到樂句 / 小節 / 拍
       → TransitionPlan
  ├─ phase = 'armed'
  ├─ onAutoplayHoldChange(true)        進場 deck 載入並緩衝，但不出聲
  └─ advanceTrack()                    佇列提前推進

        [ 執行階段，到點 ]
automixSession
  ├─ phase = 'fading'
  ├─ applyTempoBend(element, stretch)  tempoBend.ts
  ├─ getStems(key, role) ≠ null ?
  │    ├─ 是 → planVocalExit() + planStemHandover()   stemGesture.ts
  │    │        connectStemBus() → connectStemDeck() ×2 → scheduleStemWindow()
  │    └─ 否 → scheduleCrossfade() + scheduleBandBlend()   crossfadeGraph.ts
  ├─ scheduleEchoThrow()               若 plan.echoThrow
  └─ settle()                          所有結局的必經之路：解除 hold、停止 stem 鏈、釋放參數
```

---

## 4. 核心資料結構

### `TransitionPlan`（`transitionPlanner.ts:41`）

規劃層與執行層之間唯一的契約。兩個規劃器都返回它，執行層不關心是誰寫的。

| 字段 | 含義 |
| --- | --- |
| `kind` | `'hardCut' \| 'fade'` |
| `style` | 四种接法之一 |
| `relation` | 調性關係：`compatible / adjacent / neutral / clashing / unknown` |
| `tempo` | 速度關係：`locked / near / stretchable / drifting / far / unknown` |
| `stretch` | 出場曲的 `playbackRate`。1 表示不變速 |
| `tiltDb` | 進場曲的中 / 高頻修正，使其以出場曲的音色到達 |
| `echoThrow` | 出場曲是否拋入延遲而非直接停止 |
| `outStart` | 出場曲第幾秒開始過渡 |
| `inStart` | 進場曲從第幾秒起播 |
| `overlap` | 本次過渡佔用出場曲尾部多少秒 |
| `minOverlap` | 該接法可工作的最短時長，進場 deck 起播時複查 |
| `reason` | 長度是怎麼定的。會打進控制台，非裝飾性 |
| `expansion` | 表現模式的強度（0.25 / 0.5 / 0.75 / 1），模式關閉時為 `null`。**只有強度，沒有位置**——落點要等 `planStemHandover` 算出 swap |

### `TransitionStyle`（`transitionChooser.ts:20`）

| 接法 | 觸發條件 | 動作 |
| --- | --- | --- |
| `beatCut` | 進場曲一開始就是滿電平，或兩曲速度超出 `DRIFT_LIMIT` | 出場曲被切斷，切口 40 ms（`BEAT_CUT_SEC`） |
| `bassSwap` | 兩曲可重疊時的預設選擇 | 重疊，但低頻同一時刻只屬於一方 |
| `tailRide` | 出場曲有衰減尾巴、進場曲有前奏 | 長重疊，進場曲從尾巴底下浮上來 |
| `plainBlend` | 什麼都不知道時的兜底 | 等功率交叉淡化 |

### `TransitionCapabilities`（`stems.ts`）

```ts
{ beatGrid: boolean, stems: boolean, full: boolean, desktop: boolean }
```

`full` = 兩者皆備 = 桌面建置且權重就緒，UI 據此顯示"完全體 / 兼容模式"。
`desktop` 單獨回答"是否桌面建置"，與"權重是否就緒"分開——"瀏覽器做不到"和"權重還沒下"曾是
同一句話，現在是兩件事，桌面使用者不該被告知問題出在瀏覽器。

---

## 5. 兩種模式是兩個規劃器

`Folia Crossfade` 與 `Folia Automix` 各是一個純函式，返回同一個 `TransitionPlan`，
`transitionStrategy.ts` 只負責挑一個，執行層一行不變。**新增第三种模式 = 新增一個檔案，下游不動。**

兩者的區別不是引數，而是**允許看什麼**：

- **Crossfade** 只看兩個時長和使用者設定的秒數（外加兩端數字靜音——那與 duration 一樣是事實而非判斷）。
  該檔案中不出現速度、調性、段落、人聲視窗，一旦出現它就不再是那個可預測的一半。
- **Automix** 看全部離線測量。

**表現模式不是第三個規劃器，是 automix 的修飾符。**
它產出的仍是 automix 的形狀，只是在其中一個交接點前面加一段手勢；`planForMode` 僅在 automix
分支讀它，因為 crossfade 模式根本沒有可供衝刺的交接點。`TransitionSettings.performance`
因此是布林而非第三個 `TransitionMode` 值。

**降級判據對著"規劃器實際消費什麼"寫，不對著"有沒有檔案"寫。**
`hasEvidence` 同時看三個來源：任一側的檔案、任何來源的速度、出場曲的歌詞時間軸。
一首沒有離線檔案的歌照樣有速度（正在播放那一路自測的），而那個速度正是"接八小節"與"接五秒"的差別。

---

## 6. 關鍵技術實現

### 6.1 離線分析流水線

`profileService` 用 `fetch(Range)` 取首尾各一段，`decodeAudioData` 解碼，交給 `trackProfile.analyseTrack`。

**掃描按毫秒讓出主執行緒，不按幀數。** 預算 8 ms（60 Hz 一幀的一半）。
"幀"不是工作量單位——一幀是一次 2048 點 FFT × 聲道數，再加四輪上千 bin 的迴圈，
五百幀可能是幾十毫秒也可能是幾百毫秒。按幀數讓出會造成介面可見卡頓。

**三處測量精度修正**（症狀均不像測量出錯，而像"給出一個很有把握的錯答案"）：

| 問題 | 原症狀 | 修法 |
| --- | --- | --- |
| 拍長只精確到一個 hop | 下游要乘幾十倍，誤差同步放大 | 諧波和 + 拋物線細化，落到 hop 以下 |
| 段落邊界報格子左邊緣 | 誤差恆在 `[-0.50, 0]`，**永不偏晚** | 三點拋物線取頂點，降到 ±0.2 秒 |
| 前 4 秒是盲區 | 第一個邊界消失、第二個冒充第一個（3.0 秒前奏報 17.00 秒） | 核在兩端**對稱**收縮併除以 taper mass，盲區 5 秒 → 3 秒 |

> 改動測量必須配合**合成訊號**驗證：把變化點放在已知時刻掃一遍，觀察誤差的**符號**分布。
> 上述三條有兩條是靠符號發現的。只聽某一首真歌聽不出系統性偏移。

### 6.2 Beat This! 拍點模型

> 模型檔案的來歷、體積與改動見 [MODELS.md](./MODELS.md)。本節講本側用法。

**前處理常數是契約，不是可調引數。** 22050 Hz、n_fft 1024、hop 441、Slaney mel 30–11000 Hz、
`log1p(1000x)`、分塊 1500 幀、邊界 6 幀——**一個都不能動**。它們是權重訓練時用的值，改任何一個
模型不會報錯，只會給出一個很有把握的錯答案。

**驗收方式已存在，勿重新發明**：`beats.json` 是官方 Python `Audio2Beats(final0, dbn=False)`
在 30 首真實曲庫歌曲上的輸出，`tracks/*.raw` 是同一份輸入取樣。TS 移植在同樣輸入上：
**拍點與小節線 F-measure 均為 1.0000，平均偏差 0.00 ms，拍數完全一致**，速度 58× 即時。
任何"網格似乎不對"的懷疑，先跑這個再改程式碼。

**它替換而非修正。** 有模型時 `bpm / outroBpm / beatOffset / downbeatOffset / headDownbeatOffset /
beatsPerBar` 六個欄位全部來自它；`estimateTempo / estimateDownbeat` 原樣保留作**回退**
（瀏覽器建置、權重缺失、推理失敗時它們是唯一答案）。**兩套估計不得混用**——相位只在它被測出的
那個網格上有意義。

**權重不進 git，也不再隨安裝包分發。** 83 MB 的不變檔案不該讓每次 clone 揹著它的歷史；
它們約佔安裝包一半體積，而多數聽眾從不開啟本功能，故本建置已把模型從 `extraResources` 中移除、
改為按需取得（`build:electron` 不再鏈 `models:fetch`，官方 CI 釋出流程一向如此）。
許可證是 MIT，允許分發；無法訪問 GitHub 的使用者在這裡是常態。
`build/fetchModels.mjs` 下載並**校驗 sha256**——被截斷或被映象替換的 ONNX 不會報錯，
它會載入成功然後自信地答錯。

### 6.3 htdemucs 音軌分離

> 模型與原版的差異、段長砍半手術、執行時省記憶體開關見 [MODELS.md](./MODELS.md)。

分離出 `drums / bass / other / vocals` 四軌，視窗為首 30 秒或尾 30 秒（`STEM_WINDOW_SEC`），
取樣率 44100，同時快取至多四個視窗。

**播四條 buffer 並淡出元素，絕不依賴相消。**
理論上只需多一條人聲軌即可（`g_vocal = α - β`），少三條流、少一半的圖。實測否決：

| 文件格式 | 相位取反後對消深度 |
| --- | --- |
| WAV | **−222 dB**（表底，即逐樣本相等），9 秒零漂移 |
| 有損（Opus） | **+3.8 dB**——不但沒抵消，反而更響 |

原因不在編解碼器（元素實際輸出與 `decodeAudioData` 互相關滯後為 **0**），而在 `el.currentTime`：
壓縮流上它被量化到編解碼器自身的幀，buffer 因此差出一幀。

切換使用 **8 ms** 交叉淡化：對齊時透明，未對齊時也只是幾毫秒梳狀濾波；而硬切在前一種情況下完美、
在後一種情況下是一聲"咔"。

**`other` 由相減得到**（`mix − vocals − drums − bass`），不取模型第四行輸出。
htdemucs 自身四行只能重建到 −31 dB；相減讓四條**精确**加回原曲，而這正是"視窗開頭四條都在 1.0 時，
stem 之和與元素逐樣本相同"這個換手前提所要求的。

**雙方求和經過一個軟限幅器**（`softLimit` / `connectStemBus`）。兩路 deck 的和是這裡唯一可能
越過滿刻度的東西（單條母帶不會）。限幅曲線在 0.95 以下是直線（故絕大多數取樣原樣通過），
之上單調、奇對稱、無拐角。它替換了早期"預測峰值並把整段過渡壓低"的做法——那種做法為了 1445 個
取樣對整個視窗衰減約 4 dB，中段 4 dB 是聽得見的 ducking。

### 6.4 推理程序隔離

> 現在的執行時是 MNN（`electron/analysis/mnn.cjs`，koffi 呼叫編進 app 的 `libfolia_mnn`），
> `run` 在 koffi 的執行緒上跑、真正非同步；下面是上一版 onnxruntime-node 時的實測，也是模型至今仍留在
> `utilityProcess` 里的原因。

**`onnxruntime-node` 的 `run()` 看似非同步，實則不是。**
其 JS 包裝是 `new Promise(r => setImmediate(() => r(session.run(...))))`，內層 `session.run`
是同步 N-API 呼叫——`setImmediate` 只決定阻塞從哪個 tick 開始。實測：用 10 ms 定時器圍繞一段
htdemucs，**應觸發 150 次處只觸發 1 次**；模型載入期間 361 次觸發 0 次。

放在主程序中這不是"慢"，是"死"：主程序擁有視窗訊息迴圈和每一個 `ipcMain` 處理器。
一首歌需要 1 次 Beat This!（~5.7 s）+ 2 個 30 秒分離視窗（~16 s 與 ~10 s），
即**每首歌約 30–45 秒視窗完全無響應**。

模型因此執行在 `utilityProcess` 中。同機實測：

| 指標 | 主程序內 | utilityProcess |
| --- | --- | --- |
| 主程序最長停頓 | ~1450 ms | **25 ms** |
| 主程序 RSS | 530 MB+ | **131 MB** |

automix 關著時，子程序閒置兩分鐘後整體退出（比釋放 session 乾淨：整個程序的記憶體都歸還）。
automix 開著時不按閒置退出，htdemucs 常駐；關掉 automix（或切到 crossfade）時主程序發 `release`，
worker 在自己程序裡釋放模型。

更正（PR #750 複審，2026-10-19）：htdemucs 在哪臺機器上都不再常駐，沒有 GPU 的也一樣。worker 每次分完
1 分鐘沒有新請求就在自己程序裡釋放它（`worker.cjs` 的 `STEMS_IDLE_MS`），automix 開著時子程序也閒置兩分鐘後退出；
關掉 automix 時主程序照舊發 `release`，立刻釋放。重新載入約 0.5 秒（實測 2 執行緒 516 ms、3 執行緒 500 ms），
釋放讓 worker 的 rss 從 487 MB 降到 137 MB。

**`intraOpNumThreads` 必須顯式設定，預設值是錯的。**
onnxruntime 預設每邏輯核一執行緒，24 核機器實測每段 3547 ms——比 12 執行緒的 1438 ms **慢 2.5 倍**。
取核數的四分之一：真正要守的是**留給渲染幀和音訊執行緒的機器比例**，該比例不應隨機器大小變化。
分離有數分鐘提前量、無截止時間——它不需要快，它需要看不見。

| intraOp | 每段 | 機器 CPU | 30 秒窗口 |
| --- | --- | --- | --- |
| 預設（24） | 3547 ms | 51% | 21.3 s |
| 12 | 1438 ms | 66% | 8.6 s |
| 6 | 1602 ms | 42% | 9.6 s |
| 4 | 1873 ms | 32% | 11.2 s |
| 2 | 2908 ms | 19% | 17.4 s |

### 6.5 增益曲線的形狀

**淡入淡出與混音的區別是形狀，不是長度。**
過渡長度從 2 秒調到 8.5 秒、從 4 拍調到 16 拍，聽感始終是"一次淡入淡出"——因為它確實是。
`buildCrossfadeCurves` 原本對四種接法輸出同一條橫跨全程的等功率餘弦，三頻段只是在其**之上**加修飾；
而在一條淡出曲線上加濾波，得到的仍是一條淡出曲線。

淡出的聽感簽名不是"長"，是**出場曲自始至終連續下滑**；混音的簽名是**出場曲一直在，然後走掉**。
因此 `together` 引數在曲線中段加入一段**平台**：兩曲各停在 cos(π/4) 不動，佔整段一半，
低頻在此段換手——兩曲等強、只有一個低端，這才是那個 DJ 動作，也是它不糊的原因。

**平台不消耗任何 headroom**：它正落在 cos = sin 那一點，中段合成功率與其它任何時刻相同。
實測兩條曲線的 sum power 逐點相同。`plainBlend` 的 `together` 為 0——純淡入淡出本就該是純淡入淡出。

### 6.6 時鐘與變速

**`deckClock.ts`：`currentTime` 是階梯，但階梯底下是一條嚴格的直線**（斜率即 `playbackRate`）。
擬合一秒的讀數即可把相位壓到毫秒以下。有了它，對齊不再需要 `AudioBufferSourceNode`、
不需要整曲解碼進記憶體、不需要重寫進度條 / 拖動 / MediaSession。
殘留的半個量化步（約 10 ms）是常數偏置，兩路 deck 同樣偏，做差即消。

**變速只彎出場曲，永不彎進場曲。**
DJ 的做法相反（不能動全場正在跳的那張），但這裡出場曲只剩幾秒、沒有未來可錯，
而進場曲即將被聽三分鐘——彎了它就得在它獨自響著時把速度扳回來，
那是整段過渡中唯一沒有東西可以遮掩的時刻。

**音高由 `<audio>` 元素自己保住，不要再保一遍。**
`preservesPitch` 規範預設即為 `true`，元素**自帶**時間伸縮器，且執行在瀏覽器音訊渲染層，
位于 Web Audio 取音**之前**。曾有一個 150 行 WSOLA worklet 基于"`playbackRate` 是重取樣器"的前提——
該前提對重取樣器成立、對媒體元素不成立，結果是校正做了兩遍，0.75 倍速的出場曲被整體升高四度。
`tempoBend.ts` 現僅剩兩個屬性賦值，且 `preservesPitch` **每次顯式寫入**，不吃預設值。

**"能彎到一起"與"能疊在一起"是兩個閾值。**

| 常量 | 值 | 含義 |
| --- | --- | --- |
| `STRETCH_LIMIT` | 0.12 | 變速上限（伸縮器塗抹感的邊界，且需遠離諧波比值） |
| `DRIFT_LIMIT` | 0.25 | 重疊上限（最短 blend 為 4 拍，漂滿一整拍即從"沒對齊"變成"打架"） |

中間地帶稱為 `drifting`：不變速，但照常重疊，只是較短。日誌**總是**列印實際百分比
（`tempos 15% apart, left to drift`），因為"太遠了"這句判詞在 11% 和 60% 時長得一模一樣。

---

### 6.7 表現模式：build-up（`expansionGesture.ts`）

Automix 其余部分都在追求"聽眾沒發現正在混"。**這一條是反過來的**，所以它是一個獨立開關：
聽眾主動要求聽見這次過渡。

**它落在既有的交接點前面，不新增落點。**
`planStemHandover` 已算出鼓換手的時刻 `swap`——那是整個手勢裡最硬的一條邊（6 ms 直切兩套鼓）。
build-up 占据 `swap` 之前的若干小節，**結束於 `swap`**。所謂的 drop 不是本模組排的新事件，
而是那條邊終於被"衝"到了。

| 強度 | 長度 | 抽拉層數 | 頂端速率 | 甩盤 | 參與 stem |
| --- | --- | --- | --- | --- | --- |
| 25% | 2 拍 | 1 | 1.02× | — | drums |
| 50% | 1 小節 | 2 | 1.06× | — | drums |
| 75% | 2 小節 | 3 | 1.12× | 0.5 拍 | drums + other |
| 100% | 3 小節 | 3 | 1.20× | 1 拍 | drums + other |

**層數比速率重要得多。** 層 0 迴圈半拍、層 1 四分之一拍、層 2 八分之一拍；
"越切越碎"才是聽感上的加速，速率上升只是給它一點推力。所以 25% 是**一層**，不是同一個效果的
縮短版；而 100% 比 75% **更長**而非更深——再深就從節奏變成 30 ms 的嗡鳴了。

**最淺的分割是半拍，永遠不是一整拍。** 這條是一次聽感報告買來的。
初版從整拍起手，實測落在"0.89–1.18 拍 × 2–3 次"——那不是 roll，是跳針：兩三次重複太少，
讀不出"這是個效果"，于是耳朵把"剛才那一拍又來了"判定成**倒帶**。報告原話是「倒放感、倒帶感、
重播感，**然后**才是往前衝」——"然后"精确定位了它：那是 build 的**開頭**，不是結尾的甩盤。
真正的 DJ roll 不重複整拍，同一個原因。

**各層時長是折半的（4/7、2/7、1/7），不是均分。** 同樣出自那次報告（「太快」）。
均分意味著三層四秒裡有三分之一泡在最快的分割上，於是沒有一個"慢的部分"供快的部分去對比。
現在層 0 占一半以上，最急的那段只有半秒——總長不變，變的是時間花在哪。

**bass 與 vocals 在任何強度下都不參與。** 抽拉貝斯是糊，抽拉人聲是故障音。
`other`（pad / 吉他床）到 75% 才加入——它沒有可供網格對齊的瞬態，低強度下切它像是壞了而不是在推進。
這也正是本模式與"對整首成品做一遍"的全部差別。

#### 為什麼是渲染成 buffer，而不是操作正在跑的節點

直覺做法是"重觸發鼓 stem + 斜坡拉 `playbackRate`"。**兩半在這裡都不可用：**

1. `AudioBufferSourceNode` 是一次性的，`start()` 不能呼叫兩次。N 次重複就要 N 個節點，
   而 `connectStemDeck` 特意把四個 stem 用**同一個絕對時刻**起播——那正是它們彼此樣本級對齊的原因。
2. 給正在跑的 source 加速率斜坡，buffer 時間就與牆上時間脫鉤，而 `scheduleStemWindow` 裡每一條
   增益曲線都假設二者 1:1。結果不是"手勢之外多了個 build"，而是**十一輪盲測調出來的交接手勢散架**。

寫成樣本後三個問題同時消失：重複是索引上的一個迴圈，甩盤是負步進，升調是自實現的重取樣——
因此**不依賴 `preservesPitch`**（元素路徑在這一點上與本實現相反，見 §6.6），兩種建置聽起來一樣。
真正播放的只是一個速率 1.0 的普通 source。

**每個 repeat 的 wrap 處也要淡化，不能只淡兩端。**
切片讀得比它自身長（速率 1.2 時在 83% 處），會**回卷**——那是源里的一次向后跳。
不淡化就是每個 repeat 中間一個硬斷點，且隨速率上升而變大，這是除分割過淺之外**第二個**會被聽成
倒帶的東西。

#### 與既有手勢的隔離

渲染出的 buffer 走 `connectExpansion`，接進 stem 共用的軟限幅匯流排，與四個 stem 平行。
被接管的那些 stem 由 `expansionMask` 在 `[from, to)` 區間乘 0，**乘法點就是 ReplayGain 折進曲線的
同一處**——`stemGesture.ts` 因此仍然只是 handover 的函式，`[from, to)` 之外的每一個樣本與之前完全一致。
沒有這層 mask，聽眾會同時聽見抽拉**和**它所取材的原鼓。

#### 強度由測量決定，"要不要做"不由測量決定

`chooseExpansionIntensity` 只看一件事：**有沒有東西可落**。進場曲的開頭電平相對出場曲結尾
（`headDb - tailDb`）、以及它是否 `startsHot`。唯一往下拉的情形是進場曲比出場曲還輕——
那是本手勢可能比什麼都不做更糟的唯一情況。

**它永遠不返回 0。** 見 §9「啟發式只決定怎麼接」。

覆蓋範圍：**需要分離**，即桌面建置 + 歌曲已在本機。瀏覽器建置裡該開關直接置灰並寫明原因，
而不是開啟後悄悄什麼都不做。曾評估過"主軌弱化版"並否決：元素路徑升不了調，做出來是
**共用同一個名字的另一個效果**，一旦上線就再也無法判斷聽到的是哪一個。

---

## 7. 能力分級：桌面 vs 瀏覽器

兩個模型均通過 `window.electron` 橋呼叫，瀏覽器建置中該物件不存在。

| 能力 | 桌面 | 瀏覽器 | 瀏覽器的實際表現 |
| --- | --- | --- | --- |
| htdemucs 分離 | ✅ | ❌ | 每次過渡退回 `scheduleCrossfade` + 三頻段接縫 |
| 表現模式 build-up | ✅ | ❌ | 由 htdemucs 派生，設定項直接置灰（見 §6.7） |
| Beat This! 拍點 | ✅ | ❌ | 退回 `estimateTempo` / `estimateDownbeat` |
| 曲目分析（`profileService`） | ✅ | ✅ | `OfflineAudioContext` + `fetch(Range)`，無 Electron 依賴 |
| 變速對齊（`tempoBend`） | ✅ | ✅ | `playbackRate` + `preservesPitch` 皆為平臺能力 |
| 軟限幅（`softLimit`） | ✅ | ✅ | `WaveShaper` |
| 全套規劃與選擇 | ✅ | ✅ | 純算術 |

**代價量級**：第九輪盲測中"分離 + 規則"對"主軌交叉淡化"為 5.85 vs 4.00（4 組，同場，3 胜 0 負 1 平），
即約 1.85 分 / 10。該數字 n 較小且使用的是第九輪舊規則，**僅作量級參考，不可作為結論引用**。
小節線一側從未單獨做過聽感對比，僅有客觀資料：內建估算器在 30 首中僅回答 12 首、其中約半數正確
（≈ 20% 可用），對比 Beat This! 的 F = 1.0000。

瀏覽器建置另需注意：沒有桌面版音源模組在本機起的 API 服務，平臺後端須指向已部署例項；且音訊元素帶 `crossOrigin="anonymous"`，音訊 CDN 必須返回 CORS 頭，否則連播放都不可行。

---

## 8. 目錄外接線點

| 位置 | 使用了什麼 | 原因 |
| --- | --- | --- |
| `src/App.tsx` | `useAutomixDecks`、`clearTrackProfileRuntime` | 渲染兩個 `<audio>`、轉發事件；切換音源商時清執行時快取 |
| `src/components/app/playback/bridges/usePlaybackAudioBridge.ts` | `rampGain`、`AutomixDeckChain`、`autoplayHeld` | 播放橋擁有節點鏈上 ReplayGain 那一級（每路 deck 各一個，在匯合點之前，故 `referenceDb` 要把它讀進來）；過渡待命期間它壓住自動播放。**兩路 deck 接進共用的 `mixNode`，均衡器、效果器、音量、分析器依次接在其后**——均衡器與分析器因此永遠作用於兩曲之和，兩種模式一視同仁 |
| `src/services/playbackGraph.ts` | `buildPlaybackGraph` | 匯合點之後的接線順序都在這一個函數里，可被斷言。音量推子在效果器**之后**：黑膠噪聲、位元降質、punch 是絕對效果，推子在其上游會改變它們做什麼而不是多響（實測資料寫在該檔案頂部）。均衡器是相對的，故不受此位置影響 |
| `src/services/prefetchService.ts` | `ensureTrackProfile` | 預取下幾首時順帶分析 |
| `src/components/app/overlays/AutomixTransitionAnimation.tsx` / `src/components/app/playback/bridges/useElectronPlaybackBridge.ts` | `subscribeToTransitionCue` | 主視窗繪製與實際音訊跨度一致的 AutoMix 過渡環；Electron 橋把 AutoMix 或 Crossfade 的同一個實際 cue 投影進 Remote 快照，使封面、標題與背景交接對齊音訊 crossover。設定頁 preview cue 帶 `preview` 標記，不會發布到 Remote。每次排上日程的交接都會廣播，純淡化帶 `plain` 標記：兩個動畫走 `shouldDrawCue` 拒掉它，Remote 故意不問，它對的是音訊而不是混音 |
| `electron/analysis/worker.cjs` | `mnn.cjs`（MNN）+ 安裝包裡的 `models/htdemucs-wgsl.bin`、`models/beat_this-wgsl.bin`（與 GPU 共用的同兩個檔案） | htdemucs 與 beat_this 的 CPU 退路都在此，運行於不擁有視窗的程序（見 §6.4） |
| `electron/analysis/host.cjs` | `utilityProcess` | 主程序側：拉起 worker、匹配請求與回覆、automix 關著時閒置兩分鐘終止（更正，PR #750 複審，2026-10-19：開著時也是）、關掉 automix 時讓 worker 釋放 htdemucs、當機自動重試一次 |
| `electron/preload.cjs` / `electron/main.cjs` | `automix-beat-this`、`automix-htdemucs`、`automix-enabled`、`automix-beat-this-gpu-weights` | IPC 通道，主程序僅轉發 |
| `src/stores/useAutomixSettingsStore.ts` | `automixEnabled`、`transitionMode`、`crossfadeMaxSec`、`transitionPerformance` | 總開關 + 策略選擇 + 交叉淡化長度 + 表現模式。開關同時掛在 `components/panelTab/controls/VolumeRow.tsx`，完整設定區在設定的「播放控制」頁（`components/modal/settings/pages/PlaybackPage.tsx`） |

---

## 9. 不變數

以下每條都對應一次已修復的真實缺陷。修改本目錄前請通讀。

### 架構

**不設 `index.ts`。** 依賴在目錄層面是雙向的：`prefetchService` 調 `profileService` 分析曲目，
而 `useAutomixDecks` 回頭讀 `prefetchService` 的歌詞快取。兩條邊現落在不同檔案上故無迴圈匯入；
一旦收進 barrel 就會合併成一個真實的環。**目錄本身就是邊界。**

**證據層不認識 React，也不認識播放器。** 新增測量只加在 `trackProfile.ts` / `signalAnalysis.ts`，
它們只接受陣列和數字。要用新資料做決策，改 `transitionChooser` 或 `transitionPlanner`，
不要讓執行層直接讀檔案。

**"裝好下一首"與"開始淡入淡出"是兩件事。** `automixSession` 提前 `AUTOMIX_ARM_LEAD_SEC`（= 1）秒
備好過渡，其間 `onAutoplayHoldChange(true)` 壓住播放橋的自動播放：deck 照常取 src 並緩衝，只是不出聲。
合成一件則裝載耗時會從淡入淡出里扣掉，規劃器算多長都沒用。
修改此處須確認每條退出路徑都會解壓——`settle` 是所有結局的必經之路。

### 決策

**啟發式只決定"怎麼接"，不決定"接不接"。**
曾有第五种接法 `gapless`（同專輯相鄰且兩端滿電平即 6 ms 拼接）。對唱片的判斷沒錯，對開關的判斷錯了——
在一張從頭連到尾的專輯上它吃掉三分之二的換歌，聽眾開啟"混音過渡"卻聽到什麼都沒發生。
現存四種接法每一種都是聽得見的。

**第二次踩到同一條：`chooseExpansionIntensity` 不允許返回 0。**
表現模式是聽眾親手開啟的開關，測量只被允許回答"多重"，不允許回答"這次算了"。
一個"強度為零"的 build 與一個壞掉的功能在聽感上完全無法區分。同理，只要模式開著，那一行過渡日誌
就**必須**說點什麼——包括"塞不下"的情形。（stem 手勢上線後跑了整整一天零次而無人察覺，
正是因為它只在失敗時才打印。）

**長度係數是要相乘的。** 調性衝突 ×0.4、速度太遠 ×0.5、進場滿電平 ×0.6，單獨看都對，
乘起來是 0.12——那不叫"短一點"，那是一次沒人寫下來的硬切。`chooseTransitionStyle` 的 `lengthScale`
現有 **0.25 地板**（一個樂句的四分之一 = 一小節）。新增任何長度係數時記住它會與其他係數相乘。

**一首歌結束的地方不是檔案結束的地方，而且有兩個"結束"。**

- `leadOut` / `soundingEnd`：最後一個音之後的數字靜音。
- `bodyOut` / `bodyEnd`：靜音門檻是"比**峰值**低 40 dB"，現代母帶上約等於比**音樂本身**低 30 dB，
  故貼著 `soundingEnd` 排的過渡整段都在衰減裡跑。

`planTransition` 的落點是 `min(sounding − overlap, max(body, lastSung))`：
正常貼著響聲末尾，衰減更早則從衰減頂點起手，但絕不早於唱完。
超過 `MAX_TRIMMED_TAIL_SEC`（= 10）的空白或衰減不算尾巴——那是隱藏曲目或寫好的氛圍尾奏。

**過渡長度是算出來的，`AUTOMIX_MAX_OVERLAP_SEC`（= 25）只是天花板。**
長度由"一個樂句（16 拍）× 各項係數 → 按樂句 / 小節 / 拍取整"得出；
天花板只負責攔截，且攔截時往下退整數個小節，不是把上限本身當答案。

**計劃按"還剩多少"算，不按"一共有多少"算。**
`checkTransitionPoint` 不按時鐘跑，而是在沒人擋著時才跑，因此對一首歌的**第一眼**完全可能落在
它自己的交接點之後。`planTransition` 收一個 `at`（出場曲當前秒數），`left = end − at` 進 ceiling，
`at` 也進 `anchor` 下限。

**出場器樂尾巴與進場前奏是兩個獨立上限，不是 `min(tail, intro)`。**
寫成一個數會導致**任何一邊沒測到，另一邊也跟著作廢**。
更深一層：這兩個視窗是同一條要求的兩個代理，而那條要求是**"不許兩個人聲疊在一起"**，
不是"淡入淡出期間不許有人聲"。一旦 `tailRoom` 生效，重疊整段落在出場曲的器樂尾巴里，
那一側按構造是不唱的；此時進場曲開口正是這個動作本身。進場視窗只在出場側無法自證
（沒測到，或一直唱到結束前一秒）時才需要頂。這是唯一允許過渡越過已測視窗的地方，
故會列印 `the next track sings over the outgoing instrumental`。

**同一個量測兩次對不上，答案是"不知道"，不是"取後測的那次"。**
`settledBpm(bpm, outroBpm)`：全曲測一次、末 30 秒再測一次，正常取後者。
但 `92 BPM (123 at the end)` 這類差三分之一到一半的讀數是測速在兩個視窗鎖到了不同諧波——
返回 null，網格退回即時探針，速度不彎。

**平衡修正糾正的是母帶不平衡，不是音樂動態。** 兩側必須是**同一種測量**，均走
`referenceDb(profile, chain)`；即時探針只在沒有檔案時兜底，且**兩側一起兜底**。
一側用即時短窗、一側用整曲積分，差值裡會帶一個方向固定的偏移，表現為日誌中的衰減量常年貼在上限——
**一個對任何輸入都飽和的修正不是修正，是常數。**

### 執行

**改 AudioParam 上正在跑的曲線要用 `cancelAndHoldAtTime`。**
`cancelScheduledValues` 只刪還沒開始的事件，一條已在跑的 `setValueCurveAtTime` 會活下來，
接著往它的區間寫任何事件都是 `NotSupportedError`——而 `settle` 是所有結局的必經之路，
中途暫停就會踩到。`crossfadeGraph` 的 `releaseParam` 是唯一入口。
曲線本身不要在 `startAt` 那一刻再補 `setValueAtTime`，引擎會判定重疊。

**一條起點已過去的曲線不會從過去開始，它只是變長了。**
給 `setValueCurveAtTime` 一個早於 `currentTime` 的起點，引擎把起點**夾到當下**、**時長照原樣保留**，
結束點因此後移同樣多，按原起點算出的復位事件會落進執行中曲線**內部**並被整體拒絕。
修法：整段排程錨在**夾過之後**的起點上（`Math.max(startAt, context.currentTime)`），
復位再往後讓 `CURVE_TAIL_GUARD_SEC`。

---

## 10. 測試

`test/unit/automix/` 共 17 個檔案，與本目錄一一對應。

**`fakeAudioGraph.ts` 是執行規則的替身，不是事件記錄器。**
上一條 bug 能漏出去，正是因為早期替身只記錄事件、從不執行引擎規則——"不許把事件排進執行中的曲線裡"
這條從來沒有任何測試能看見。它現按 Chrome 的邊界拋錯（`[起點, 起點+時長)` 左閉右開），
`cancelScheduledValues(t)` 丟棄 `start >= t` 的曲線。**往這個替身加節點時，加的是規則，不是又一個數組。**

**正向斷言必須先斷言"有答案"。**
`expect(null).toBeCloseTo(0)` 是**通過**的（`null - 0` 在 JS 中為 0），
`expect(found! % (PERIOD * 4))` 同樣（`null % 2` 為 0）。小節線那一組的正向斷言曾全是這個形狀，
對"返回了 null"完全無感，而 null 恰是該組唯一要排除的結果——于是"測試全綠"與"真實曲庫 12 首失敗
6 首"可以同時成立。現均走 `answered()`。**往該檔案加正向斷言前先問：返回 null 會不會讓它通過？**

**fixture 裡不要放無關的輸入。**
"衰減太長不算結尾"與"從衰減頂點起手"兩條的 fixture 曾各放一句歌詞，於是 `max(body, lastSung)`
裡真正托住錨點的是人聲下限而非各自的主角。兩條現均為 `lines: null`。

---

## 11. 已知問題

| 問題 | 影響 | 狀態 |
| --- | --- | --- |
| 4 首實機曲目找不到小節線 | 交接貼不了小節線、樂句對不齊、進場只能從 0.00 s 進 | **原因未知**。已排除"尾部數字靜音汙染投票視窗"（合成訊號上 0–14 秒尾靜音，四個速度全程零變化） |
| 已在媒體快取中的曲目拿不到預熱 | 首次交接可能偏短 | `playSong` 給快取曲目現開 blob 地址，每次不同，而 `resolveDeckSrc` 的前提是"預熱用的字串就是最後要播的那個"，故 `warmSrc` 對這類曲目給 null。要補需讓 blob 地址在預熱與播放間共用 |
| 日誌區分兩種小節線失敗 | 無播放影響 | 已改為曲頭有答案即列印。`no bar line found (head 1.98s)` = 證據在音訊裡但整曲那遍沒用上；光禿禿的 `no bar line found` 才是真的沒有。查上條時據此分流 |

---

## 12. 修改本目錄前

1. 音訊路徑處於**使用者封版**狀態（2026-08-20），未經點名不要改動、調參或重構。UI / 接線缺陷仍可修。
2. 改測量 → 跑合成訊號，看誤差符號分佈。
3. 改 Beat This! 前處理 → 先跑 `beats.json` 對拍（F-measure 必須仍為 1.0000）。
4. 改音訊圖 → 確認 `fakeAudioGraph` 能看見您要防的那條規則；看不見就先給替身加規則。
5. 新增接法 / 長度係數 → 復讀 §9「決策」兩條：不得決定"接不接"，且係數會相乘。
