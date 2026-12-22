# Folia v0.0.1-dev.5

本文件列出 Folia v0.0.1-dev.4 至 v0.0.1-dev.5 的變更。

## 新功能

- `feat(updates):` Notify and download desktop updates
  桌面版會定期檢查適用的版本，可在背景下載安裝檔並核對 SHA-256；安裝仍須手動啟動。
- `feat(ytm):` Add redacted sign-in diagnostics
  提供已遮蔽敏感資訊的登入狀態，便於排查；不顯示 Cookie 或存取權杖，也不改變登入政策。
- `feat(docs):` Refresh the four-language project pages
  更新英文、繁體中文、日文及韓文專案首頁，加入淺色與深色主視覺，整理指南和下載入口。

## 修正

- `fix(library):` Localize YouTube Music library labels
  內建「上傳內容」與「喜歡的音樂」在音樂庫卡片、捷徑及清單標題中依介面語言顯示。保留自訂歌單名稱，並區分 YouTube Music 上傳內容與其他來源的雲端空間。
- `fix(ytm):` Keep library and saved Mixes tied to the signed-in account
  以目前登入的帳號讀取音樂庫，依帳號分隔歌單分頁快取，並在重新啟動後開啟已儲存的合輯前核對原帳號。尚未以真實帳號驗證個人化結果。
- `fix(ytm):` Revalidate restored private uploads
  重新開啟私人上傳曲目時，透過目前帳號的分頁上傳清單再次確認歸屬。尚未以真實帳號驗證播放。
- `fix(backup):` Preserve legacy Ponder backup data
  備份與還原時保留舊版 Ponder 偏好設定。
- `fix(desktop):` Register existing metadata and language settings
  補登記桌面版既有的曲目資訊通道與曲目資訊語言偏好。
- `fix(i18n):` Align Traditional Chinese tool messages and documentation
  統一開發工具診斷與議題分流回覆的繁體中文用語，並同步音源清單測試的預期文字。
- `fix(sync):` Update the optional sync server dependency
  將選用的同步伺服器固定至 Hono 4.13.26；四平台播放器未新增同步服務。

## 平台範圍

- `scope(release):` Keep platform and account limits explicit
  涵蓋 Windows x64、macOS Apple 晶片、Linux x64 與 Web。不新增訪客 YouTube Music 串流或無須使用者操作的安裝。
