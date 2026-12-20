# Automix 記憶體最佳化 — 診斷與方案

> **歷史記錄，不是現狀。** 這裡寫的 Python 旁挂方案（`htdemucs_runner.py`、`sidecar.cjs`）已經不在程式碼裡：htdemucs 現在由 `electron/analysis/` 下的 worker 經 MNN 跑。文中的路徑和狀態不保證還對得上，現狀見 `src/services/automix/README.md`。

> 狀態（2026-08-23）：診斷完成、方案定型、Phase 0＋1①＋**1③④** 已完成。**app 本體已改**：htdemucs 推理從 onnxruntime-node 搬到 Python sidecar（新增 `htdemucs_runner.py`/`sidecar.cjs`，改 `worker.cjs`/`modelPaths.cjs`/`package.json`），sidecar 輸出與 runner 逐位元一致、缺件乾淨回退、27 單測全綠。**待做**：Phase 1②（執行時做成可下載件，程式碼可寫＋單測；端到端測試等執行時 zip 上傳到映象）、Phase 2（app 內實測峰值＜1GB、健壯性、各態）。交付（PR）僅憑使用者明確下令，絕不自行發起。
> 首選＝關掉 ORT 記憶體複用（`enable_mem_reuse=0`）→ 走 Python 旁掛進程 → 做成按需下載。
> 節奏：全做完 → 測試 → 確認穩定 → 再 PR。不趕。

