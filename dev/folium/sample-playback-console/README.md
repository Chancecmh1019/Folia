# 播放控制台樣例（sample-playback-console）

寫給 Folium 1.5（桌面版）。在首頁加一個「播放控制台」頁面：調音量、靜音和迴圈模式，分頁瀏覽並點播播放佇列，
列出最近放不了的歌；main 入口把這些失敗記錄追加寫進模組自己的資料目錄。Folium 1.7 起還有「把佇列倒過來」（`playback.replaceQueue`）。

許可權：`playback.control`（設音量、靜音、迴圈模式，點播佇列）、`playback.queue`（1.7，整表替換佇列）、`filesystem.data`（main 入口的 `api.storage.paths`）。
不用實驗介面，不需要帳號或網路。清單聲明瞭 1.7 的 `playback.queue`，所以要 Folium 1.7 的宿主：1.6 不認識這個許可權，會整份拒絕這份清單。

## 安裝

這個目錄**沒有簽名**，開發版也**不會自動掃描** `dev/folium/`，需要手動安裝（裝好後在模組面板裡顯示為「未驗證」）：

- **打 zip 拖進去**：把整個目錄打成 zip，拖到模組面板上。`mod.json` 在 zip 裡唯一的頂層資料夾裡也可以：

  ```powershell
  Compress-Archive -Path dev/folium/sample-playback-console -DestinationPath sample-playback-console.zip
  ```

- **複製到使用者模組目錄**：模組面板右上角「開啟模組目錄」，把 `sample-playback-console` 目錄複製進去，再點「過載」。
- 開發時也可以臨時複製到儲存庫的 `mods/` 下，享受開發目錄「改了檔案不用重新確認」的豁免；但不要提交到那裡：`mods/` 裡的模組必須帶官方簽名，
  `test/unit/mod-system/sampleMods.test.ts` 會失敗。

然後在模組面板裡啟用「播放控制台（樣例）」並確認。

## 試用

1. 在 Grid 或 Bravais 首頁的導航裡選「播放控制台」，或在命令面板裡執行「開啟播放控制台」。
2. 拖動音量滑塊、點「靜音」、切換迴圈模式；再用宿主自己的音量面板或迴圈按鈕改一下，頁面跟著變（`playback.volumeChanged` / `loopModeChanged`）。
   鬆手時才呼叫一次 `setVolume`：宿主每次呼叫都會儲存。
3. 播放佇列每頁 50 首，開啟時以正在播放的歌為中心；「上一頁」「下一頁」翻頁，「回到當前」重新居中。點一首就播放它。
   佇列在這期間變了（打亂、入隊、切到私人 FM）時頁面自動重新整理（`playback.queueChanged`）；如果點的那一刻那個位置已經換了歌，
   `playQueueItem` 帶著 `ref` 會拒絕，頁面提示並重新整理。私人 FM 下照常點播；外部 Stage 播放時列表只能看，不能點。
4. 放一首當前帳號放不了的歌（例如需要會員的），「最近無法播放」裡會多一條，寫明原因、階段，以及宿主是否在倒計時跳過。
   記錄同時追加到 `<userData>/mods-data/sample-playback-console/files/failures.log`（每行一個 JSON，超過 256 KB 時換到 `failures.1.log`）。
5. 在模組面板展開這個模組，能看到「資料」「快取」的佔用。點「清空快取」會刪掉 `mods-cache/sample-playback-console/recent-failures.json`；
   下次記錄失敗或過載模組時，main 入口從日誌重建它。頁面上已經顯示的記錄不受影響。
6. （1.7）點「把佇列倒過來」：頁面在同一個 `version` 下按 500 首一頁讀完整個佇列（超過 5,000 首就提示太長），倒序後用
   `replaceQueue(songs, { expectedVersion })` 一次換上去。正在放的歌接著放，私人 FM 會結束；宿主的提示條寫明是這個模組換的，點「撤銷」或在
   命令面板裡執行「撤銷模組替換的佇列」能換回來。佇列卡片裡顯示「這是本模組的替換」，靠的是 `queueChanged` 的 `byThisMod`。
   被拒絕時按原因處理：`stale-version` 提示「佇列剛變過，已重新整理」並重讀；`transition`（automix 過渡中）等 `queueChanged` 再試，過渡中途也會來
   `queueChanged`（下一首落進佇列），那時再試又被拒 `transition` 就接著等，直到過渡結束；`stage`（外部 Stage 播放）等到 `getQueue().kind`
   不再是 `stage` 的那個 `queueChanged` 再試；`rate-limited` 等 `retryAfterMs` 再試一次；`stale-ref` 重新讀一遍佇列再來。過渡中點一下可以看到它在
   過渡結束後自動完成。

## 演示了哪些接口

| 接口 | 在哪 |
| --- | --- |
| `registries.homeTabs`、`ui.openHomeTab` | `client.mjs` 的 `activate`：註冊頁面和開啟它的命令 |
| `playback.getVolume` / `setVolume` / `setMuted` | 音量卡片 |
| `playback.getLoopMode` / `setLoopMode` | 迴圈模式卡片 |
| `playback.getQueue({ offset, limit })` | 佇列分頁；不傳 `offset` 時以當前歌曲為中心 |
| `playback.playQueueItem(index, ref)` | 點佇列裡的一首 |
| `playback.volumeChanged` / `loopModeChanged` / `queueChanged` / `failed` | 頁面掛載時訂閱、解除安裝時取消 |
| `playback.failed` 的 `priority: 'high'` 處理器 | `createFailureLog`：模組活著就記錄，頁面關著也記；`willAutoSkip` 只是事件發出那一刻宿主的打算 |
| `api.storage.paths.data` | `index.cjs`：追加寫 `failures.log` |
| `api.storage.paths.cache` | `index.cjs`：最多 30 條的 `recent-failures.json`，清空後從日誌重建 |
| `folium.rpc` / `api.rpc.handle` | `recordFailure`、`recentFailures` |
| `playback.replaceQueue(songs, { expectedVersion })`（1.7） | 「把佇列倒過來」：`readWholeQueue` 按同一個 `version` 翻頁讀完，`reverseQueue` 按拒絕原因重試 |
| `playback.queueChanged` 的 `version` / `byThisMod`（1.7） | 佇列卡片裡的「這是本模組的替換」；被 `transition` / `stage` 拒絕時等事件再試，原因還在就接著等 |

`test/unit/mod-system/devFoliumSamples.test.ts` 校驗清單，用真實的 `createModApi` 跑 main 入口（追加、快取、清空後重建），
並在 jsdom 裡用一個替身 `folium` 跑 client 頁面。
