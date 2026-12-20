# Windows WebView2 companion

Windows 11 已實測官方登入、整首 DRM 播放與逐詞歌詞（見文末），從 0.7.26 起正式版預設啟用。
打包時 `build/beforePack.cjs` 調 `prepareBundle.cjs` 編譯宿主（只支援 x64），`package.json` 的
`build.win.extraResources` 把執行需要的檔案放進 `resources/apple-music/windows/`，`build/afterPack.cjs`
核對檔案齊全。

## 依賴與建置

- Windows x64，.NET Framework 4.8。
- Visual Studio 2022 / Build Tools（含 .NET SDK）：安裝「.NET 桌面生成工具」工作負載及 .NET 桌面開發、.NET Framework 4.8 targeting pack 與 MSBuild。
- Microsoft Edge WebView2 **Evergreen Runtime**。SDK 不包含瀏覽器執行時；不要用 Fixed Runtime
  的結果代替 Evergreen 驗證，DRM 支持可能不同。
- `Microsoft.Web.WebView2` SDK 釘死為 `1.0.4314.35`，由 NuGet 還原。沒有打包獨立的 .NET/CoreCLR。
  宿主視窗平時是隱藏的，而 WinForms 控制元件會跟著視窗把頁面設成 hidden。Chromium 對隱藏、且這個 WebView
  從沒放過媒體的頁面會推遲媒體載入（`prerender::DeferMediaLoad`），MusicKit 拿到許可證後就不再緩衝。
  所以每次啟播時，主程序發 `keepVisible` 指令，`webViewHost.cs` 用反射讀 SDK 私有字段 `_coreWebView2Controller`，
  讓主頁面保持可見；播放器出聲（連續兩次查詢都在播放、位置在前進）、暫停或啟播失敗後就放開，最長 65 秒。
  頁面放過一次，之後隱藏也照常載入；可見時播放約佔一個核的 20%，隱藏時 3–6%，所以不常駐。
  升級 SDK 時要複核這個欄位，欄位不在時宿主會報 `visibility-pin-unavailable`（主程序日誌裡的
  `[AppleMusic] Native companion:`）。

在儲存庫根目錄 PowerShell 執行：

```powershell
powershell -ExecutionPolicy Bypass -File sources/appleMusic/native/windows/buildCompanion.ps1
npm run dev:electron
```

輸出為 `build/apple-music-native/windows/FoliaAppleMusicCompanion.exe`，開發版發現後優先使用。
也可以通過 `FOLIA_APPLE_MUSIC_NATIVE` 指定可執行路徑。建置輸出與中間檔案不進 Git。
正式安裝包隨附宿主；WebView2 Evergreen Runtime 不隨附（Windows 11 自帶），宿主未做程式碼簽名。

## 結構與邊界

`nativeCompanion.cs` 負責程序、私有 JSON 行控制、profile 鎖和退出；`webViewHost.cs` 管 WebView2、
導航、登入彈窗與求值；`navigationPolicy.cs` 限制 Apple 域名；`jsonLineProtocol.cs` 限制訊息體大小。
使用現有父程序請求白名單、序列佇列、過期文件檢查和超時恢復，macOS/Windows 共用 `nativeSpawn.cjs`。

預設視窗及工作列入口隱藏，只有登入操作顯示。每個 profile 的 WebView2 資料儲存在其獨立子目錄，
不復制系統瀏覽器或 CastLabs 的憑據。退出登入先替換成空頁，再清理該 WebView2 profile。
網頁訊息只能完成帶 nonce 與文件代數的求值回報，不能執行 show/hide、導航、清理或檔案操作。

## Windows 驗收清單

- [ ] 建置成功，確認 WebView2 loader 與託管程式集在輸出目錄。
- [ ] Evergreen Runtime 缺失時能診斷，安裝後可重試。
- [ ] 官方頁登入、地區跟隨、重啟保留登入，退出登入清理。
- [ ] 超過 30 秒且整首有聲播放；區分介面載入、佇列就緒與 DRM 成功。
- [ ] 隱藏播放、暫停/恢復、seek、預備/手動/自動下一首及歌詞。
- [ ] 登入彈窗初始化期間關閉登入面板，確認初始化完成後不重新彈出；再次打開面板可恢復彈窗。
- [ ] 登入彈窗、父程序退出、網路異常與 WebView2 當機恢復。
- [ ] 正式安裝包、系統版本和架構範圍。

Linux 不啟動該宿主，Apple Music 登入行顯示「Linux 暫未支援」。

## Windows 11 使用者實測（2026-11-04）

使用者確認安裝 WebView2、使用（當時的）開發實驗開關後，官方登入、整首播放以及 TTML 逐詞歌詞正常，DRM 有聲超過 30 秒。
首次開啟登入視窗曾被其他視窗遮擋；當前程式碼在顯示期間啟用工作列按鈕，隱藏時關閉，仍需 Windows 實機複測。
建置指令碼明確使用 NuGet.org；固定的宿主生命週期診斷經受限通道進入 Folia 日誌，不轉發網頁或執行時原始輸出。
