# 假平臺網路（`test/manual/fakeSourceNetwork/`）

桌面實測時把一家音源的網路換成假應答，模組本身原樣跑。Folium 2.0 S5 遷波點時做的，後面八家照著加一張路由表就能用。

**它證明的是管道**（模組註冊、`folium.rpc`、`api.legacy.store` / `api.seal`、`api.net`、`api.media` 的跨域規則、登入視窗、曲庫、播放器），**證明不了真實介面的相容性**：假應答的形狀照上游庫讀的欄位拼，上游或平臺變了它照樣通過。真實介面仍要在能直連平臺的網路下實測。

| 文件 | 是什麼 |
| --- | --- |
| `fakeSourceNetwork.mjs` | 入口：本機 HTTP 代理（只接路由表裡的域名，在本機終止 TLS）、PAC、控制介面、請求日誌，寫出 `install.js` / `uninstall.js` |
| `fakeMedia.mjs` | 路由表共用的媒體：單色 PNG、自己生成的 WAV 音調、按 Range 分段 |
| `bodian.mjs` | 波點的路由表（依據見檔案頭） |
| `fnmusic.mjs` | 飛牛的路由表（依據見檔案頭）。`direct`：伺服器地址是使用者填的、main 入口用 Node 的 http 直連，所以假服務就是伺服器本身，登入表單填 `http://127.0.0.1:<連接埠>`（密碼 `folia-fake`），不用裝 `install.js`；控制接口 `state`、`expire`（讓 token 失效）。FN Connect 中繼要改 DNS，這裡不測 |
| `lxmusic.mjs`、`lxmusic/` | 洛雪音源的路由表和兩個指令碼樣例（依據與用法見檔案頭）。曲庫的假應答走 `install.js`（酷我的公開介面）；指令碼的請求和音訊是 `direct`，假服務必須起在 39877 埠，桌面要帶環境變數 `FOLIA_LXMUSIC_DEV_ALLOW=127.0.0.1:39877` 啟動。`lxmusic/fake-source.js` 是自己寫的假指令碼（能搜到並放出假歌），`lxmusic/malicious-source.js` 是惡意指令碼樣例（摸宿主、連本機與內網，結果看控制介面 `state`，其中 `secretHits` 應為空）。匯入指令碼的檔案選擇框用 `main-eval` 換掉 `electron.dialog.showOpenDialog` |

## 用法

1. 起假網路（後臺）。證書用 openssl 現做（Git Bash 自帶），產物預設在系統臨時目錄 `folia-fake-<平台>/`：

   ```bash
   node test/manual/fakeSourceNetwork/fakeSourceNetwork.mjs bodian --port 39871 --out <scratchpad>/fake-bodian
   ```

2. 起桌面（`skills/run-desktop`，**帶 `--keep-profile`**，不帶會刪 `test-results/run-desktop/userdata`）：

   ```bash
   node skills/run-desktop/driver.mjs serve --keep-profile
   ```

3. 裝到預設會話上（回答裡 `proxy` 應是 `PROXY 127.0.0.1:<連接埠>`，`direct` 是 `DIRECT`）：

   ```bash
   node skills/run-desktop/driver.mjs main-eval "$(cat <scratchpad>/fake-bodian/install.js)"
   ```

4. 測。每個到了假服務的請求都在 `<out>/requests.jsonl` 里（含 `uid` / `token` 請求頭），用它確認請求真的換過來了。控制：`curl http://127.0.0.1:<連接埠>/__control/scan`（波點：手機掃碼並確認）、`/__control/state`（波點：紅心與自建歌單的當前內容）。
5. 收尾：`main-eval "$(cat <out>/uninstall.js)"`，`driver.mjs quit`，停掉假網路的 node 程序。

## 注意

- 只換 **Electron 預設會話**（`session.defaultSession` 的 PAC 和證書校驗）：主程序裡 `api.net.fetch` / `api.net.request` 不帶 `session`、窗口里的 fetch 與 `<audio>` 都在預設會話上。音源用 `api.net.session(name)` 的命名分割槽時，要在 `install.js` 裡對那個分割槽再裝一遍（還沒做，ytm、spotify 遷的時候加）。
- 證書校驗只對路由表裡的域名、並且簽發者是這張證書（CN `folia-fake-source-network`）時放行，別的一律照 Chromium 自己的結果；這會**替換**預設會話已有的 `setCertificateVerifyProc`（主程序現在沒有設，酷狗那條證書例外走的是 `app.on('certificate-error')`，不受影響）。
- `install.js` 之前發出的請求走的是真網路（例如啟動時的帳號讀取）。要從一開始就假，先 `main-eval` 裝好再 `reload`。
- 不改任何啟動引數；絕不要給 Electron 加 `--ignore-gpu-blocklist`。
- 這個目錄不在單測的收集範圍（`test/unit/**`）裡，也不進打包。

## 加一家

寫 `<平台>.mjs`，預設匯出 `{ hosts, createState(), handle({ host, url, method, headers, body, state }), control?, direct? }`（`direct: true`：平臺的地址由使用者填、請求不走 Chromium 的代理時，代理埠上除 PAC 和控制以外的普通請求都交給 `handle`，假服務就是伺服器本身）：`handle` 回 `{ status?, headers?, body }`（`body` 是物件就按 JSON 回，`Buffer` 原樣回），不認的回 `null`（404）。形狀的依據寫在檔案頭（上游庫讀哪些路徑和欄位、單測裡的樣本），不憑空編。
