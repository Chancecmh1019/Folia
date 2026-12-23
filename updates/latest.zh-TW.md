# Folia v0.0.1-dev.6

本文件列出 Folia v0.0.1-dev.5 至 v0.0.1-dev.6 的變更。

## 新功能

- `feat(visualizer):` Compose bilingual lyrics in Director
  您可以選用六款雙語歌詞樣式、將畫面儲存為海報，或分享不含歌詞的段落編排。

## 問題修正

- `fix(sources):` Clarify source build and packaging errors
  音源建置與封裝工具改用英文說明缺少的相依套件、無效的進入點及封裝限制。

- `fix(ytm):` Keep restored mixes on the signed-in account
  還原 Mix 連結及播放電臺時使用目前的帳號。無法確認工作階段狀態時保留登入，並提供去除敏感資訊的診斷紀錄。

- `fix(lyrics):` Check recording editions across catalog languages
  比對同一錄音的日文與英文資料，並移除上傳曲名中的音訊副檔名。
