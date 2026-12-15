# Folia 發行與版本管理政策

**繁體中文** · [English](release-policy.en.md) · [日本語](release-policy.ja.md) · [한국어](release-policy.ko.md)

本政策適用於由 Chancecmh1019 獨立維護的 [Folia 發行版](https://github.com/Chancecmh1019/Folia)，不代表原作者專案的發布承諾。本文件定義驗收條件，不表示尚未建置的平台已經完成。

## 六平台同步發布

正式版與測試版都須讓 **Web、Windows、macOS、Linux、Android 和 iOS** 同時可取得，六個平台使用同一個固定原始碼 SHA 與同一個對外版號 `X.Y.Z`。測試版用 GitHub Prerelease 標示，各平台的建置流水號則另行管理。任何平台未通過，先保留已驗證的 CI 產物，不拆開發布；通過檢查的功能仍可合併。除錯 APK、未簽署的模擬器程式或 PWA 不能取代原生版的驗收。

| 平台 | 必須確認的事項 |
| --- | --- |
| Web | 正式建置、瀏覽器桌面與行動版驗收、可取得的網頁包及校驗碼 |
| Windows | 安裝、啟動、播放、更新、移除，與原版 Folia 共存且不破壞原始資料 |
| macOS | 原生建置、播放、設定隔離、更新與套件驗證；需要時完成簽署及公證 |
| Linux | 明確支援的架構與封裝格式、原生播放、桌面整合及更新行為 |
| Android | 原生安裝、播放、媒體控制、生命週期、實機相容性及可發布的簽署套件 |
| iOS | 原生生命週期與音訊驗收，及適當簽署、授權的發布管道 |

發布前執行 `node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>` 核對六平台清單與實際檔案校驗碼，再另行確認所附的驗收與可發布證據。

## 發布檔案命名

檔名必須能辨認版本、平台、架構、檔案格式及適用的測試通道。對外使用一致的 `Folia` 品牌與 ASCII 檔名，不應出現隨機產生的暫存檔名。

| 檔名範例 | 說明 |
| --- | --- |
| `Folia-0.8.5-windows-x64-setup.exe` | Windows 安裝檔 |
| `Folia-0.8.5-macos-arm64.dmg` | Apple silicon 磁碟映像 |
| `Folia-0.8.5-macos-x64.zip` | Intel Mac 壓縮套件 |
| `Folia-0.8.5-linux-x64.deb` | Linux Debian 安裝套件 |
| `Folia-0.8.5-android-arm64.apk` | Android 安裝檔 |
| `Folia-0.8.5-ios-arm64.ipa` | 具有效簽署及授權的 iOS 套件 |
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
