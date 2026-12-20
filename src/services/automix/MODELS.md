# Automix — 兩個模型的改動

本目錄用到兩個神經網路：拍點檢測 `beat_this-wgsl.bin` 與人聲分離 `htdemucs-wgsl.bin`。

兩個檔案都隨安裝包釋出（`resources/models`，共 133 MB），不再下載（2026-10-17 起；清單
`shared/modelManifest.json` 只給打包時按 sha256 校驗用，`build/fetchModels.mjs`）。每個檔案兩種執行時
都讀：渲染程序的 WebGPU，和分析 worker 裡編進 app 的 MNN（`native/folia-mnn`，`build/buildMnnRuntime.mjs`）。
智慧動感模式也用這兩個檔案：拍點和 automix 共用同一個 final0、同一份存檔結果（原先的 small0 已去掉），
鼓點用 htdemucs 的 GPU 版。舊版下載到 userData/models 的模型檔案，啟動時自動刪掉。舊版（至 0.7.20）
允許使用者自選「模型目錄」，那裡的舊檔案不自動刪：啟動後彈一次提示（`LegacyModelsPrompt.tsx`），使用者選刪除才刪，
只刪認得的舊檔名和舊 Python 執行時，目錄裡別的東西不動；刪除或「保留，不再提示」後清掉這個舊設定，不再詢問。

**結論：`beat_this-wgsl.bin` 是作者原版 final0 檢查點的匯出（權重值未改，只做 BN 摺疊和 fp16 儲存，
見 §1）；`htdemucs-wgsl.bin` 是 §2 ④ 之后那份 ONNX 的權重原樣匯出（§2.6），CPU 上由 MNN 照它手寫網路（§2.7）。**
§2 里 ⑤ 之前的數字和 §4 的 Python 部分是上一版（onnxruntime + Python）的記錄，留作來歷。

