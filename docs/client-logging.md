# 用戶端日誌

**繁體中文** · [English](client-logging.en.md) · [日本語](client-logging.ja.md) · [한국어](client-logging.ko.md)

## 查看、篩選與儲存

到「設定 → 開發者」開啟日誌面板，或在播放頁按 Alt+Shift+D 後選 Console。兩處共用同一記錄開關；關閉後不再收集面板日誌，桌面執行日誌也停止寫入。面板保留最近 1,000 筆；應用程式關閉後，不能再從面板取回該次記錄。桌面版可另外選擇寫入本機 `logs/runtime/`，預設不寫入。清除面板不會刪除已寫入的檔案。

先按清除，再操作一次以重現問題。用搜尋、層級和模組篩選，只複製相關時段。未選取個別列時，「複製」只取目前可見的列，不會複製完整緩衝區。模組與層級的靜音選擇會保留。

## 分享前檢查

桌面主程序送往面板的內容，以及桌面執行日誌檔案，會遮蔽程式辨識到的部分 Cookie 值。這不涵蓋所有憑證、網址或個人資料，且不能套用到渲染端面板自行收集的內容。公開回報前，請另行遮蔽 Cookie、Authorization 標頭、權杖、API 金鑰、內網位址、電子郵件、私人檔案路徑及分享網址。保留錯誤類型、來源、發生時間與重現步驟即可。

## 開發者記錄約定

直接使用 `console.log`、`info`、`warn`、`error` 或 `debug`。將無空白的 `[Module]` 放在行首，使用一致的子系統名稱。記錄具體的決策、結果及耗時，不要在每次畫面更新時重複記錄。不要先把憑證寫入日誌，再依賴遮蔽程序。

```js
console.info('[Audio] Playback initialization completed', { elapsedMs: 42 });
```

桌面主程序在載入記錄器後才會轉送內容，新視窗可取得最多 300 筆先前的主程序記錄。不要在記錄器開始前保存 `console.log` 的函式參考；請在寫入時呼叫它。渲染端也收集安裝記錄器後的視窗錯誤與未處理的 Promise 拒絕。

## 實作參考

- [`consoleLogBuffer.ts`](../src/utils/consoleLogBuffer.ts)
- [`consoleLogFilters.ts`](../src/utils/consoleLogFilters.ts)
- [`ConsoleLogPanel.tsx`](../src/components/shared/ConsoleLogPanel.tsx)
- [`debugHost.cjs`](../electron/debug/debugHost.cjs)
