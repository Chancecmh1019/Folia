# Folia v0.0.1-dev.4

本版改善 YouTube Music 帳號連線復原、跨語言歌詞配對、專案文件與 Folium 模組相容性。

[v0.0.1-dev.3 → v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.3...v0.0.1-dev.4)

## 新功能

- `feat(folium):` Support Folium 2.3 modules
  主程式支援 Folium 2.3，包括來源自訂登入表單與網頁版來源 API 版本識別；既有模組簽章與相容性檢查維持不變。
- `feat(docs):` Redesign the project and documentation entry points
  重新設計專案首頁與文件入口，以英文、繁體中文、日文、韓文整理播放器介紹、各平台下載、使用指南及原作致謝。

## 修正

- `fix(ytm):` Add account-scoped playback actions for uploads
  桌面版僅對目前登入帳號曲庫中列出的私人上傳曲目嘗試播放，並保留開啟 YouTube Music 播放器的操作。本版尚未以真實帳號確認播放。
- `fix(ytm):` Make upload-list failures recoverable
  格狀、Bravais 與終端風格檢視不再把暫時的帳號讀取失敗顯示為空清單；重試會保留已載入的曲目，從失敗的頁次繼續。
- `fix(ytm):` Verify session rejection before signing out
  另行確認帳號狀態，區分已失效的登入與暫時性錯誤。只重試符合條件的讀取，不重送寫入；非必要的曲目資料查詢失敗後會短暫暫停。
- `fix(ytm):` Keep personal Mixes on the account route
  從登入帳號首頁取得的個人合輯保留帳號識別；無法確認帳號時，不會以訪客結果取代。
- `fix(ytm):` Honor catalog language and alternate artist credits
  明確選擇日文時使用日文曲庫偏好；比對歌詞時，同一錄音可使用其他語言的曲名或演出者名稱再試一次。
- `fix(lyrics):` Honor the QQ Only setting throughout lookup
  選擇「僅使用 QQ 音樂」時，不會先閃現其他來源的快取歌詞，也不會在 QQ 未配對時沿用它們；仍會檢查歌曲版本及錄音是否相符。
- `fix(i18n):` Polish Traditional Chinese and Folia diagnostics
  校訂介面、內建來源及工具訊息的繁體中文用語。建置診斷使用 Folia 名稱，並保留版本提交資訊以利排查。

## 平台範圍

- `scope(release):` Separate four-platform release checks from live account tests
  本版目標為 Windows x64、macOS Apple Silicon、Linux x64 與 Web。網頁版未新增訪客 YouTube Music 串流；自動安裝更新仍未啟用。
