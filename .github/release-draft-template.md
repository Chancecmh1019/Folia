# Folia 發布草稿

正式版與 Dev 版都須讓 Web、Windows、macOS、Linux、Android、iOS 通過驗收，以同一對外版本與原始碼 SHA 一起發布。Dev 使用 `vX.Y.Z-dev.N`，累積同系列更新並去除重複；只調整版本號時須明列沒有新功能變更。iOS 正式版附已驗證的臺灣 App Store 連結，Dev 版附已驗證的外部 TestFlight 連結，不附 IPA。

## 版本與來源

- 版本：`{{VERSION}}`
- Git 標籤：`{{TAG}}`
- 來源儲存庫：`{{REPOSITORY}}`（須為 `Chancecmh1019/Folia`）
- 完整來源提交、各平台 CI 及實際安裝驗收結果：
- 前次相同發布管道的 Git 標籤與完整比較連結：

## 下載、校驗及回復

只附此版本的實際產物、SHA-256、簽署及驗證狀態。逐一核對架構、安裝、更新、回復及解除安裝說明。不要連到上游或第三方安裝檔。

## 變更與相容性

對外 GitHub Release 統一使用[英文發布模板](release-candidate-template.md)，以 `feat(範圍)`、`fix(範圍)` 分類，不加語言標題。首個正式版請核對並去重整合所有既有預覽版的變更，另比對最後一個預覽標籤至候選提交之間的差異；後續版本則比對同一發布管道的前次標籤。

補齊經驗證的變更清單、已知限制、資料遷移與回復指引，以及英文 GitHub 發布說明。程式內版本說明維持多語。

[發布政策](../docs/release-policy.zh-TW.md)
