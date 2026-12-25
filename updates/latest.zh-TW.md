# Folia v0.0.1-dev.7

Folia v0.0.1-dev.7 相較 v0.0.1-dev.6 的更新。

- 發行管道：Dev（預覽版）
- [比較與 v0.0.1-dev.6 的差異](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.6...v0.0.1-dev.7)

## 功能

- `feat(director):` Render five lyric compositions on the shared Pixi stage
  Director 在共用 Pixi 舞臺呈現五種歌詞構圖，依播放時間與副歌區段取樣，並可開啟節拍切鏡。未包含規劃中的完整樣式。
- `feat(visualizer):` Draw sung characters in stroke order
  支援的歌詞場景可依筆順顯示中日韓字元，含平假名。筆畫依畫面字重計算並分開快取，已開始的行保留原時間。
- `feat(visualizer):` Add daylight and snowy views to Nebbia
  Nebbia 新增日景和雪夜街景，窗外景色與玻璃可各自設定。雪夜場景有分軌分析時，降雪與車身顛簸可分別跟隨人聲與底鼓。
- `feat(library):` Improve local cover matching
  沒有封面的歌曲可借用同一張本機專輯的封面。批次比對可選擇以專輯相符的線上封面取代既有封面，歌手不同的候選須先確認；不改寫音訊檔案標籤。
- `feat(library):` Choose the wide Bravais home info strip
  可將 Bravais 首頁的寬版資訊欄切換成雙欄或窄書脊，不影響橫向資訊欄。
- `feat(windows):` Register Windows media controls from Folia
  Windows 桌面版可選擇由 Folia 而非 Chromium 註冊系統媒體控制，並調整傳給系統的封面解析度。重新啟動後生效。
- `feat(spotify):` Add opt-in Spotify Connect controls
  桌面版 Spotify Connect 預設關閉。支援裝置交接、遠端佇列與歌單操作、音量及狀態同步；重連處理代理、逾時及退避。尚未以實際帳號驗證跨裝置相容性。
- `feat(folium):` Expand source and scene capabilities in Folium 2.5
  Folium 2.5 讓模組讀取已儲存的音訊分析與即時分析值、列出場景，並在取得權限後切換場景。另支援音源自訂登入表單及播放封面網址。

## 修正

- `fix(language):` Follow the system language and preserve original track text
  首次啟動依系統語言顯示，之後以手動選擇優先。遠端控制、系統媒體資訊、舞臺、Discord 與 OBS 顯示文字可轉為繁體中文，不改動原始資料或查詢鍵；個別歌曲可保留原文。
- `fix(library):` Keep filtered views distinct from the playback queue
  篩選清單後點選歌曲，預設仍播放整個集合。可選擇只將篩選結果加入佇列；全部播放、隨機播放與批次加入佇列仍會依篩選結果操作。
- `fix(ytm):` Remove the extra link from private-upload playback
  私人上傳保留 Folia 原有播放入口，不再另顯示播放器連結。實際帳號的音訊播放與桌面版升級仍未驗證。
- `fix(ytm):` Distinguish unknown sign-in signals after restart
  重新啟動後保留已去除敏感資料的 API 觀察紀錄，無法取得的瀏覽器訊號標為未知。這是診斷更新，未變更登入更新機制。
- `fix(lyrics):` Handle additional LRC timestamps and embedded SYLT
  修正整秒、雙括號以及行首連續多個 LRC 時間戳；更新中繼資料讀取器，將內嵌 SYLT 逐字資料合併成歌詞行。
- `fix(wallpaper):` Allow text entry in wallpaper mode
  桌布模式以獨立輸入浮窗接收文字，再寫回原欄位，不鎖住桌布主畫面。
- `fix(updater):` Discard stale Windows differential update maps
  清除與 Windows 安裝檔不相符的差分更新快取，並將更新程式的診斷資訊另存至專用日誌。
- `fix(build):` Restore four-language coverage after upstream integration
  補齊繁體中文、日文、韓文的介面字串，修正舊模組標籤與本機曲庫指南，同時保留既有的驗證標準。

## 平台範圍

- `scope(release):` Keep platform and account limits explicit
  涵蓋 Windows x64、macOS Apple silicon、Linux x64 及 Web。不新增 YouTube Music 訪客串流、無人值守安裝，或未納入這次審核的上游音源。
