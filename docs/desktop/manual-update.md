# 桌面版：查詢版本與手動更新

**繁體中文** · [English](manual-update.en.md) · [日本語](manual-update.ja.md) · [한국어](manual-update.ko.md)

## 到哪裡查版本

本獨立發行版目前停用程式內更新檢查及自動安裝。即使看到更新選項，也不代表能從程式內取得新版本。請到 [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases) 確認發行內容，不要用原版 Folia 的安裝檔覆蓋此發行版。

## 下載前核對三件事

先確認發布標籤與發布說明，再確認平台和處理器架構，最後確認檔案確實出現在該版的 Assets。標為網頁預覽的封存檔 不是桌面安裝檔。沒有對應套件就不要拿其他平台、原版或舊的測試產物替代。若發布附有 SHA-256 校驗值，下載後請比對；不符時不要執行。

## 驗證 SHA-256

從同一筆發布下載檔案及 `SHA256SUMS.txt`，存到同一個資料夾後，在該資料夾開啟終端機。下方用網頁預覽的 `Folia-web.tar.gz` 示範。要驗證別的檔案，換成實際檔名。請依作業系統選一個指令，不用三個都跑。

**Windows PowerShell**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'Folia-web.tar.gz'
```

**macOS**

```bash
shasum -a 256 -- Folia-web.tar.gz
```

**Linux**

```bash
sha256sum -- Folia-web.tar.gz
```

比對輸出的 64 位十六進位字串與校驗檔同檔名那一行，大小寫不影響結果。不同就不要開啟或安裝。相符代表檔案與比對的校驗值一致，不等於驗證程式簽章，也不能證明發布來源可信。

## 升級與回復

先依[音樂資料庫備份說明](../local-library-management.md)匯出需要保留的資料。看清楚該版發布說明中的安裝與回復限制，再結束 Folia 並使用對應的安裝檔。不要把原版與獨立版的設定資料夾互相覆寫。遇到問題時保留原備份；不確定舊版能否讀取新版資料時，不要直接降版覆蓋。

[發布政策](../release-policy.zh-TW.md)
