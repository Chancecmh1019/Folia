# Stage API 示例

## Bili Live Song Demo
您可以在 `test/manual/bili-livesong/main.py` 中找到一個使用 Stage 搜尋和點播介面的[示例程序](https://github.com/chthollyphile/folia-major/tree/main/test/manual/bili-livesong)，展示瞭如何監聽 B 站直播間的彈幕，並將符合條件的點歌請求傳送到本地播放器介面。

## Stage 聯調客戶端

如果您已經在桌面端開啟了 Stage Mode，可以使用儲存庫內建的本地 Stage API 文件頁向 Folia 推送完整歌詞物件、推送媒體會話，或者從外部程式觸發搜尋與點歌。

1. 在 Folia 設定中開啟 Stage Mode，並複製 Bearer token
2. 執行：

```bash
npm run stage:client
```

3. 頁面開啟後填寫：

- Stage 地址，預設 `http://127.0.0.1:32107`
- Bearer token
- 需要推送的歌詞、媒體或搜尋關鍵詞

當前頁面採用“文件優先”的資訊架構：

- 左側目錄按 endpoint 導航
- 每個介面同時展示用途、鑑權、欄位說明、cURL 示例
- 右側同屏顯示最終請求預覽和實際響應
- `POST /stage/player/play` 通過搜尋結果按鈕聯動觸發，便於模擬真實對接流程

需要對接外部程式時，請參考 [Stage API 請求與響應 Schema](./API_SCHEMA.md)，其中按介面列出了請求引數、響應引數、欄位型別和主要錯誤條件。

Stage API 當前介面清單：

- `GET /stage/health`
- `GET /stage/status`
- `POST /stage/lyrics`
- `POST /stage/lyrics/clock`
- `POST /stage/session`
- `POST /stage/player/search`
- `POST /stage/player/play`
- `GET /stage/player/status`
- `GET /stage/player/time`
- `POST /stage/player/control`
- `GET /stage/player/queue`
- `POST /stage/player/queue`
- `WS /stage/player/ws`
- `DELETE /stage/state`

如果上傳的是音訊檔案，Folia 還會嘗試直接讀取檔案內嵌歌詞、封面和歌曲 metadata。歌詞仍然是可選的；如果提供了歌詞，Stage 會複用 Folia 自己的解析鏈來嘗試解析，失敗時會降級成無歌詞播放。
`Lyrics format` 可以保持 `auto-detect`，或者顯式指定 `lrc`、`enhanced-lrc`、`vtt`、`yrc`。
`POST /stage/player/play` 預設會立即播放指定歌曲；如果傳入 `appendToQueue: true`，則會把歌曲追加到 Folia 主播放器佇列，而不會打斷當前播放。舊 `/stage/play` 暫時保留相容。

## 介面說明

- `GET /stage/health`
  用于返回 Stage 服務自身是否可用，適合做最輕量的連通性探測，不依賴播放器當前狀態。

- `GET /stage/status`
  用於返回當前 Stage 輸入狀態，也就是外部推送到 Folia 的歌詞或媒體 session。響應會帶 `domain: "stage-input"` 和 `direction: "outside-in"`。

- `POST /stage/lyrics`
  用於寫入一份 parser-compatible 的歌詞載荷，讓 Folia 按自身歌詞解析連結管並更新當前 Stage 歌詞狀態。

  注意這個介面的功能相當於直接播放一個無音訊的歌詞檔案，而不是在當前媒體上下文中附加歌詞；如果需要後者，請使用 `POST /stage/session` 上傳一個包含內嵌歌詞的媒體會話。

  也用來顯示另一個播放器正在放的歌：可以不帶歌詞（只給曲目），帶上長度、封面和那個播放器現在的位置（`positionMs`、`paused`），舞臺就按那個播放器的時間走。見 [API_SCHEMA.md](./API_SCHEMA.md) 的「接入外部播放器」。

- `POST /stage/lyrics/clock`
  移動當前歌詞會話的時鐘（外部播放器播放、暫停、拖動、糾正漂移），不重新載入會話。

- `POST /stage/session`
  用於寫入媒體會話資料，可以是 JSON 形式的媒體描述，也可以是 multipart 形式的實際檔案上傳。

- `POST /stage/player/search`
  用於把外部搜尋請求轉交給 Folia 當前接入的搜尋通道，返回可供後續播放器點播介面消費的候選結果。舊 `/stage/search` 仍可用，但響應會標記 `deprecated: true`。

- `POST /stage/player/play`
  用於請求 Folia 主播放器播放一首歌，支援直接播放，也支援通過 `appendToQueue: true` 僅追加到主佇列。當進行追加操作時，響應中會額外包含 `changed`、`deduplicated`、`affectedCount` 和可選 `diff` 欄位，以表明本次插入是否被完全或部分去重，並幫助外部客戶端同步佇列；若 `diff.requiresReload` 為 `true`，應呼叫 `GET /stage/player/queue` 重拉佇列。（注：Folia 存在嚴格的佇列去重機制，同一歌曲不會在佇列中出現兩次。若追加的歌曲已存在於佇列中，它會被直接移動到目標位置而不會產生副本。）
  舊 `/stage/play` 仍可用，但響應會標記 `deprecated: true`。

- `GET /stage/player/status`
  用於讀取 Folia 播放器狀態，響應會帶 `domain: "player-playback"` 和 `direction: "inside-out"`，並返回當前曲目、播放上下文、控制能力和佇列摘要。這裡的 `queue` 不包含完整 `items`，只包含 `currentIndex`、`length` 和 `revision`。

- `GET /stage/player/time`
  用於主動校準播放時間，返回 `positionMs`、`durationMs`、`sampledAtMs` 和當前播放狀態。

- `POST /stage/player/control`
  用於傳送播放器控制指令，支援 `next`、`prev`、`pause`、`resume`、`seek`。`seek` 指令需要合法的非負整數 `positionMs`，否則會返回 `400 INVALID_STAGE_PLAYER_SEEK_POSITION`。不支援當前播放上下文時返回 `409`。

- `GET /stage/player/queue` / `POST /stage/player/queue`
  用於讀取和編輯正常播放器佇列。`GET` 預設返回最多 100 條 `items`，支持 `offset`、`limit` 和 `around=current` 查詢引數，`limit` 最大 500。編輯 action 支持 `append`、`insert-next`、`remove`、`move`、`select`、`clear`；`select` 可通過 `index` 或 `queueItemId` 切到指定佇列項播放（通過 `queueItemId` 操作時，會嚴格校驗 `source` 和 `id` 是否與當前佇列項匹配）。當使用 `append` 或 `insert-next` 追加歌曲時，由於佇列存在同源歌曲排重邏輯，同一首歌曲不會在佇列中出現兩次，若歌曲已存在則會被直接移動到目標位置。編輯響應只返回佇列摘要，並包含 `changed`、`deduplicated`、`affectedCount` 和可選 `diff`；若 `diff.requiresReload` 為 `true`，外部客戶端應呼叫 `GET /stage/player/queue` 重拉佇列。Stage 外部推送 session 和外部播放源接入下的舞臺模式為只讀。

- `WS /stage/player/ws`
  用於訂閱播放器狀態事件，鑑權複用 Bearer token，也支持 `?token=`。連線後會收到一次 `STATUS` 當前狀態，之後僅在曲目、播放語義或佇列發生變化時按 `TRACK_CHANGED`、`PLAYBACK_UPDATED`、`QUEUE_UPDATED` 推送。`TRACK_CHANGED` 不攜帶 `positionMs` / `durationMs`，`PLAYBACK_UPDATED` 只攜帶播放時間和狀態，`QUEUE_UPDATED` 攜帶當前曲目、變化前後佇列摘要和佇列能力，但不攜帶完整 `items`；需要佇列詳情時請呼叫分頁版 `GET /stage/player/queue`。

- `DELETE /stage/state`
  用於清空當前 Stage 持有的會話狀態，通常會移除已注入的歌詞、媒體上下文和相關臨時資料。

補充約束：

- 除 `GET /stage/health` 之外，其余接口都需要 Bearer token；本機程式可以從連線檔案讀到地址和 token（見 [API_SCHEMA.md](./API_SCHEMA.md) 的「連線檔案」）
- `POST /stage/session` 支持 JSON 和 multipart 兩種傳輸方式
- 上傳音訊檔案時，Folia 會嘗試讀取內嵌歌詞、封面和歌曲 metadata
- `/stage/status` 只表示外部推送輸入狀態；播放器真實狀態請使用 `/stage/player/status`
- `/stage/player/play` 只觸發 Folia 主播放器，不負責回寫當前 Stage 輸入狀態
