# 線上音源樣例（sample-omni-console）

需要 Folium 1.7（桌面版）。在首頁加一個「線上音源」頁面，經 `folium.omni` 只讀宿主的線上音源：列出本機有哪些音源、各自支援什麼，
搜歌並用 `nextCursor` 翻頁，看一首歌的詳情（`describeSong`）、歌詞的前幾行和它所在專輯的第一頁曲目，
把存下來的 `{ source, id }` 在重啟之後解析回能播放的歌。

許可權：

- `folium.omni` 本身**不需要許可權**。但它以您在 Folia 登入的平臺帳號向平臺發請求（讀的是公開的目錄資料，和您自己在介面上搜歌一樣），
  啟用確認窗口裡不會為它多寫一句，所以這裡寫清楚。
- `playback.control`：**只有「加入佇列」那一步需要**（`folium.playback.enqueue`）。
- `filesystem.data`：**只有「存鍵」需要**（`folium.storage`，存的是 `{ source, id }` 和歌名，不是 `ref`）。

不用實驗介面，不需要 main 入口。請求以哪個帳號發出、要不要登入由平臺定：平臺要登入而您沒登入時，頁面顯示對應錯誤碼的說明（`not-signed-in`）。

## 安裝

這個目錄**沒有簽名**，開發版也**不會自動掃描** `dev/folium/`，需要手動安裝（裝好後在模組面板裡顯示為「未驗證」）：

- **打 zip 拖進去**：把整個目錄打成 zip，拖到模組面板上。`mod.json` 在 zip 裡唯一的頂層資料夾裡也可以：

  ```powershell
  Compress-Archive -Path dev/folium/sample-omni-console -DestinationPath sample-omni-console.zip
  ```

- **複製到使用者模組目錄**：模組面板右上角「開啟模組目錄」，把 `sample-omni-console` 目錄複製進去，再點「過載」。
- 開發時也可以臨時複製到儲存庫的 `mods/` 下，享受開發目錄「改了檔案不用重新確認」的豁免；但不要提交到那裡：`mods/` 裡的模組必須帶官方簽名，
  `test/unit/mod-system/sampleMods.test.ts` 會失敗。

然後在模組面板裡啟用「線上音源（樣例）」並確認。

## 試用

1. 在 Grid 或 Bravais 首頁的導航裡選「線上音源」，或在命令面板裡執行「開啟線上音源」。
2. **音源**：卡片列出 `listProviders()` 的每一項：名字、`providerId`、是不是宿主選中的、是不是模組註冊的（`origin: 'mod'`）、
   有沒有配好（`configured`），以及 `supports` 裡的五個標誌（劃掉的是不支援）。它是同步的、不問平臺，所以每次重畫都讀一遍：
   在宿主裡換一個選中的音源，再動一下頁面，「宿主選中」的標記就跟著挪。
   上面一排按鈕選搜尋哪個音源：「當前選中的」不傳 `providerId`，跟著宿主走；點一個具體的音源就固定傳它的 `providerId`。
3. **搜索**：輸入歌名回車。第一頁按「每頁」選的條數讀（`limit` 只在第一頁傳）；「下一頁」只傳 `cursor`（和第一頁一樣的搜尋詞、音源），
   接在後面。翻頁途中改「每頁」不影響這一串結果，下一次新的搜尋才按新的頁長。
   - 搜「當前選中的」時，翻頁途中在宿主裡換了選中的音源，「下一頁」回 `account-changed`：這串結果屬於原來那個音源，重新搜即可。
   - 游標只在這次執行裡有效，太久不用會失效（`stale-ref`），頁面提示後從第一頁重新搜。
   - 每一行有「正在放」的標記：比的是 `source` 和 `id`，不是 `ref`。同一首歌從佇列裡讀和從搜尋裡讀，`ref` 可能不同。
