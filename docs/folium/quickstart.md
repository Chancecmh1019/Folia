# 開發第一個 Folium 模組

**臺灣繁體中文** · [English](quickstart.en.md) · [日本語](quickstart.ja.md) · [한국어](quickstart.ko.md)

本範例在原始碼工作目錄下建立一個歌詞動畫模組，供開發與測試使用。網頁預覽封存檔不包含開發工具，也不會執行這個桌面開發流程。

## 建立與檢查

依[貢獻指南](../../CONTRIBUTING.md)準備 Node.js 和依賴套件。在儲存庫根目錄執行：

```bash
npm run folium:new my-first-mod
npm run folium:check my-first-mod
```

第一個指令建立 `mods/my-first-mod/`，不會覆寫同名資料夾。模組識別碼以小寫英文字母或數字開頭，後面可加連字號。

- `mod.json` 記錄模組識別碼、版本及進入點。
- `client.mjs` 匯出 `activate(folium)`，並登錄範例歌詞動畫。動畫會將目前這行歌詞置中顯示。
- 編輯器的補全來自 `mods/folium.d.ts`；型別檔不參與執行。

第二個指令檢查資訊清單、進入檔案、可辨識的 API 與所需權限，再報告簽章狀態。它不執行模組，不能證明動畫實際掛載、正常運作或妥善清理。

## 在開發版驗證

在已備妥桌面開發環境的電腦執行 `npm run dev:electron`。到「設定 → 模組」重新載入，確認模組總開關已開啟。啟用 `my-first-mod` 後，在歌詞樣式中選擇它，播放有歌詞的曲目，確認畫面會隨歌詞行更新。修改檔案後再重新載入，若發生錯誤，先查看模組列的錯誤診斷。

`ctx.onChange(draw)` 會在歌詞行、播放狀態、主題或顯示設定改變時更新畫面。Folia 會清理它管理的監聽器；自行建立的資源應透過 `ctx.onDispose` 清理。其餘介面見 [Folium API](api.md)及[模組規範](../../mods/README.md)。若要開發音源整合，請先參閱[音源模組指南](sources.md)。
