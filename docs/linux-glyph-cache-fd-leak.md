# Linux 下長時間播放後歌詞動畫卡死 — 字形快取 fd 泄漏

> 狀態（2026-09-26）：已定位、已修復。修復掛在實驗室開關「修復 Linux 歌詞動畫卡死」（`utils/glowBlurQuantize.ts`，
> 儲存鍵 `visualizer_glow_blur_quantize`）上，Linux 預設開啟，其它平臺預設關閉。調查過程和全部實測資料不在儲存庫裡。

## 1. 現象

Linux 上播放約 30–40 分鐘後，歌詞動畫定格，畫面不再更新（音訊照常）。renderer 與 GPU 程序的 fd 數隨播放線性增長，
約 0.4–0.9 fd/s；增量全部是 `/dev/shm/.org.chromium.Chromium.*`，每個 4 KiB，並各帶一條記憶體對映。renderer 的
fd 軟上限是 1024，耗盡後共享記憶體分配失敗，合成器停止出幀。Windows / macOS 同樣在漲，只是沒有這麼低的上限，
代价是每天几 MB。

排查時看 除錯 > 記憶體監視器：Linux 上會畫出 renderer / GPU 程序 fd 數的曲線，按程序表裡也有 fd 列。
播放時兩條曲線持續上升，就是這個問題。

## 2. 原因

Chromium（GPU 光柵化）按 strike 快取字形，strike 的 key 包含字型、字號、裝置縮放和 mask filter（帶模糊的陰影
就是一個 mask filter，其 sigma 在裝置空間裡計）。每個新 strike 在 renderer 裡拿一個 discardable handle，handle
按 4 KiB 一塊的共享記憶體分配，塊不歸還。所以只要動畫每幀給出一個新的組合——模糊半徑在變，或者裝置字號在變——
就不斷新建 strike，大約每一千個新組合多一個 fd。

在本專案裡觸發它的寫法：

| 寫法 | 出處 |
|---|---|
| framer-motion 把 `text-shadow` 從 `none` 插值到 `0 0 20px c`（半徑逐幀變化） | classic、partita 的逐字發光 |
| 逐字 `text-shadow`（半徑取整也不行）疊加逐幀變化的 `scale()` | claddagh |
| 固定 40px `text-shadow`，但外層逐幀改 `scale()` 且不是合成層（每幀按新尺寸重畫） | cadenza 疊加詞 |
| canvas `shadowBlur` 跟隨音訊 / 進度連續變化 | fume、cadenza、claddagh 的 canvas 發光 |

以下寫法不觸發：半徑固定只動顏色 alpha；`steps()` 這類只取有限個值的半徑動畫；`filter: drop-shadow()` / `blur()`
（合成器或圖層濾鏡，不經過字形快取）；合成層上由合成器執行的 transform 動畫。

升級 Electron（44.4.5）或換到上游 Chromium 152 都一樣，屬於 Chromium 本身的行為。

## 3. 修復

開關開啟時：

- **classic、partita**（`visualizer/wordGlow.ts`）：逐字發光改為發光層把字形畫成高亮色，再加兩層
  `filter: drop-shadow()`，半徑可以連續動畫。半徑和 alpha 按畫素差擬合原來的 `text-shadow`（半徑 × 0.4，內層
  alpha 0.7）。`passed` 變體必須顯式保留 `color`：framer 會把新變體沒寫的鍵立刻重置成 `initial` 的 transparent，
  字形透明就沒有陰影可投。
- **claddagh**：逐字發光改成 filter 鏈 `drop-shadow(...) blur(...)`（先投影再模糊，與原來的繪製順序一致）。單層
  取 text-shadow 半徑 × 0.5；副歌三層取 × 0.4、中間層 alpha × 0.2（鏈式 drop-shadow 會互相疊加）。字形本身帶
  alpha，drop-shadow 會再乘一次，所以陰影顏色只帶 `shadowFade`。
- **cadenza**：疊加詞外層加 `will-change: transform`，提升為合成層，柵格化縮放不再逐幀變化。這一項後來改為所有平臺
  都開啟、不再跟隨開關：它不改變外觀（與非合成層逐畫素對比只有字形邊緣抗鋸齒的差別），在 120 Hz 的 Mac 上還讓
  光柵化執行緒從約 150 ms/s 降到約 50 ms/s。