4. **歌曲**：點一行的「詳情」。
   - `describeSong` 是同步的，不問平臺：時長（平臺沒給時寫「平臺沒給」，不當成 0 秒）、可用性、平臺網頁地址、封面。
     可用性的 `playable` 只表示平臺沒標什麼，不保證放得了。
   - 歌詞：先看這個音源的 `supports.lyrics`，不支援就不請求；支援就 `getLyrics` 讀平臺原樣的歌詞，列出前 6 行，副歌行前面有「♪」（`isChorus`）。
     模組的 `omni.lyricsResolved` 鉤子不改它；要看螢幕上那一份，用 `folium.lyrics.getLines()`。
   - 「專輯曲目（第一頁）」：`getAlbum` 拿到這首歌的專輯（從歌上取的摘要），再 `getTracks` 讀第一頁 10 首，寫出專輯的鍵
     `source:album:id`（存它，下次用 `resolveCollection` 找回來）。音源的 `supports.albums` 為 `false` 時按鈕不可用。
5. **存鍵與重啟**：點幾首歌的「存鍵」，存進 `folium.storage` 的只有 `{ source, id }` 和當時的歌名、歌手。重啟 Folia（或在模組面板過載這個模組），
   再開啟頁面：第一次開啟時把存下的鍵一次交給 `resolveSongs`，每個鍵一種結果：
   - `found`：解析回宿主的歌，帶著新的 `ref`，可以「詳情」「加入佇列」；
   - `not-found`：平臺回答了沒有這首（比如沒和曲庫匹配上的雲盤上傳）；
   - `unsupported`：這臺宿主現在查不了（這個音源的模組沒啟用、不是線上音源、或者它不能按 id 查歌）。**鍵留著**，不刪：音源回來之後就又能解析；
   - `failed`：沒拿到回答，寫出錯誤碼的說明（`rate-limited`、`network` 等），「重新解析」再試。
   解析只在開啟頁面時做，不在模組啟動時做：只解析馬上要顯示的。
6. **手動解析一個鍵**：填音源 id（不填就用宿主選中的）和歌曲 id，點「解析」。填一個不存在的音源 id（如 `nope`）會看到 `unsupported`，
   填 `local` 也是：本地文件、Navidrome、外部 Stage 不是線上音源。
7. **加入佇列**：任何一行的「加入佇列」調 `folium.playback.enqueue(song)`。它和宿主自己的「加入佇列」一樣按您的「加入佇列方式」設定加
   （下一首或最後），已經在佇列裡的歌挪過去、不加第二遍，提示由宿主彈出。`ref` 已經失效時返回 `false`，頁面提示重新搜或重新解析。
   用它一首一首重建整張佇列會走樣（設為「下一首」時順序整個反過來），整表替換佇列不在 Folium 1.7 里。

## 演示了哪些 1.7 接口

| 接口 | 在哪 |
| --- | --- |
| `folium.omni.listProviders()` | 「線上音源」卡片，每次重畫都讀；`supports` 決定搜哪些、歌詞和專輯按鈕能不能用 |
| `searchSongs(query, { providerId, limit, signal })` 與 `{ cursor }` | `createDesk` 的 `search` / `more`：第一頁定頁長，之後只傳游標；新的搜尋中止舊的 |
| `describeSong(song)` | `pick`：同步，`null` 時寫「宿主不知道這首歌了」 |
| `getLyrics(song, { signal })` | `pick`：先看 `supports.lyrics`，前 6 行，`isChorus`、`isWordByWord`、`isPureMusic` |
| `getAlbum(song)` → `getTracks(album, { limit })` | `loadAlbum`：專輯的鍵和第一頁曲目 |
| `resolveSongs(keys, { signal })` | `resolveSaved`（存下的鍵，每次啟動後第一次開啟頁面時）、`lookup`（手動填的鍵） |
| 錯誤碼 | `TEXT.errors`：每個 `FoliumOmniErrorCode` 一句說明，不認識的按 `network`；不認識的解析結果按 `failed` |
| `folium.playback.enqueue`（需要 `playback.control`） | 每一行的「加入佇列」 |
| `folium.storage`（需要 `filesystem.data`） | 存下的鍵 |

舊宿主（Folium 1.6，沒有 `folium.omni`）上 `activate` 只記一行警告、什麼也不註冊；匯出窗口裡什麼也不做（那裡 `folium.omni` 的每個方法都會報錯）。

`test/unit/mod-system/devFoliumSamples.test.ts` 校驗清單，並在 jsdom 裡用一個替身 `folium` 跑 client：舊宿主和匯出窗口裡不呼叫 `folium.omni`，
搜尋翻頁、歌曲詳情、專輯曲目、存鍵，以及「重啟」之後用 `resolveSongs` 把存下的鍵解析回來。
