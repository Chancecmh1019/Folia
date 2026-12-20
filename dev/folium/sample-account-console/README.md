# 帳號與訊息樣例（sample-account-console）

需要 Folium 1.7（桌面版）。在模組設定里加一個金鑰欄位，在首頁加一個「帳號與訊息」頁面：顯示金鑰有沒有填（client 和
main 入口各讀一次，不顯示值）、main 入口推來的訊息、當前音源的登入狀態，以及用實驗介面 `platform.raw` 讀到的網易雲聽歌排行。
另有一條可以綁到系統級全域性快捷鍵的命令「讓 main 入口回一聲」（`globalShortcut`）。

許可權：`platform.netease.read`（`platform.raw` 讀網易雲的只讀介面）。實驗介面：`platform.raw`（清單裡不選用它就宣告
`platform.*` 許可權，清單校驗不通過）。金鑰欄位、`rpc.send` / `rpc.on`、`folium.account`、命令的 `globalShortcut` 都不需要許可權。

聽歌排行要在 Folia 裡登入網易雲；不登入也能看其餘三張卡片，聽歌排行那張會顯示「沒有登入這個平臺」（`not-signed-in`）。

## 安裝

這個目錄**沒有簽名**，開發版也**不會自動掃描** `dev/folium/`，需要手動安裝（裝好後在模組面板裡顯示為「未驗證」）：

- **打 zip 拖進去**：把整個目錄打成 zip，拖到模組面板上。`mod.json` 在 zip 裡唯一的頂層資料夾裡也可以：

  ```powershell
  Compress-Archive -Path dev/folium/sample-account-console -DestinationPath sample-account-console.zip
  ```

- **複製到使用者模組目錄**：模組面板右上角「開啟模組目錄」，把 `sample-account-console` 目錄複製進去，再點「過載」。
- 開發時也可以臨時複製到儲存庫的 `mods/` 下，享受開發目錄「改了檔案不用重新確認」的豁免；但不要提交到那裡：`mods/` 裡的模組必須帶官方簽名，
  `test/unit/mod-system/sampleMods.test.ts` 會失敗。

然後在模組面板裡啟用「帳號與訊息（樣例）」並確認。確認視窗會多一行「以您的帳號讀取平臺資料（實驗介面 platform.raw）：netease」，
模組面板展開這一行時也有同樣意思的一句。

## 試用

1. 在 Grid 或 Bravais 首頁的導航裡選「帳號與訊息」，或在命令面板裡執行「開啟帳號與訊息」。
2. **金鑰欄位**：在模組面板展開這個模組，設定裡有「示範 API 金鑰」（密碼框）和「聽歌排行的範圍」。填一段文字儲存：
   - 設定裡只顯示「已設定」和「清除」，儲存過的值不再顯示；
   - 頁面的「client 讀到」「main 入口讀到」都變成「已設定」。前者是 `folium.secrets.subscribe` 收到 key 后 `has` 的結果，
     后者是 main 入口的 `api.secrets.subscribe` 收到 key 后 `get` 一次、再用 `secretStatus` 訊息告訴頁面的結果；
   - 「settings.get() 裡的鍵」只有 `range`：`secret` 欄位的值不在設定值裡，也不進視覺配置的匯出和匯出視窗；
   - 頁面上的「清除金鑰」調 `folium.secrets.set('apiKey', null)`，設定裡隨之變成「未設定」。

   每次啟動 Folia，main 入口都比 client 先啟動，宿主那時還不知道 `apiKey` 是金鑰欄位：沒填過的 `apiKey` 讀出來是 `null`，
   開發者日誌裡那一行寫「secret field unset」；填過的照常讀到，寫「secret field set」。
3. **main 入口的消息**：「來自 main 入口的消息」每 15 秒多一條 `heartbeat`。點「讓 main 入口回一條訊息」：client 調
   `rpc.call('ping')`，main 入口在處理函數里 `api.rpc.send('pong', …)`。訊息不排隊：頁面關著時收到的照樣記下（監聽屬於模組，不屬於頁面），
   模組過載之後 client 先 `rpc.on` 再 `rpc.call('status')` 取一次 main 入口的狀態。
