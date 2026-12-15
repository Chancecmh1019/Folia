# 開發 Folium 音源模組

**繁體中文** · [English](source-start.en.md) · [日本語](source-start.ja.md) · [한국어](source-start.ko.md)

## 先確認需要哪種介面

音源模組會為桌面 Folia 註冊一個新來源。如果只想搜尋已啟用的來源或讀取歌詞，先使用 `folium.omni`；若要提供網頁用的外部來源，請參考[網頁音源指南](web-sources.md)，不要沿用桌面進入點。

## 從離線範例開始

檢視[完整音源範例](../../dev/folium/sample-source-full/mod.json)。它使用合成音訊和測試資料，不需登入或存取外部平台。在儲存庫根目錄執行下方驗證指令，再依[桌面開發流程](quickstart.md)在自己的測試環境載入模組。靜態檢查通過並不代表播放已驗證。

```bash
npm run folium:check dev/folium/sample-source-full
```

## 遵守註冊與回傳約定

在 `mod.json` 宣告 `"folium": 2`、`client` 與非空的 `sources`；在用戶端以 `export default function activate(folium)` 匯出函式，並在第一次等待非同步工作前呼叫 `folium.sources.register`。宣告的來源 ID 必須與註冊一致；`requires` 應列出宿主必須提供的標準能力版本。

查無資料才回傳空結果。連線失敗、逾時或上游回覆無法判讀時，以 `folium.sources.error` 建立並拋出可辨識的錯誤，避免播放器把暫時故障誤認為確定沒有歌詞。

詳細回傳型別與各能力以[音源契約](../../src/mods/folium/sources/contract.ts)和[完整音源開發參考](sources.md)為準。
