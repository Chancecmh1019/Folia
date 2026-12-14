# 歌曲筆記備份格式

**繁體中文** · [English](song-notes-file.en.md) · [日本語](song-notes-file.ja.md) · [한국어](song-notes-file.ko.md)

在設定的儲存與備份區域，可將速記簿「時刻」的標籤、留言與時間點匯出成 UTF-8 的 `.folia-notes.json`。這是一次性的檔案匯出與匯入，不是即時同步。

## 檔案結構

[JSON 範例](examples/example.folia-notes.json)使用虛構的音源。頂層 `format` 是 `folia-song-notes`，`version` 目前是整數 `1`。`tags` 保存標籤，`songs` 保存曲目與筆記。留言的 `at` 以秒為單位，省略時是一般留言；`createdAt`、`editedAt`、`updatedAt` 及 `exportedAt` 是毫秒時間戳記。歌曲採用和 [Folia 播放清單](folia-playlist-file.md)相同的參照格式。

匯入時會重新建立歌曲與留言的內部識別碼。上限為 256 MiB、200,000 首歌曲，每首最多 32 個標籤、1,000 條留言；標籤最多 64 個字元，單則留言最多 10,000 個字元。

## 匯入與相容性

先驗證格式並預覽，再由使用者確認寫入。匯入只補上缺少的標籤與留言，不覆寫現有筆記或已有的曲目資料。同一首歌中內容與時間點都相同的留言不會重複新增。找不到的本機曲目與外部播放器的曲目不會匯入。寫入以單一交易執行；若寫入失敗，不會留下部分更新。

也可匯入 setobox「音樂筆記」模組的 `music-notes` v1 或 v2 JSON；若同源的 `FoliaMusicNotes` 資料庫存在，也可由匯入入口讀取。Folia 不會替該模組建立、升級或寫入資料庫。確認後可能向已設定音源取得缺少的曲目資訊；無法取得時保留匯入的部分資訊。發布檔案前請檢查留言、標籤與可識別的音樂資料。

實作見 [songNotesFile.ts](../src/components/song-notes/songNotesFile.ts) 與 [songNotesService.ts](../src/components/song-notes/songNotesService.ts)。模組轉換及舊版細節見[歷史資料](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/song-notes-file.md)。
