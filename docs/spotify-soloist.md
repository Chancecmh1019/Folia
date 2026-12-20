# Spotify：用 Soloist 播放

有些 Spotify 帳號，Spotify 不給發音訊金鑰（播放時提示"此 Spotify 帳號無法播放"，日志里是 `audio key unavailable … AesKey`，見 #754）。這種帳號用 Folia 的標準播放方式（librespot）放不了，可以改用 Spotify 官方的 Soloist 程式播放。歌單、歌詞和搜尋兩種方式都一樣。

Soloist 只是備用方式。標準方式能放的帳號不需要它。

## 兩種方式怎麼選

登入窗口裡 Spotify 有兩種登入方式，兩種都在瀏覽器裡授權：

- **標準播放**：歌曲由 Folia 自己播放。登入後窗口會多走一步"檢查能否播放"：拿帳號最近喜歡的幾首歌向 Spotify 要一次金鑰，不下載音訊。拿不到金鑰，視窗停在說明上，提供"改用 Soloist 播放"。
- **Soloist 播放**：登入後直接進入 Soloist 的配置清單。

登入之後也能換方式：

- 登入視窗帳號那一頁的"播放設定"；
- 命令面板里的"平臺播放設定"；
- 播放失敗提示上的"播放設定"按鈕。

## Soloist 的配置

清單有三步，做完一步打一個勾：

1. **Soloist 程序**：從 [Spotify 官方下載頁](https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates) 下載適合這臺電腦的建置，解壓後在清單裡選擇 `soloist`（Windows 上是 `soloist.exe`）。Spotify 不許別人轉發這個程式，所以 Folia 不附帶它。
2. **API 金鑰**：用 Premium 帳號開啟 [Spotify 開發者控制台](https://developer.spotify.com/dashboard)，生成 Soloist 的 API 金鑰，填進清單。
3. **配對裝置**：在同一區域網裡的 Spotify 應用（手機或電腦）上開啟裝置列表，選擇 **Folia**。只需要做一次，之後會自動登入。

清單開著時每隔兩秒重新整理一次。配對是在別的應用裡完成的，重新整理後這一步會自己打勾。

## 有效期

每個 Soloist 建置從建置日起 90 天后拒絕啟動。清單顯示版本、到期日和剩餘天數，剩 14 天開始提醒。到期後下載新版、解壓，在清單裡重新選擇即可。重新選擇不會丟掉已儲存的金鑰和配對。

## 限制

- **金鑰會出現在程序列表裡**：Soloist 只能從命令列（`-k`）接收金鑰，沒有環境變數或金鑰檔案的選項。它執行時，這臺電腦上的其他使用者能在程序列表裡看到它。金鑰本身用系統鑰匙串加密儲存，不會發給頁面。Linux 上鑰匙串後端是 `basic_text` 時不儲存金鑰。
- **聲音不經過 Folia**：Soloist 自己把聲音送到系統輸出。Folia 的均衡器、音效、ReplayGain、Automix 和跟著音訊跳動的效果都不處理它，影片匯出也不可用。音量滑桿會同步到 Soloist。
- **只有這些平臺有建置**：Linux x86_64 / arm64 / armv7、macOS Apple Silicon、Windows x86_64。
- **配對的帳號可能和登入的不同**：配對是在 Spotify 應用裡選裝置，Soloist 用的是選它的那個帳號，Folia 沒法核對兩者是不是同一個。
- **結束判斷**：Soloist 沒有"一首歌放完"的事件，放完還可能自己續播推薦歌曲。Folia 按播放位置判斷：離結尾 2.5 秒內停下或換了歌，就算這首放完，並立即暫停 Soloist 自己的下一首，由 Folia 的佇列決定下一首放什麼。

## 實現

- 主程序（音源模組的 main 入口）：`sources/spotify/main/soloist.cjs`（啟動、控制連線、播放、結束判斷）、`soloistBuild.cjs`（讀建置版本和有效期）、`spotifyApiBridge.cjs`（`playback_mode`、`audio_probe`、`soloist_*` 操作）。
- 頁面（音源模組的 client）：`sources/spotify/client/spotifySoloistPlayback.ts`（外部播放路由的實現）、`spotifySetup.ts`（配置清單）。
- 登入視窗的"檢查"和"配置清單"是通用契約（音源 `auth@1` 的 `checkAfterLogin` / `getSetup` / `runSetupAction`），登入窗口裡不寫平臺名。

思路參考了 PR #1078 和 [Duckey86/folia-major-spotify-aeskey-fix](https://github.com/Duckey86/folia-major-spotify-aeskey-fix)，程式碼重寫。
