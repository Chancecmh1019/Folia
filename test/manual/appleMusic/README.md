# Apple Music 原生逐詞歌詞探針

這個手動探針用於驗證 Apple Music 網頁會話的 `syllable-lyrics` 介面是否返回帶逐詞時間的 TTML。它只打印狀態、帶時間的元素數量和 XML 解析狀態，不輸出歌詞正文或帳號憑據。這個介面沒有確認屬於 Apple 的公開契約；探針不是 companion 的正式實現。

在本機隔離的測試資料目錄中啟動已準備好的 Sidra 參考環境，並只在測試期間開啟本機除錯埠。例如在 Sidra 儲存庫執行：

```bash
./node_modules/electron/dist/Electron.app/Contents/MacOS/Electron . --user-data-dir=/絕對路徑/隔離測試資料 --remote-debugging-address=127.0.0.1 --remote-debugging-port=19225
```

使用者自行在 Apple 官方視窗登入，並播放一首已確認 Apple Music 提供逐詞歌詞的歌曲；然後在 Folia 儲存庫執行：

```bash
node test/manual/appleMusic/checkLyrics.cjs
```

預設查詢已登入帳號的 storefront；它可能與網頁當前顯示的地區不同。需要對比指定地區時，可傳入兩位小寫地區程式碼，例如 `node test/manual/appleMusic/checkLyrics.cjs cn`；這是診斷用途，不表示正式產品應擅自切換地區。

- `no-current-track`：網頁尚未提供當前歌曲或 MusicKit 尚未就緒。
- `lyrics-api-unavailable`：當前網頁的 MusicKit 沒有探針認識的請求方法。
- `storefront-unavailable`：沒有指定地區且無法讀取已登入帳號的 storefront。
- `request-failed`：網頁歌詞請求失敗，若可用則顯示 HTTP 狀態；不要據此判斷歌曲沒有歌詞或推斷具體失敗原因。
- `no-ttml`：請求返回的資料沒有 TTML；不能據此斷言歌曲沒有歌詞。
- `ok`：成功取得 TTML。`timedLineCount` 是帶起止時間的段落數量；`timedSpanCount` 大於零表示存在帶起止時間的 span，仍需人工確認這些 span 對應詞、時間正確且歌曲來源正確。
- `evaluation-failed` 或程序報錯：檢查測試視窗和本機除錯埠。

測試結束後關閉該除錯例項；不要讓除錯埠在日常使用時保持開放。使用獨立測試資料目錄，不提交會話檔案或將帳號資訊寫入測試記錄。
