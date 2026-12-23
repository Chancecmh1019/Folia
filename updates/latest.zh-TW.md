# Folia v0.0.1-dev.6

本文件列出 Folia v0.0.1-dev.5 至 v0.0.1-dev.6 的變更。

## 新功能

- `feat(visualizer):` Compose bilingual lyrics in Director
  您可選用六款雙語歌詞樣式，保留副歌版面、儲存海報影格，並分享不含歌詞的段落編排。

## 修正

- `fix(ytm):` Keep Mixes and radio on the signed-in account
  還原 Mix 連結與歌曲電臺時使用登入帳號，不以訪客佇列替代。尚未驗證實際帳號的個人化內容。
- `fix(ytm):` Keep redacted session evidence across restarts
  重新啟動後保留去除敏感資訊的登入與復原紀錄，合併短時間內重複的訊號；多次無法確認時提示您重新登入，不直接視為已登出。
- `fix(ytm):` Keep private uploads out of shared track caches
  私人上傳曲目不寫入一般曲目快取；上傳曲名會移除音訊副檔名及符合檔名格式的編號。尚未驗證實際帳號的原生播放。
- `fix(lyrics):` Match lyrics across catalog languages without changing recordings
  以同一曲目的日文與英文替代資料比對歌詞，確認錄音版本，並在播放及預先載入時採用相同的比對方式。
- `fix(sources):` Clarify source build and packaging errors
  音源建置與封裝工具以英文說明缺少的相依套件、無效的進入點及封裝限制；測試與 Folium 文件一併補上比對介面。
- `fix(ponder):` Report cycles in derived anchors
  Ponder 的衍生錨點形成循環相依時，列出涉及的錨點順序。

## 平台範圍

- `scope(release):` Keep platform and account limits explicit
  提供 Windows x64、macOS Apple 晶片、Linux x64 與網頁版；未新增訪客模式的 YouTube Music 串流或自動安裝。
