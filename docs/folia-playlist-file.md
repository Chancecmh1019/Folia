# Folia 播放清單檔案格式

**繁體中文** · [English](folia-playlist-file.en.md) · [日本語](folia-playlist-file.ja.md) · [한국어](folia-playlist-file.ko.md)

Folia 播放清單可匯出為 UTF-8 的 `.folia-playlist.json`。它保存跨來源的曲目參照，不包含音檔。M3U8 僅適合匯出本機路徑；匯入前請先將相關資料夾加入[本機音樂庫](local-library-management.md)。

## 格式與曲目識別

[JSON 範例](examples/example.folia-playlist.json)採用虛構音源，只用來說明結構。頂層 `format` 為 `folia-playlist`，`version` 目前是整數 `1`；`playlist.entries` 包含各曲目。時間欄位以毫秒表示，另有註明者除外。

| `source` | 參照與匯入行為 |
| --- | --- |
| `online` | 使用 `song.sourceRef` 的音源及媒體識別碼。未安裝或停用音源的曲目可保留，但不保證能播放。 |
| `navidrome` | 保存曲目識別碼，不保存伺服器位址與登入資訊。播放依匯入端自己的連線設定。 |
| `local` | 利用相對路徑、檔名、大小與時長，在已匯入的音樂庫找回唯一曲目，不會自行讀取新資料夾。 |

本機匹配先看完整相對路徑，再比較去掉第一層資料夾後的路徑。只剩檔名時，還須檔案大小相同或時長差不超過 1.5 秒。若路徑符合，但提供的大小與時長均不吻合，會拒絕配對。不以曲名或演出者猜測；不匹配與多重候選均列入預覽。

## 預覽、確認與分享

單檔上限 32 MiB、20,000 筆。格式、版本或結構無法辨識時不會寫入。程式重新建構已知欄位並略過不合格項目；曲目識別碼不一致時會另行計數。匯入前先預覽，新建播放清單或併入既有清單後才寫入；合併時不重複加入。

檔案不包含播放網址、登入憑據、自訂封面圖片或機器專用的本機識別碼。公開 HTTP(S) 封面網址與曲目名稱仍可能保留，因此分享前仍應檢查內容。匯入檔中的 `origin` 只是一項來源宣告；第一次從原清單更新前須確認音源及清單識別碼。程式不從匯入檔採用既有確認狀態或來源附加資料，更新不會刪除清單中已有的歌曲。

## 相容性

實作及限制以 [foliaPlaylistFile.ts](../src/services/foliaPlaylist/foliaPlaylistFile.ts) 為準。新欄位可選填；若變更既有欄位語意或破壞舊解析器，升級格式版本並保留舊版讀取方式。欄位與遷移細節見[歷史技術說明](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/folia-playlist-file.md)及現行程式碼。
