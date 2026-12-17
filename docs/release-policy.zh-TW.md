# Folia 發行與版本管理政策

**繁體中文** · [English](release-policy.en.md) · [日本語](release-policy.ja.md) · [한국어](release-policy.ko.md)

本政策適用於由 Chancecmh1019 獨立維護的 [Folia 發行版](https://github.com/Chancecmh1019/Folia)，不代表原作者專案的發布承諾。本文件定義驗收條件，不表示尚未建置的平台已經完成。

## 六平台同步發布

正式版與 Dev 版都須使用同一個固定原始碼 SHA 與對外版本，同步提供 **Web、Windows、macOS、Linux、Android、iOS**。iOS 正式版須驗證能從臺灣 App Store 正常安裝確切的已簽署建置；Dev 版須驗證能透過對外分享的 TestFlight 連結正常安裝確切的已簽署建置。未簽署封存檔、模擬器建置、私人邀請、除錯 APK 與 PWA 都不能取代公開交付驗收。

公開測試僅使用 `vX.Y.Z-dev.N`，N 為依序遞增的正整數。程式內顯示實際安裝版本，累積並去除同系列重複更新；若沒有新的功能變更，須明確說明。不可只發布部分平台。

原生 iOS 仍在開發與驗證。本政策不表示任何 iOS 安裝檔已公開。

## 發布檔案命名

檔名必須能辨認版本、平台、架構、檔案格式及適用的測試通道。對外使用一致的 `Folia` 品牌與 ASCII 檔名，不應出現隨機產生的暫存檔名。

| 檔名範例 | 說明 |
| --- | --- |
| `Folia-0.8.5-windows-x64-setup.exe` | Windows 安裝檔 |
| `Folia-0.8.5-macos-arm64.dmg` | Apple silicon 磁碟映像 |
| `Folia-0.8.5-macos-x64.zip` | Intel Mac 壓縮套件 |
| `Folia-0.8.5-linux-x64.deb` | Linux Debian 安裝套件 |
| `Folia-0.8.5-android-arm64.apk` | Android 安裝檔 |
| `Folia-0.8.5-web.tar.gz` | 自行部署的 Web 前端 |

上述僅為命名範例，**不代表該版本或安裝檔已存在**。對外檔名可整理為專業名稱，但不得擅改維持獨立安裝所需的 App ID、設定檔路徑、Windows 安裝識別碼、Linux 執行檔識別碼與更新來源。Debian 等平台內部封裝識別仍須遵守作業系統規則。更新用的 `latest.yml`、Blockmap 等中繼資料必須保留更新程式要求的檔名與正確引用。

## 版本號與更新紀錄一致性

`package.json`、`package-lock.json`、原生應用程式 Manifest、安裝檔名稱、Git Tag、應用程式內顯示的版本均須一致。每次升版前，必須同步更新各語系的程式內「版本更新」內容與啟動顯示，不可將原版 `v0.8.4` 的固定說明錯誤顯示成新版更新紀錄。

每份 Release 應有可核對的修正列表、平台支援矩陣、已知限制、升級事項、原始碼 SHA、產物 SHA-256 與對應 CI。GitHub Release 僅使用英文發布說明，應用程式內的版本說明維持多語，主 README 及四語指南須如實反映版本狀態。

## 更新安全

桌面版本已有 GitHub Releases 更新查詢架構，但獨立發行版目前維持 **`foliaDistributionUpdatesEnabled: false`**。在獨立來源、更新資訊、必要簽章、實際安裝、回復及與原版資料隔離都通過驗證以前，不得啟用自動更新。不得將原作者的 GitHub Releases 當成本發行版的更新來源。

**發布新版安裝檔與啟用應用程式內自動安裝，是兩項不同的驗收。**

## 分支整合及排程避免衝突

每 10 分鐘開發巡檢與發布管理排程不得同時寫入同一目標分支。應使用跨工作環境可驗證的獨占機制；GitHub Actions 的 concurrency 設定不能單獨保證外部 dot 執行程序不衝突。每次發行候選版必須鎖定特定 Commit SHA。

檢查已完成但未合併的分支、重疊修改及安全性，必要時提出 PR，通過相關 CI 後整合，再從固定 Commit 打包驗證。若尚未通過條件，應記錄具體阻礙，不得為了時間表虛構版本成果。

## 原作者、貢獻者與授權

Folia 源自 [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)。本發行版保留原 Git 歷史、作者與貢獻者紀錄，以及 AGPL-3.0 和第三方授權聲明；獨立維護不代表原作者認可或官方授權品牌。