## 目錄
- [1. 結論](#1-結論)
- [2. 診斷事實](#2-診斷事實)
- [3. 峰值構成（第一性原理）](#3-峰值構成第一性原理)
- [4. 實測證據](#4-實測證據)
- [5. 方案](#5-方案) — 5.1 首選 · **5.2 備選（OpenVINO / 重匯出）** · 5.3 已排除
- [6. 驗收紅線](#6-驗收紅線)
- [7. 執行計劃](#7-執行計劃)
- [8. 儲存庫歸屬](#8-儲存庫歸屬)
- [9. 後續可疊加最佳化（掛賬）](#9-後續可疊加最佳化掛賬)
- [10. 診斷工裝去留](#10-診斷工裝去留)

---

## 1. 結論

記憶體尖峰**只有一個來源**：人聲分離 htdemucs 的單次推理（跑 CPU）。不是泄漏。那 ~2.7GB 里約 2GB 是 ORT "記憶體複用池"、**可關**；真正激活地板只 ~700MB。關掉 `enable_mem_reuse` 即把峰值砍到 <1GB，**輸出逐位元不變、零質量風險**。坎：現用的 onnxruntime-node 設不了這個開關 → 用 Python 跑 htdemucs（唯一現成能設該開關的執行時），Python 執行時做成**按需下載**、不進安裝包。

## 2. 診斷事實

主程序每 2 秒 `app.getAppMetrics()` 按程序採工作集，四組日誌（Build/Packaged × 有/無快取）一致：

| 觀測 | 值 | 說明 |
|---|---|---|
| 換歌總記憶體尖峰 | 5760–6124 MB | 與快取無關 |
| 尖峰歸屬 | worker.cjs（`Utility/node.mojom.NodeService`） | 全場唯一 >700MB 的程序 |
| htdemucs run 中 | ~2700 MB 持穩 / ~4680 MB 瞬時 | 峰值全在 `session.run()` 進行中 |
| 模型閒置 / 釋放後 | 526–724 / 138–346 MB | idle 計時觸發 `release()` |
| 平時地板 | ~1000–1200 MB | Electron 外殼固定開銷 |
| 20 分鐘淨增長 | ≈ 0 | 鋸齒落回同一地板，**無洩漏** |

> **程式碼註釋裡的"530MB"是取樣盲區**：worker 只在 run 前/run 后/閒置三處採 rss，**從不在 run 進行中採**，而峰值全在 run 中。`enableCpuMemArena:false` 壓的是駐留、不是 run 中激活。以外部 2 秒取樣為準。

## 3. 峰值構成（第一性原理）

- **原子單位＝一段 7.8s（`SEGMENT=343980`）的一次前向。** 段長焊死在 .onnx（探針實測拒收別的長度；demucs-onnx 架構 `self.segment=Fraction(39,5)`），執行時不可改。
- **構成（以 -chunked 數量級拆）**：權重駐留 ~333MB ＋ **真實同時存活啟用 ~350MB** ＋ **ORT 複用池 ~1600MB（reuse=1 時規劃器攥住、可關）**。→ 大頭是可關的複用池，不是啟用。
- **不疊加**：30s 窗口切 ~5–6 段逐段 `run`，窗口/兩首歌間單佇列序列，峰值永遠只一段。
- 落系統記憶體，因 htdemucs 跑 CPU（`PROVIDERS.htdemucs=[]`）。

## 4. 實測證據

**維護者（chthollyphile，-chunked / arena 關 / 4 執行緒）——決定性一組：**

| mem_pattern | mem_reuse | 峰值 | 耗時 |
|---|---|---|---|
| 1 | 1（預設） | 2282 MB | 1.64s |
| 1 | **0** | **683 MB** | 1.56s |
| 0 | 1 | 2236 MB | 1.71s |
| 0 | **0** | **566 MB** | 1.67s |

**維護者橫向對比（同段測試，節選，支撐 §5.2 備選）：**

| 執行時·模型 | 峰值 | 閒置 | 單段 |
|---|---|---|---|
| ORT·node · -final · arena 開（≈現狀） | 4972 | 4972 | 1.58s |
| ORT·node · -final · arena 關 | 2616–3860 | 333 | 1.67–1.89s |
| ORT·node · split3 · arena 關 | 1096–1239 | 545–660 | 1.85–2.13s |
| OpenVINO·node · -portable | 977–998 | 977–998 | 1.22–1.47s |

**我們 Phase 0（本地 Python ORT 1.29，線上 fp32 htdemucs.onnx，run 中每 8ms 採峰值）：**

| pattern | reuse | 峰值 | 單段 |
|---|---|---|---|
| 1 | 1（≈現狀） | **2543 MB** | 2.12s |
| 1 | **0** | **790 MB** | 3.16s |

- reuse=1 的 2543MB 與 app diag 的 ~2.7GB 吻合（交叉驗證）；**reuse=0 → 790MB，破 1GB（降 3.2×）**。
- pattern 單獨無用；決定性的是 reuse——與維護者一致。
- **輸出逐位元對比：`bit_identical=True, max_abs_diff=0.0`** → 零質量風險，免盲聽。
- 代价：reuse=0 單段 +1s。htdemucs 無 deadline（分鐘級提前量），不可見。

## 5. 方案

### 5.1 首選：`enable_mem_reuse=0` ＋ Python 旁掛（已選）

- **做什麼：** htdemucs 會話設 `enable_mem_reuse=0`（僅此，不碰 beat_this）。
- **為什麼非 Python：** 該開關是 ORT **內部 C++ struct 的 bool**，只有 Python pybind 直接綁到它；onnxruntime-node（1.27）無此欄位、`extra` 僅 WASM、C-API 無 setter；自編 C++ 二進位制會撞同一堵牆。→ **Python 是唯一現成、不自編就能設該開關的執行時。**
- **交付＝按需下載（不進安裝包）：** app 早已把模型做成按需下載——`shared/modelManifest.json` 宣告可下載件 → `%APPDATA%\Folia\models\`，走 hf-mirror→hf→github 多線 ＋ 網盤兜底（提取碼），設定頁「播放控制」裡的「分析模型」一組（`src/components/modal/settings/pages/AutomixModelsGroup.tsx`；原來的 `AutomixModelsSection` 已隨舊設定頁刪除）管，`modelCanRun()`＝磁碟在不在。**Python 執行時當作再加一個可下載件掛進這套系統**（~80–150MB，與 htdemucs 同量級）；stems 門＝htdemucs.onnx ＋ 執行時都在，缺則退普通交叉淡入。

### 5.2 備選（form B 穩不住時的保底，兩條都能到 ~1GB）

- **OpenVINO（最輕的保底）：** ~977MB（§4 橫表），同圖不同引擎、質量基本安全。三個代價：① beat_this 與它同執行時，OV **上不了 N 卡** → beat_this 掉 GPU（有 deadline，風險）或兩套執行時並存；② **閒置常駐 ~1GB 不還**（比 ORT 的 333MB 差）；③ 多一個 npm 依賴（openvino-node ＋ 模型轉 OV IR）。
- **重匯出縮短/動態段長：** 門檻已清——權重 `facebookresearch/demucs`、匯出 `StemSplit/demucs-onnx`（`pip install 'demucs-onnx[export]'`，預設 fp32）。但段長焊死、**無 `--segment` 旗標**，縮段要改匯出的 4 個 patch（STFT/segment/pos-embedding/MHA），是手術不是調參；縮段傷 transformer 上下文、**質量需盲聽**。形態：A1 固定短段 / A2 動態軸（demucs-onnx README 稱可導動態時間軸，但探針實測線上模型只認 343980，**矛盾待核**）。可疊在 mem_reuse 上更低（見 §9）。

### 5.3 已排除（不用）

| 方案 | 理由 |
|---|---|
| htdemucs 上 GPU | 撞視覺化器換歌 ＋ 撞使用者邊聽歌邊打遊戲（顯示卡被佔）；與視訊記憶體 2/4GB 無關 |
| 自編 onnxruntime-node/ORT fork | 要從原始碼編整個 ORT、每平臺出二進位制、每次升級重來；拿的是 Python 白送的同一數字 |
| int8/權重量化 | 只省權重、動不了啟用；demucs-onnx 自述 fp16weights 執行時記憶體不變 |
| stock ort-node 調參 | reuse=1 最低也 2236MB（`extra`/pattern 都夠不到 reuse），破不了 1GB |

## 6. 驗收紅線

1. **分離質量不降**——form B 靠 Phase 0 的逐位元一致證（免盲聽）。
2. **beat_this 截止期不動**——它在 WebGPU、有 deadline，全程不碰。
3. **視覺化器不卡**——分離撞每次換歌，不能讓切歌掉幀。
4. **弱機相容**——無執行時/無 WebGPU 時乾淨回退（現有 `pinnedToCpu` / 缺件退交叉淡入）。

## 7. 執行計劃

- **Phase 0　證據　✅已完成**：Python 實測線上模型 reuse=0 → 790MB ＋ 輸出逐位元一致（見 §4）。
- **Phase 1①　執行時包 ＋ runner　✅已完成**：把 uv 的 python-build-standalone（可整體搬走的獨立 Python，非 embeddable）裁掉 tcl/tk/test/pip，塞 onnxruntime＋numpy，得**自足 sidecar 資料夾 137MB（裁后）/ 壓縮下載 ~60MB**（對照：htdemucs 模型本身 158MB，同量級）。裸直譯器（脫 venv、脫系統 Python）載入 onnxruntime 無礙。`htdemucs_runner.py` 把 worker.cjs 的切段/三角窗 overlap-add/歸一逐行搬進 numpy，整段推理全落 Python 程序，Electron 側完全不碰 ORT。**整窗峰值實測（同一會話，8/15/25/40s＝2/3/5/7 段）：933 / 944 / 962 / 986 MB**——[Phase 2① 懸案關閉]。**峰值近乎持平 ~960±30 MB、由「單段啟用＋常駐權重」主宰、與視窗大小基本無關**；單段 795MB 只在窗口<7.8s（1 段）成立，真實歌曲視窗永遠≥2 段 → 實際執行峰值就是 ~933–986MB，全程貼 1GB 線下方（餘量僅 30–90MB）。地板＝權重駐留 ~450＋單段啟用 ~450-500＋累加器 ~30-55MB。**沒有便宜的餘量槓桿**：實測「每段開新會話」更差（1288MB / 49s，過載權重 7 次、新舊會話瞬時疊加），持久會話既最省記憶體又最快。想再降只能走 §9 重匯出縮段（質量風險、需盲聽、已掛賬）。
- **Phase 1③　worker 改 spawn sidecar　✅已完成**：htdemucs 整段推理搬出 onnxruntime-node，改由下載的 Python 執行時跑。落地檔案：`electron/analysis/htdemucs_runner.py`（生產版，隨 app 走、`asarUnpack` 解包，外部 python.exe 才讀得到）、`electron/analysis/sidecar.cjs`（寫臨時檔案→spawn→讀回→切三軌的純 Node 管道，含 120s 超時與 .part 原子落盤）、`modelPaths.cjs` 加 `resolveRuntime/runtimePresent`、`worker.cjs` 的 `runHtdemucs` 改為「查執行時＋權重都在→交 sidecar；缺任一→decline 回退」，並刪掉已搬進 Python 的 JS 切段/三角窗/歸一（PROVIDERS/IDLE_RELEASE 里的 htdemucs 死項一併清）。**worker 佇列不變→永遠只有一個 sidecar 存活→峰值保持單程式量級**；sidecar 退出即把記憶體全數還回（原來 30s idle-release 的活現在由「程序退出」幹）。**驗證**：① 30s 真實多段輸入過 `sidecar.separate` 與 runner 直跑文件**逐比特一致**（順序 drums/bass/vocals、長度、位元組全對，maxdiff=0）；② `resolveRuntime` 有/無執行時分別正確解析/回 null（＝當前「有 htdemucs.onnx 無執行時」態乾淨回退）；③ 三個 .cjs `node --check` 過、27 個模型單測全綠。契約：flat float32 `[left,right]` 進 → `[drums.L/R,bass.L/R,vocals.L/R]` 出、總長走 argv。
- **Phase 1②　執行時做成可下載件　待做**：分兩半——**(a) 程式碼**：manifest 加執行時條目（zip＋sha256，落地後解壓到 `models/runtime/`）、modelStore 複用 `downloadTo`＋加解壓、`AutomixModelsGroup`（現在畫這一組的檔案，見 §5.1；寫這一條時叫 AutomixModelsSection）加第三行、`modelCanRun('htdemucs')` 改為「onnx＋執行時都在」；可獨立寫＋單測。**(b) 托管**：把裁剪版執行時打成 zip、算 hash、傳到 hf-mirror/hf/github 三映象（與現有模型同套，屬您的 `folia-models` 儲存庫），端到端下載測試等這步。zip 由我們打好交付，上傳是您的動作。
- **Phase 1④　beat_this 不動　✅已確認**：改動只碰 htdemucs 路徑；beat_this 仍在 worker 內走 WebGPU，PROVIDERS 裡只剩它一項，程式碼與排程未變。
- **Phase 2　測試＋穩定**：① 整窗峰值 <1GB **✅已在獨立指令碼驗（40s 滿窗 986MB）**，Phase 2 複測＝在 app 內接線後復現；② sidecar 當機/超時/被重啟/用完釋放；③ 各態（弱機/無執行時/下載失敗/網盤兜底）；④ beat 不遲到、換歌不掉幀。
- **Phase 3　清理**：刪診斷工裝；整理 worker/manifest/UI 改動到「可交付」狀態。
- **交付（PR）＝僅憑使用者明確下令**：全做完、測好、確認穩定後**停在此處等命令**；PR/推送到上游 `chthollyphile/folia-major` 由使用者拍板才執行，絕不由計劃自動觸發、絕不自行發起。審計整條分支範圍後再推（見記憶 no-claude-attribution）。
- **分叉**：Phase 2 整窗仍破 1GB 或 sidecar 穩不住 → 退 OpenVINO；重匯出僅全不行才回。

## 8. 儲存庫歸屬

- `origin` = `AZURE-HUAI/folia-major`（您的 fork）；`upstream` = `chthollyphile/folia-major`（維護者，原始儲存庫）。
- **完全我們做**（功能起於貢獻者，長期責任自扛，維護者回歸維護者）。
- worker/manifest/UI 改動 → PR 回 upstream；重匯出（§9）→ `StemSplit/demucs-onnx`（權重來自 `facebookresearch/demucs`）。

## 9. 後續可疊加最佳化（掛賬）

記憶體最佳化是**一疊可疊加措施**，mem_reuse 只是先落地的一塊。以下掛賬、不動，現件穩定後再逐個評估（也待使用者補充）：

- **fp16weights 模型**：不降執行時記憶體，但**下載體積砍半**（~158→~80MB）——接"下載要小"。是量化，質量需盲聽。
- **重匯出縮短/動態段長**：疊在 790MB 上再往下壓（破 1GB 後非必需，對更弱機有意義）。質量風險，需盲聽。
- **beat_this 切 CPU 開關**：給"打遊戲要零顯示卡佔用"的使用者。
- **執行緒數 / idle 釋放 / 圖最佳化級別調參**：小項，收益待量。

> 紀律：每項各自過 §6 紅線 ＋ diag 複測；**一次只加一項、單獨量增益**，避免說不清誰起作用。

## 10. 診斷工裝去留

`diag.cjs` / `diag.ts` 及 `// TEMPORARY` 埋點（提交 `13494098`）是臨時工裝，驗收後刪除或降級為可開關，不留在正式建置。
