# Folia v0.0.1-dev.3

以下是 Folia v0.0.1-dev.3 自 v0.0.1-dev.2 以來的變更。

## 新增功能

- `feat(desktop):` Use Folia Player across desktop installations
  安裝程式、捷徑、啟動項目與 Linux 媒體控制名稱統一為 Folia Player。Windows 安裝程式會建立桌面捷徑。

## 問題修正

- `fix(windows):` Continue playback after closing the window
  Windows 預設在關閉視窗後繼續在系統匣播放。系統匣無法使用時會縮到工作列；您仍可變更關窗設定或明確退出。
- `fix(profile):` Keep desktop data in Folia’s own profile
  桌面版可將可辨識的 Folia 資料移至 Folia Player，兩個目錄同時存在時不會合併或覆寫。升降版前請備份設定、曲庫與工作階段；完整解除安裝 Windows 版可能移除目前的設定檔。
- `fix(i18n):` Ship only the four supported interface and source languages
  介面與八個內建音源的語言資源只保留繁體中文、英文、日文與韓文。音源名稱、說明與繁中文案使用一致用詞，對使用者統一稱「您」。
- `fix(ytm):` Load Mixes and album recommendations from the signed-in account
  混合播放清單與推薦專輯改由登入後的首頁讀取，並支援後續分頁。開啟 Mix 時沿用同一帳號，不以訪客佇列替代；仍待以您的帳號核對實際曲目。
- `fix(ytm):` Label uploads consistently and expose explicit playback actions
  網格、Bravais 與終端式檢視統一稱「上傳內容」。私人曲目可在 YouTube Music 官方播放器開啟對應歌曲，尚未支援在 Folia 原生播放器播放。
- `fix(ytm):` Align catalog language settings with supported locales
  YouTube Music 的曲目資料語言與四語設定一致。既有偏好會轉為支援的選項，不變更登入帳號或目前播放的歌曲。
- `fix(queue):` Retain the full playlist when starting a filtered track
  在網格篩選後點播一首歌，佇列仍保留整份歌單中可播放的曲目；批次操作維持原本的篩選範圍。
- `fix(mods):` Check compatibility against the bundled Folium interface
  模組相容性以 Folia Player 隨附的 Folium 介面版本判定；保留既有模組商店。
- `fix(metadata):` Drop stale results when metadata sources disconnect
  歌曲資訊來源全數中斷時，會清除舊結果與選取項目。來源恢復後重新查詢，不套用較早的回覆。
- `fix(lyrics):` Recover QQ lyrics from one exact duplicate after a confirmed miss
  確認符合的 QQ 曲目沒有歌詞後，Folia 最多再核對一筆嚴格相符的重複曲目，不以不同歌手、錄音或版本替代。連線錯誤不當作沒有歌詞。
- `fix(web):` Keep QQ search visible and clarify guest-only access
  保留網站搜尋頁的「QQ 音樂」頁籤。網站明確未設定登入時，會說明訪客搜尋，不顯示無效的掃碼操作。移除原 SoundCloud 官方播放器入口。
- `fix(updates):` Find the matching official download for each supported platform
  更新查詢使用 Folia 自己的 GitHub Releases，依平台與架構核對檔案。Intel Mac 只有在對應檔案已發布時才會提示下載；自動安裝仍停用。
- `fix(packaging):` Remove obsolete upstream packaging and centralize project links
  移除原作者專案的舊 AUR 打包設定，不變更 Folia 的 Debian 封裝。介面連結統一取用本專案地址，保留套件升級相容設定與必要署名。


## 平台與已知限制

- `scope(release):` Qualify the four release targets separately from live service accounts
  預發布目標為 Windows x64、macOS Apple Silicon、Linux x64 與 Web。訪客目錄搜尋不代表可播全曲；YouTube Music 實帳號驗收與離線播放器測試分開。