| | beat_this | htdemucs |
| --- | --- | --- |
| 上游 | [mosynthkey/beat_this_cpp](https://github.com/mosynthkey/beat_this_cpp) | [itamiArika/htdemucs-int8-memory](https://huggingface.co/itamiArika/htdemucs-int8-memory) |
| 原始作者 | CPJKU，ISMIR 2024 | Meta Research |
| 授權 | MIT | MIT |
| 安裝包內體積 | 41.1 MB | 91.8 MB |
| 本儲存庫改過嗎 | 匯出格式（`build/beat_this_wgsl/export_weights.py`） | **改過，見 §2** |
| 跑在哪 | 渲染程序 WebGPU（自寫 WGSL）；automix 可退到分析 worker 的 MNN CPU | automix 的四軌：分析 worker 程序內 MNN，CPU，fp32 計算；智慧動感的鼓軌：渲染程序 WebGPU |

---

## 1. beat_this：權重未改，只換了匯出格式

`beat_this-wgsl.bin` 由作者 `final0` 檢查點匯出（`build/beat_this_wgsl/export_weights.py`）：權重值未改，
只把 BatchNorm 折進相鄰層，並以 fp16 儲存。以前下載的是同一檢查點的社群 ONNX 匯出，未做修改。

**前處理全在本側**（`../analysis/beatThis.ts`）：梅爾頻譜、1500 幀分塊、峰值挑選、網格擬合。
匯出的圖拒收長張量（整首歌喂入會在注意力層拋 `invalid expand shape`），故分塊是必需而非最佳化。
以下常量是契約而非引數——周期 Hann（長度取 `size` 而非 `size-1`）、`center=True` 反射填充、
`/sqrt(win_length)`、Slaney 梅爾 30–11000、`log1p(1000x)`——錯一個不會當機，只會給出一個
自信的錯誤網格。

與官方 Python（`Audio2Beats(final0, dbn=False)`）在 30 首歌上逐首比對：**拍點與重拍 F 值均為
1.0000，平均偏移 0.00 ms**。改動此鏈路前須重跑對拍指令碼。這是 ONNX 版（onnxruntime）時的結果；換成
WebGPU / MNN 後的逐層比對指令碼在 `build/beat_this_wgsl/compare_stages.py`，結果沒有記在本文件。

---

## 2. htdemucs：四層改動疊在原版上

Meta 原版 htdemucs 是 PyTorch 檢查點 + `demucs` 包，非單檔案模型。當前 107.9 MB 的 `.onnx`
是四層改動疊加的結果，**後兩層（段長砍半、FFT 移出圖）由本儲存庫完成**：

| 層 | 誰做的 | 體積 | 圖最佳化峰值 | 單視窗執行峰值 | 30s 視窗耗時 |
| --- | --- | --- | --- | --- | --- |
| ① 單檔案四軌 ONNX 匯出 | 第三方 | — | — | — | — |
| ② fp16 權重 | 第三方 | 165.6 → 130.0 MB | — | 不變 | 不變 |
| ③ transparent 重匯出 | 第三方 | 130.0 MB | 4594 MB → **353 MB** | 909 → 783 MB | 慢 ~15% |
| ④ **段長砍半** | **本儲存庫** | 130.0 → **108.6 MB** | — | 789 → **483 MB** | **快 19%** |
| ⑤ **FFT 移出圖** | **本儲存庫** | 108.6 → **107.9 MB** | — | 不變 | **快 14%**（4.9 → 4.2 s） |

### 2.1 ② fp16 權重

權重以半精度儲存，載入時反量化。**下載體積減半，執行時記憶體與延遲不變**（執行時仍為 fp32），
相對 fp32 版最大絕對誤差約 `6e-5`。此層僅為縮小下載體積。

### 2.2 ③ transparent 重匯出

原匯出將 STFT 展開為迴圈——數萬個小運算元拼出一次傅立葉變換。transparent 變體改用真正的
DFT 運算元，節點數從 **24917 降到 1556**。

節省的不是推理，而是 **ORT 圖最佳化階段**：模型載入峰值從 4594 MB / 3.9 s 降到 353 MB / 0.65 s。
代價是每視窗慢約 15%（htdemucs 無截止期，不可感知）。渲染出的四條過渡盲聽無差別，交接計劃一致。

### 2.3 ④ 段長砍半 —— 本儲存庫所做

指令碼 `build/htdemucs_halve_segment.py`（143 行，**全程不涉及 PyTorch，無需重新匯出**）。

**為何選段長。** htdemucs 不是整首一次推理，而是切成固定長度的段逐段處理，段間 25% 重疊、
三角窗 overlap-add 拼回。因此**記憶體峰值 = 單段啟用值**，與視窗長度無關（實測 8/15/25/40 s
視窗峰值 933/944/962/986 MB，近乎持平）。段長是唯一槓杆。

**固化不等于不可改。** 匯出時段長 `343980`（7.8 s @44.1k）被固化進圖，執行時輸入其他長度會直接
報 `Got invalid dimensions for input: mix`。但它只是散落圖中的一組常量，可列舉、可替換：

- **230 個整數形狀常量**——時域鏈 `343980→85995→21499→5375→1344`、tdecoder 的配套 Slice 邊界、
  STFT 的 `L+1536` / `L+1536+1620` 及反射填充、幀數 `336`、token 數 `2688 = 8 頻點 × 336 幀`。
  **不動的**：`384/512/768/1024/1536/2048/2049/4096`——通道數、FFN 寬度、qkv 寬度、hop、nfft、
  頻點數，均不隨段長變化。
- **3 張位置編碼表**——切片即可，第 k 位的編碼與序列長度無關。
- **4 個 Pad**——STFT 右填充 `1620→1536`；`tencoder.{1,2,3}` 的「湊整除 +1」歸零。
- **1 張 iSTFT 窗和歸一化表**——不能切，需拼接首尾（見下）。

**為何半長是 172032（3.902 s）而非 171990。** 時域鏈必須逐級整除：
`172032/4=43008/4=10752/4=2688/4=672`，而 `171990/4` 非整數。半長版比原版更乾淨——
原 `343980/256 = 1343.67` 靠三個 `Pad(+1)` 補零湊出，半長版這三個 Pad 直接歸零。

**為何縮段反而更快。** 卷積總量不變（重疊固定 25%，與段長無關），但**注意力是 token 數的平方**：
2688 → 1344 使注意力矩陣從 `2688² × 8頭 × 4B = 231MB` 降到 57.8MB。算力與記憶體兩邊一起超線性
獲益，故省下的多於線性預期（−230MB）。生產 runner 實測，30s 視窗、同機兩輪：

```
7.8s   6 段   12.24 / 12.25 / 12.58 s   峰值工作集 788.8 MB   模型 130.0 MB
3.9s  11 段    9.87 /  9.91 / 10.16 s   峰值工作集 482.8 MB   模型 108.6 MB
                              快 19%              −305 MB / −39%
```

**兩個會靜默出錯的坑（改壞不會當機，只會輸出錯誤音訊）：**

1. **位置表的 token 排布必須實測，不能猜。** `/crosstransformer/Reshape_4_output_0` 是
   `[1, 2688, 512]`，2688 = 8 頻點 × 336 幀。若為頻率優先，取前 1344 個 token 等于**只保留前 4 個
   頻段的整個視窗**。實測法：`‖token[i+1] − token[i]‖` 的 12 個最大跳變全部落在 `i ≡ 7 (mod 8)`，
   邊界週期為 8 ⇒ 幀優先，直接切前 1344 個正確。
2. **窗和歸一化表不能切，要拼首尾。** 兩端為斜坡、中間恆定（實測 ptp = 0.0）。切前半段會保住
   起始斜坡、丟掉收尾斜坡。正確做法：`concat(orig[:86*1024], orig[-(new − 86*1024):])`，
   接點落在恆定段內、兩段都在整數個 hop 上，零縫。

**程式碼側零改動。** `htdemucs_runner.py` 的 `segment_of()` 直接向模型查詢段長
（`sess.get_inputs()[0].shape[2]`），而非旁置常量——換模型檔案即生效，重疊、三角窗、分段數
自動跟隨。旁置一份常量會導致兩處不一致，且屬靜默出錯而非當機。

### 2.4 ⑤ FFT 移出圖 —— 本儲存庫所做

`build/htdemucs_cut_fft.py` 刪掉圖裡僅有的兩個 DFT 及其專屬前後處理（前 12 個節點、後 26 個），
由 `htdemucs_runner.py` 的 `stft_head` / `istft_tail` 用 numpy 完成。模型輸入變為
`mix` + `mix_spec`（mix 的單邊頻譜），輸出變為 `stems_spec`（頻譜分支，逆變換之前）+
`stems_time`（時域分支）。runner 按輸入輸出個數識別，未切的模型照常可跑。

**檔案改名為 `htdemucs-v2.onnx`**：此前的 app 跑不了切過的模型，若在映象上覆蓋 `htdemucs.onnx`，
它們的下載會全部卡在雜湊校驗上。舊名 `htdemucs.onnx` 仍算已安裝（`modelPaths.cjs` 的 `MODEL_FILES`），
已下載過的使用者照常分離，只是拿不到提速。

**為什麼：Intel Mac。** iSTFT 的 DFT 同時設了 `inverse` 與 `onesided`，onnxruntime 1.25 之前在
形狀推斷階段拒收（1.22、1.23 實測載入失敗）；而 1.25 起不再提供 macOS x86_64 wheel。移出圖後，
Intel Mac 用 1.23.2（最後一個有 x86_64 wheel 的版本，需 macOS 13+），其余平台仍用 1.29。

**順帶更快：** numpy 的實數 FFT 比 ORT 的 DFT 算子快。30 s 窗口、M4、4 執行緒、ORT 1.29：
4.9 s → 4.2 s（其中逆變換貢獻約 0.55 s，正變換約 0.13 s）。

**驗證：** 被刪常量（分析窗、合成窗、窗平方歸一化）均由 n 與幀數算出，與圖內常量相對誤差 ≤ 4e-8。
同一首 30 s 真實音樂，對未切模型 + ORT 1.29 的四軌輸出：ORT 1.29 為 123.0 dB SNR / 最大誤差 6.1e-7，
ORT 1.23.2 為 122.0 dB，Intel 執行時包經 Rosetta（x86_64）為 121.8 dB——浮點舍入量級，
**不再逐比特一致**。純數值等價改寫，不涉及上下文或段長，故未做盲聽。

---

### 2.5 改寫成 MNN 圖 —— 本儲存庫所做（已被 §2.7 取代）

（2026-10-17 起不再使用：`htdemucs-v3.mnn` 和生成它的 `make_model.py` 已刪，見 git 歷史。下面留作來歷。）

`build/htdemucs_mnn/make_model.py`，從舊版 `htdemucs.onnx`（sha256 099b5be7…，也就是 ④ 之后、⑤ 之前那份）出發：
STFT/iSTFT 的 DFT 改成兩級 64×64 矩陣乘（MNN 沒有 DFT，⑤ 的 numpy 也隨 Python 一起去掉）；四個百萬級全域性均值改成三級均值；
GroupNorm 鏈融合；ConvTranspose 改成多相卷積；每個 DConv 層合成一個自寫運算元 `Folia::FoliaDConv`
（`native/folia-mnn/folia_dconv.cpp`，NEON / SSE2 / AVX2+FMA 三套，執行時按 CPU 選）。權重外接並和圖打成一個檔案。

紅線：6 首 × 30 s，對上一版 Python + ORT，經真實 `worker.cjs` 每軌電平最差差值 0.003 / 0.002 / 0.0 dB
（drums / bass / vocals），x86-64 兩條路徑 0.003 / 0.001 / 0.0 dB。M4 上每窗 3.2–3.8 s（上一版 3.7–4.1 s），
實體記憶體峰值 511–535 MB（含 Node 基線約 60 MB；上一版 Python 程序 371–544 MB）。

### 2.6 WebGPU 版（`htdemucs-wgsl.bin`，智慧動感模式的鼓聲）—— 本儲存庫所做

`build/htdemucs_wgsl/export_weights.py` 從同一份舊版 `htdemucs.onnx`（sha256 099b5be7…）取權重，不經 PyTorch：
按消費節點名取 initializer，卷積存成隱式 GEMM 矩陣，ConvTranspose 拆成 4 個相位矩陣，注意力的 1/8 並進 q，
頻率位置編碼按執行時的 token 順序重排；圖裡本來就是 fp16 的權重仍存 fp16（`--f16`，91838176 位元組，
sha256 27d5331a…），格式與 beat_this 的 WGSL 匯出相同（`packedWeights.cjs` 直接讀）。
執行時在 `src/services/analysis/htdemucsWgsl/`，與 beat_this 共用渲染程序 Worker 和 GPU device。

紅線（`build/htdemucs_wgsl/red_line.py`）：6 段，對 ORT CPU，每軌電平最差差值 0.0006 dB（門檻 0.01），f32 / f16 權重相同。
有 shader-f16 的裝置上 GEMM 用 f16 計算（`htdemucsWgsl/kernels.ts` 的 `GemmMode`）：幾乎無聲的段過不了這條紅線（0.018 dB，誤差在混音以下 58–77 dB），
按用途另驗：整首有鼓的歌，鼓點 386 個裡 385 個與 f32 同幀同類，強度差均值 0.0005。
M4 單段 GPU 時間 f32 141.7 ms / f16 128.0 ms，自動切片後 186 / 170 ms，單個 dispatch 最長 4.7 ms。只取鼓軌，給時計的鼓點（`../analysis/drumHits.ts`）；
automix 的人聲分離走 MNN CPU，讀的也是這個檔案（§2.7）。

### 2.7 MNN 照 `htdemucs-wgsl.bin` 手寫網路 —— 本儲存庫所做

照 beat_this 的做法（`native/folia-mnn/folia_beat_this.cpp`）：`native/folia-mnn/folia_htdemucs.cpp` 用 MNN 的
表示式介面把整個 htdemucs 寫出來，權重直接取 `htdemucs-wgsl.bin` 的張量（`electron/analysis/mnn.cjs`
`loadHtdemucs`，逐個張量讀檔案、只用一塊複用緩衝）。結構與 WGSL 版一一對應：STFT 兩級 64×64 DFT、
編碼器卷積 + GELU、DConv 仍是 `Folia::FoliaDConv`、transformer 通道在前（線性層寫成 1×1 卷積，注意力逐頭算）、
解碼器多相卷積、iSTFT overlap-add。建圖時卷積權重先寫進一個臨時檔案、按 MNN 的外接權重載入、載入完刪掉，
省掉記憶體裡那一份。

這份權重是 f16（圖裡原本就是 fp16 的那些），計算全程 fp32。紅線（6 段，對 ORT CPU，每軌電平差）：
drums 0.0008 / bass 0.0071 / other 0.0005 / vocals 0.0000 dB，都在 0.01 dB 以內；M4 4 執行緒每段 0.3–0.4 s，與 v3 相當。
記憶體（同一 6 段迴圈跑 30 段，Node 程序 RSS）：穩定在約 661 MB，v3 約 602 MB；載入後約 440 MB，v3 約 290 MB。
多出的約 60 MB 是這次換來兩個模型兩個檔案、安裝包內 133 MB、不用下載的代價。

## 3. 手術驗證

壞掉的圖不會當機，故 strict shape inference + ONNX checker 只是第一道門。真正的判據有三層：

**① 對參考實現逐軌比對**（真實音樂，非合成訊號）：

| stem | 相關係數 | 誤差 dB |
| --- | --- | --- |
| drums | 0.9905 | −17.2 |
| bass | 0.9827 | −14.6 |
| other | 0.9767 | −13.3 |
| vocals | 0.9662 | −11.7 |

**② 外部判據：四軌相加還原 mix。** 7.8 s 版 26.5 dB，3.9 s 版 **26.9 dB**（半長略優）。
此項關鍵在於它**不是手術自身定義的量**——手術做壞則無法還原出 mix。差異散佈於整個 30 秒而非
集中在段落接縫，說明並非手術留縫，而是上下文變短的正常代價。

**③ 盲聽。** 四對渲染過渡，每對含一條純 crossfade 對照，盲聽意見回饋「完全聽不出區別」。
段長類改動**必須過盲聽**：相關係數 0.97 既可能好聽也可能難聽，該數字本身無法區分。

---

## 4. 模型之外：執行時側的省法

當前做法：

| 做法 | 在哪 | 省了什麼 |
| --- | --- | --- |
| 外接權重 | `folia_htdemucs.cpp` 建圖後寫臨時檔案（原先是 `make_model.py` 的 `--saveExternalData`） | MNN 不再在記憶體裡多留一份權重 |
| `Memory_Low` + 釋放時把空閒記憶體還給系統 | `native/folia-mnn/folia_mnn.cpp` | 中間緩衝用完即還；`release()` 后物理占用回到几十 MB |
| automix 開著時常駐、關掉時在程序內釋放 | `host.cjs` / `worker.cjs` | 換歌之間不重新建圖；關掉功能即還記憶體，不殺程序 |
| 更正（PR #750 複審，2026-10-19）：上一行的常駐不再成立。htdemucs 每次分完閒置 1 分鐘就在程序內釋放，沒有 GPU 的機器也一樣；automix 開著時閒置的 worker 也會退出 | `worker.cjs` `STEMS_IDLE_MS` / `host.cjs` | 釋放讓 worker 的 rss 從 487 MB 降到 137 MB，代價是重新載入約 0.5 秒（實測 2 執行緒 516 ms、3 執行緒 500 ms）；關掉功能照舊立即在程序內釋放 |
| htdemucs 4 執行緒 | `threads.cjs` `HTDEMUCS_THREADS` | 與上一版 Python 執行器相同，留出核給播放和渲染 |
| `folia_mnn_prefer_fast_cores()` | `folia_mnn.cpp`，worker 啟動時呼叫 | 上一版 `prefer_fast_cores()` 的移植：Windows 最小化后不被挪到能效核（12.7s → 28.1s 那條） |
| beat_this 走 GPU，CPU 只給 automix | `../analysis/beatThis.ts` `cpuFallback` | CPU 每塊 0.4–0.7 s，GPU 約 0.06 s；只有提前幾分鐘分析的 automix 等得起 |

以下是上一版（onnxruntime + Python）的做法，留作來歷。完整診斷見
[`docs/automix-memory-optimization.md`](../../../docs/automix-memory-optimization.md)。

| 做法 | 在哪 | 省了什麼 |
| --- | --- | --- |
| `enable_mem_reuse = False` | `htdemucs_runner.py` | **2543 MB → 790 MB**，輸出逐位元一致。這一個開關是整個 Python 旁掛進程存在的唯一理由 |
| `enable_cpu_mem_arena = False` | 同上 | 分配器競技場單獨就值 ~5GB 峰值 |
| `intra_op_num_threads = 4` | 同上 | 典型機器的四分之一，留出核給播放和渲染 |
| 單會話跑完整窗 | 同上 | 每段開新會話實測**更差**（1288MB / 49s，過載權重 7 次 + 新舊會話瞬時疊加）。持久會話既最省又最快 |
| 程序退出即還記憶體 | `sidecar.cjs` | 無需 idle 計時器 `release()`——分離完程序即退出，每個位元組都歸還 |
| `prefer_fast_cores()` | `htdemucs_runner.py` | Windows 把最小化後的後臺程序排程到能效核，同一視窗 12.7s → 28.1s。軟偏好不硬繫結，非混合架構自動 no-op |
| beat_this 走 WebGPU / htdemucs 走 CPU | `worker.cjs` 的 `PROVIDERS` | **按用途分而非按速度分**：GPU 兩個都更快，但分離撞視覺化器換歌場景、也撞「一邊聽歌一邊打遊戲」，而它有分鐘級提前量；beat_this 有截止期，遲到的網格等於沒有網格 |

**為何必須用 Python。** `enable_mem_reuse` 是 ORT 內部 C++ 結構體的一個 bool，只有 Python
pybind 直接繫結它——onnxruntime-node 無此欄位、`extra` 配置口子僅對 WASM 開放、C API 也無
setter；自編 C++ 二進位制會撞同一堵牆。因此 app 額外下載一個裁剪版 CPython
（35–61 MB，隨平臺，見清單 `runtime` 條目），僅為撥動這一個開關。

---

## 5. 快取側的壓縮

分離結果本身也經過壓縮（`stems.ts`）：

- **只分離視窗，不分離整首。** 四分鐘整首分離約需一分鐘 CPU + 三分之一 GB；尾部 30 秒約十秒 +
  21MB。視窗長度 `STEM_WINDOW_SEC = 30` 由規劃器可要求的最大重疊（25s）鎖定，
  **不可為省記憶體縮短**——蓋不住重疊的視窗會使整個手法退回主交叉淡入。
- **Int16 儲存 + 峰值除數。** 四軌立體聲按 Int16 儲存，另存峰值除數（`peakOf`/`toPcm`），
  單視窗從 42MB 降到 21MB。峰值除數保證過沖軌（`other` 由四路相減得出，會過沖）不被削平——
  削平最響取樣即一聲咔噠。
- **最多 4 個視窗**（`MAX_WINDOWS`）。足夠容納「即將使用的一對 + 剛用完的一對」，故上一首 /
  回聽免分離；再往前則淘汰，順序由 `wanted` 集合 + `pickStemVictim` 決定。
- **`other` 由相減得出**，故四軌相加**精确**等于原曲（−400 dB）。這不是圖省事，而是使
  「整軌 → 四軌」切換在單位增益下成為真正的 no-op。

---

## 6. 改模型檔案時要動什麼

1. 重新生成（需一個裝有 `onnx`、`numpy` 的 Python，以及從固定 MNN 原始碼編出的 `MNNConvert`）。輸出逐次執行位元組一致。
   ```
   python build/htdemucs_mnn/make_model.py htdemucs.onnx models/htdemucs-v3.mnn --mnnconvert <MNNConvert>
   python build/beat_this_wgsl/export_weights.py beat_this-final0.ckpt models/beat_this-wgsl.bin --f16
   ```
   改了 `make_model.py` 或 `native/folia-mnn` 的算子，就要重跑 §2.5 的紅線。
2. 更新 `shared/modelManifest.json` 中該條目的 `bytes` 與 `sha256`。**雜湊是此清單的重點。**
   被截斷或被映象替換的 ONNX 不會顯式失敗——它會載入成功，然後自信地給出錯誤答案。
3. 重新上傳到三條映象（hf-mirror → hf → github，外加兩個網盤兜底）。
4. 程式碼側通常無需改動：段長經 `segment_of()` 自動跟隨。若改動取樣率或軌序，則屬契約變更，
   須同步 `electron/analysis/htdemucs.cjs` 的 `SOURCES`/`RETURNED`。

---

## 7. 還沒做的（掛賬）

- **beat_this 切 CPU 開關**——面向「打遊戲要求零顯示卡佔用」的使用者。當前佔 ~580MB 視訊記憶體 / 22%
  利用率 / 亞秒延遲，對遊戲近乎無感，故非必需。
- **再縮一檔段長**——3.9s 已低于 500MB，再縮收益遞減且上下文繼續變短，需新一輪盲聽方可確定。
- **遷移到 MNN、拿掉 Python 執行時**——**已完成（§2.5）**，以下是當時的理由，留作來歷。
  Python 程序只為 onnxruntime 一個開關存在（`enable_mem_reuse`，見 `htdemucs_runner.py` 頂部），
  代價是一份按平臺分發的 35–60 MB 執行時、「模型在但執行時缺」這一類狀態，以及被 onnxruntime 的
  wheel 支援面牽著走（Intel Mac 就是這麼丟的，靠 ⑤ 才補回來）。在 onnxruntime 裡提速要寫自定義運算元：
  按它的 C API 寫、按「平臺 × ORT 版本」各編一個動態庫再註冊進去，做運算元融合則要從原始碼編 ORT 本身——
  執行時建置從「只下現成 wheel」變成要編原生程式碼。MNN 的自定義運算元同樣要按平臺編，區別在於 MNN 本就以
  原生庫編進 app，運算元隨之一起編，不額外多一條建置。MNN 原型（在儲存庫外驗證，M4，30 s）：fp16 2.3 s
  （本儲存庫現為 4.2 s，fp32）；同為 2 執行緒時 CPU 時間約為 ORT 的 40%（4.7 vs 11.4 核·秒）——精度
  不同（fp16 對 fp32），且只在有 SME 的 M4 上測過，其他 CPU 待測。無需單獨下載執行時；
  自寫運算元有 NEON / SSE2 / AVX2 三套實現，x86 可用。待補：Windows / Linux 真機、Intel Mac 真機、
  模型改為 fp16 儲存（當前 fp32 190 MB）、接入 app 與 CI。
- **int8 權重**——已排除。僅省權重體積、不減啟用；上游自述 fp16 權重執行時記憶體不變，可作佐證。

> 紀律：每項單獨複測記憶體 + 盲聽，**一次只加一項、單獨衡量增益**，否則無法歸因。