4. **登入狀態**：卡片顯示宿主當前選中的線上音源（`folium.account.getState()`）：暱稱、頭像、`accountKey` 的前 8 位。
   在宿主裡退出、登入或換號，卡片跟著變，並寫下最近一次 `account.changed` 的時間。只改暱稱或頭像不發這個事件。
5. **聽歌排行**：卡片寫著宿主釘住的後端庫名和版本（`describe`）。點「讀取」：`request('netease', 'user_record', { type })`，
   列出前 10 首和播放次數。`uid` 不用給，宿主填當前帳號的 id，模組拿不到它。排行記在讀的那個帳號的 `accountKey` 下，
   換號時（`account.changed` 帶來新的 `accountKey`）丟掉，在設定裡改範圍時也丟掉，再點「讀取」重新讀。
   失敗時顯示錯誤碼對應的說明（`not-signed-in`、`rate-limited`、`account-changed` 等）。平臺用別的 `code` 拒絕時（登入失效和限流之外）
   不算失敗，回答原樣作為原始 JSON 交回來，頁面顯示其中的 `code`。

   回答是平台的原始 JSON，跟著宿主釘住的後端庫變，不承諾穩定；頁面按欄位逐個讀，讀不到就當沒有。

6. **系統級全域性快捷鍵**：開啟「設定 → 快捷操作 → 全域性快捷鍵」，在某個槽位的命令下拉框裡，播放命令後面有
   「帳號與訊息（樣例） · 讓 main 入口回一聲」。選它，再給這個槽位按下組合鍵（自己選修飾鍵，一般要兩個以上，比如預設的 Ctrl+Alt+Shift）。
   把 Folia 切到後臺，按那個組合鍵：應用裡彈出「main 入口已回 pong」的提示，頁面的「來自 main 入口的訊息」多一條 `pong`。
   - 在模組面板停用這個模組：那一行寫「模組未啟用。啟用後這個鍵會自動恢復」，鍵鬆開、按了沒反應，繫結不丟；重新啟用後鍵自動回來。
   - 這條命令沒有引數，宿主才會列出它；`run` 拿到的 `values` 是空物件，結果不顯示，所以命令自己 `folium.ui.toast`。
     main 入口沒在執行時 `rpc.call` 會失敗，失敗記進模組面板裡這個模組的故障記錄，不彈窗。
   - 原生 Wayland 下設定頁只有「註冊到桌面環境」那一個按鈕，不列模組命令。

## 演示了哪些 1.7 接口

| 接口 | 在哪 |
| --- | --- |
| 設定欄位 `type: 'secret'` | `client.mjs` 的 `activate`：設定區塊裡的 `apiKey`，旁邊是普通的 `range` |
| `folium.secrets.has` / `set` / `subscribe` | `createDesk`、「清除金鑰」按鈕 |
| `api.secrets.get` / `subscribe` | `index.cjs` 的 `readSecretStatus`：activate 里（client 登記之前）讀一次，之後跟著變化讀 |
| `api.rpc.send` | `index.cjs`：定時的 `heartbeat`，`ping` 處理函數里的 `pong`，金鑰變化後的 `secretStatus` |
| `folium.rpc.on` | `createDesk`：先登記三個監聽，再 `rpc.call('status')` 取一次狀態 |
| `folium.account.getState()` | 「登入狀態」卡片，每次重畫都讀（宿主換了選中的音源不發事件） |
| `account.changed` | `createDesk`：重畫，換號時丟掉舊帳號的排行 |
| `experimental['platform.raw']` 的 `describe` / `request` | 「聽歌排行」卡片；`signal` 在換號、改範圍、再次讀取和模組停止時中止舊請求 |
| 命令的 `globalShortcut: true` | `client.mjs` 的 `activate`：`ping` 命令，沒有引數，`run` 里 `rpc.call('ping')` 后 `folium.ui.toast` |

`test/unit/mod-system/devFoliumSamples.test.ts` 校驗清單，用真實的 `createModApi`（替身金鑰儲存）跑 main 入口，
並在 jsdom 裡用一個替身 `folium` 跑 client 頁面。
