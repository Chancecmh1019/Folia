# 選擇 Folium API 與進入點

**繁體中文** · [English](api-guide.en.md) · [日本語](api-guide.ja.md) · [한국어](api-guide.ko.md)

## 確認宿主相容性

目前原始碼的宿主實作 Folium 2.2。讀取 `folium.host.folium` 可確認模組在執行期間看到的版本。若 `mod.json` 宣告 `"folium": 1`，Folium 2 宿主仍只提供 1.10 介面；不要僅因 Folia 更新就呼叫第二版新增的成員。Folia 應用程式版本與 Folium 契約版本是兩回事。

## 確認執行位置與權限

在 `client` 進入檔中，以 `export default function activate(folium)` 匯出啟用函式。`folium.env.context` 可區別主視窗（`main`）與影片匯出視窗（`export`）；不要將這個 `main` 值和資訊清單的 `main` 進入點混為一談。後者在桌面主程序的 Node.js 環境執行，並以 `module.exports` 匯出函式。只有需要主程序能力時才加入它，且只載入信任的模組。

權限依操作宣告。例如播放控制需要 `playback.control`，整批替換播放佇列則需要 `playback.queue`；前者不能取代後者。檢查模組停用及重新載入時，計時器、監聽器等是否確實清理。

## 查契約與範例

查完整簽章請用[產生的 API 參考](api.md)或[類型宣告](../../mods/folium.d.ts)。產生的參考頁及契約原註解仍保留原文，手動編輯會在重新產生時被覆寫。第一次開發可從[模組入門](quickstart.md)開始。網頁預覽不代表已驗證桌面模組支援。