- **canvas 模糊半徑**取整到整數畫素（`quantizeShadowBlur`）。
- **fume**：
  - 當前行的文字發光改用 `ctx.filter = drop-shadow(shadowBlur / 2)`（`setCanvasTextGlow`；canvas 的 shadowBlur
    是兩個 sigma，drop-shadow 是一個，二者都不隨 CTM 縮放），並用 `fillGlowText` 把繪製 clip 到文字附近——canvas
    濾鏡按 clip 大小開圖層，不 clip 時整行發光每幀對整張畫布做濾鏡，會從 120 掉到約 90 fps。
  - 當前行原本在連續縮放的相機變換下 `fillText`，只改發光仍殘餘約 0.06 fd/s。現在由原來的繪製程式碼畫進離屏 canvas
    （`fume/fumeLiveRaster.ts`）：只畫螢幕內部分，柵格化縮放取當前裝置縮放之上的最近一檔（每倍頻程 48 檔），再
    `drawImage` 到舞臺上，縮小不到 1.5%。相機仍然連續，只有紋理的畫素密度分檔。直接把相機縮放取整（1/32、1/64）
    也不洩漏，但鏡頭會明顯跳動。
  - 靜態塊快照 15 秒未用即釋放（不受開關控制）。

  曾用 Pixi 重寫 fume 的渲染層做對比：同樣不洩漏，但比 canvas 版多約 85 MiB 視訊記憶體（i915 DRM），renderer 主執行緒
  只少 4 個百分點、GPU 程序多 10 個百分點，因此沒有采用。

預設只在 Linux 開啟：drop-shadow 的外觀與原來非常接近但不完全相同，而其它平臺上這個洩漏的代價很小。

不改變任何視覺效果的另一條路是提高上限：systemd 的 `DefaultLimitNOFILE`（使用者會話的 FD 軟上限）和
`vm.max_map_count`（每個洩漏的 fd 還帶一條記憶體對映，很多發行版預設 65530，約 30 小時耗盡）。洩漏仍在繼續，
只是遠到用不完。面向使用者的步驟在文件站的「Chromium FD 耗盡問題」（`guide/chromium-fd-exhaustion`），
實驗室開關的說明連結到那裡。

## 4. 實測（renderer fd/s，monet 背景，120 fps，每項 180 秒）

| 模式 | 修復前 / 開關關閉 | 開關開啟 |
|---|---|---|
| classic | 0.835 / 0.925 | -0.003 |
| partita | 0.802 | -0.009 |
| cadenza | 0.129 / 0.111 | 0.002 |
| claddagh | 0.558 | -0.003 |
| fume | 0.575 / 0.609 | -0.001 |

fume 開關開啟後，renderer 主執行緒 CPU 從約 55% 降到約 32%（單核百分比）：原來每幀都要為新尺寸生成帶陰影的
字形遮罩，檔位制下字形尺寸有限、快取可以複用；這部分工作換到了 GPU 程序（多約 20 個百分點）。與改動前相比視訊記憶體
少約 22 MiB，renderer PSS 多約 25 MiB。

## 5. 寫新動畫時

- 不要逐幀改變文字陰影的模糊半徑（`text-shadow`、canvas `shadowBlur`）。要"擴散"效果用 `filter: drop-shadow()`，
  或者讓半徑只取有限幾個值。
- 不要讓帶陰影的文字按連續變化的裝置尺寸重新柵格化：DOM 上逐幀改 `scale()` 的文字要麼是合成層（`will-change:
  transform`），要麼不帶 `text-shadow`；canvas 上不要在連續變化的縮放下畫字，先按有限檔位柵格化（參照
  `fumeLiveRaster`）。
- 新的緩解手段掛到同一個開關上（`isGlowBlurQuantized()`），關閉時保持原樣。
- 驗證：Linux 上開啟記憶體監視器，播放幾分鐘，renderer / GPU 程序的 fd 曲線應當是平的。
