# macOS WKWebView 驗證

使用與 macOS companion 相同的 Swift 宿主，只在 `--probe` 模式顯示驗證視窗及每秒播放讀數。
需要 macOS 14+ 與 Xcode Command Line Tools；目前實際驗證裝置為 macOS 15.0.1 / Apple Silicon。
不需要 CastLabs 或 EVS。Swift/系統連結器的本機簽名與正式發行簽名、公證是不同事項。

## 獨立驗證視窗

```sh
sh test/manual/appleMusic/macos/buildProbe.sh
./test-results/apple-music-wk-probe/FoliaWKProbe.app/Contents/MacOS/FoliaAppleMusicCompanion --probe
```

終端應保持 stdin 開啟。原型使用獨立應用標識和 WebKit named store，不讀取 Safari 或
CastLabs 的 Cookie。只在 Apple 官方頁面輸入憑據。不要提交 WebKit 儲存、應用包或日誌中的個人資訊。
診斷輸出只保留狀態、時間、時長及功能探測結果，不輸出歌曲內容、原始錯誤或令牌。

可寫入固定的 JSON 行：

```json
{"operation":"hide"}
{"operation":"show"}
{"operation":"status"}
{"operation":"quit"}
```

## 接回 Folia 開發版

```sh
sh sources/appleMusic/native/macos/buildCompanion.sh
npm run dev:electron
```

macOS 開發版使用生成的 `build/apple-music-native/FoliaAppleMusicCompanion.app`。
也可用 `FOLIA_APPLE_MUSIC_NATIVE` 指定完整執行檔路徑。未編譯時返回執行時不可用。
正式打包已接入按架構編譯與資源分發，實際安裝包仍待驗收。正常模式視窗預設隱藏，只有登入操作顯示；無 Dock 圖示。
原生首次使用需要重新登入：每個 Folia profile 對應獨立的 named store，不遷移舊憑據。

普通程序直接與 Electron 通過私有 stdin/stdout 通訊，網頁沒有原生 IPC 消息入口。
父程序只發送白名單驗證後構造的 JS 表示式，共用現有序列佇列、過期文件檢查和超時恢復。
控制輸入與回覆有大小上限，EOF 使宿主退出；profile 檔案鎖阻止同一 profile 重複啟動。

## 導航策略檢查

```sh
swiftc -parse-as-library -module-cache-path test-results/apple-music-wk-probe/module-cache \
  sources/appleMusic/native/macos/navigationPolicy.swift \
  test/manual/appleMusic/macos/navigationPolicyCheck.swift \
  -o test-results/apple-music-wk-probe/navigation-check
./test-results/apple-music-wk-probe/navigation-check
```

## 已驗證與待驗收

2026-11-03：使用者確認官方頁面登入後有聲音並超過 30 秒；讀數曾持續超過 200 秒。
視窗隱藏期間讀數從約 5 秒持續前進至 80 秒；重啟保留登入。
隔離驗證會話中，真實原生控制橋完成帳號、搜尋、播放推進、暫停、跳到 15 秒、繼續、
TTML 讀取、後繼預備與複用佇列切歌（下一首讀數繼續推進）。

正式原生 profile 已由使用者登入，並通過同樣的控制測試與重啟登入保留檢查。
使用者已確認 Folia 主介面播放與切歌。長時間/曲末播放、完整歌詞視覺效果、退出登入清理、
斷網恢復、Intel macOS、舊系統以及實際安裝包仍需分別驗收。
