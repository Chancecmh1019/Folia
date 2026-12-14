# 音樂庫介面：初次選擇與回退

**繁體中文** · [English](library-suite-choice.en.md) · [日本語](library-suite-choice.ja.md) · [한국어](library-suite-choice.ko.md)

## 先區分「初次使用」與「回退」

沒有儲存過介面選擇時，程式預設首次選用 Bravais。建置時可以用 `VITE_LIBRARY_INITIAL_SUITE` 指定其他初始值；它不會改寫已有的選擇。測試組態明確指定 Grid，不能用測試中的初始畫面推斷實際建置。

Grid 是相容回退介面，不等於首次預設。若選取的 ID 不存在、該建置沒有提供該套介面，或它沒有實作目前頁面，由 Grid 顯示。這是逐頁面判斷：Bravais 提供首頁、集合與藝人頁，帳號頁可由 Grid 接手，其他頁面仍使用 Bravais。只有建置中有兩套以上的介面可用時，才會提供選擇入口。

## TUI 只供開發驗證

TUI 必須在開發建置明確設定 `VITE_LIBRARY_TUI=true`。只在正式建置設定此變數也不會開啟 TUI。不要將它列為一般使用者可選的功能。

## 新增一套介面時

在 `src/library/suites/<id>/entry.ts` 以預設匯出提供資訊清單，由註冊表自動發現。核心負責資料、狀態和操作規則；介面負責呈現與把輸入對應到核心動作，不另拉取相同來源。頁面動作應同時由介面宣告和核心允許。若要自訂帳號頁，須備齊登入、登入方式選擇及切換確認；若尚未實作完整，請不要宣告帳號頁，讓 Grid 接手。

驗證至少涵蓋首次使用、既有選擇、未知 ID、缺少單一頁面，以及未啟用的開發介面。播放器是否在切換時保持正常，仍應另外驗證，不由註冊表測試推論。

[完整架構參考](library-suites.md) · [`librarySuites.ts`](../src/library/core/suite/librarySuites.ts) · [`registry.ts`](../src/library/registry.ts)
