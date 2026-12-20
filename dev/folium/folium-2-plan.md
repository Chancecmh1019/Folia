# Folium 2.0 最終實現方案：音源完全外接為模組

> 依据：`plan/folium-1.9-interface-exploration.md`（A 組與開放問題）、`dev/folium/provider-v2-plan.md`（Codex e277 工作樹裡的那份），加上對現有程式碼的四輪只讀核對。
> 基線：main `cb484ffdf`，Folium 1.9。本文是實施計劃，文中的新介面名在 S3 定稿。

## 1. Context

現在九個線上音源（netease、kugou、qq、bodian、ytm、spotify、qishui、appleMusic、fnmusic）靜態編進宿主：`providerRegistry.ts` 直接 import，`electron/main.cjs` 和 `preload.cjs` 逐個平臺手寫接線。模組只能用實驗介面 `omni.providers` 註冊四個方法的簡化音源，帳號、曲庫、目錄、推薦、外部播放全部做不到。

Folium 2.0 要做到兩件事：

1. **穩定、開放的音源能力介面。** 外部模組只實現能力介面就能做出和內建音源對等的音源；能力型別本身可以增加，例如把影片站的影片掛到播放頁上播放。
2. **九個內建音源全部改成模組的形式。** 原始碼留在本儲存庫，只用公開介面，建置後隨安裝包釋出並預設載入；帶官方簽名的同 id 新版本可以覆蓋內建版本。

已確認的取捨（不再討論）：

| 項 | 決定 |
| --- | --- |
| 分發 | 隨主程式釋出 + 使用者模組目錄裡官方簽名的更高版本可覆蓋 |
| 1.x 模組 | 雙軌：`folium: 1` 照舊載入，介面凍結在 1.9（含 internals）；音源介面只給 `folium: 2` |
| 網頁版 | 保留宿主自己的 Web Provider，不跑模組執行時 |
| 交付 | 介面先行，拆分隨後（§10「交付」）。接口（S0–S4 加試點平臺 bodian）做完就按當時最新的 main 切出 `edge` 分支，整合分支對 `edge` 開 PR，不等九家遷完；`edge` 走 Cielo（canary）滾動更新通道釋出測試；不設觀察期，其餘八家隨後一家一個 PR、都進 `edge`，到收尾時 `edge` 一起合進 main（維護者 2026-11-20 定，原先是觀察一到兩個發版週期後先把介面合進 main），在那之前 main 繼續維護 0.7.x；九家遷完之前 `folium: 2` 的音源介面標「預覽」，內建的靜態註冊與音源模組並存 |
| 契約形狀 | 開放的能力模型，播放分 `audio` / `external` / `surface` 三种且可再加 |
| 音源類模組 | 單獨一類，網路、儲存、簽名、載入與解除安裝時序有自己的豁免（§5.2） |
| 單獨停用 | 每個音源（含內建）可以單獨停用：不載入、不起後端、介面裡不出現，可一鍵清掉它的資料；安裝包裡的內建副本留在磁碟上（§5.3） |
| 預設啟用 | 升級的使用者九個全部保持啟用；全新安裝在開箱引導裡勾選，答完引導之前不執行任何音源 |
| 只用于匹配 | 音源在啟用和停用之間多一個狀態：介面裡不出現，只匿名參加歌詞匹配和後設資料匹配，後端和啟用時一樣隨應用啟動（維護者 2026-11-20 實測後改定，原先是用到時才啟動）。全新安裝在開箱引導裡沒勾的網易雲和 QQ 落到這個狀態，不落到停用（§5.3） |
| 跨音源功能 | 聯邦搜尋、後設資料匹配、歌詞跨來源匹配在平臺缺失時降級：能匿名就匿名，不能的記下缺失並隱藏（§7.1） |
| 合規預案 | 安裝包可以不帶某些或全部內建音源；這樣的安裝裡，外部的音源模組經使用者確認就能直接頂上那個音源的位置，不要求官方簽名（§5.1） |

2.0 的範圍只有音源外接。1.9 探索文件裡的 B / C / D 組和「internals 清零」留給 2.x。

## 2. 對兩份前期計劃的查漏補缺

**改掉的結論**

| 前期計劃的說法 | 最終決定 | 原因 |
| --- | --- | --- |
| main 入口也能註冊 provider，宿主生成跨程序代理（v2-plan §3.2） | 只由 client 入口註冊，main 入口當後端，經 `folium.rpc` 呼叫 | 契約里約 30 個同步成員在渲染熱路徑上被呼叫（`capabilities`、`getSongMetadata`、`playback.getAvailability(song)`、`externalPlayback.isStatusForSong` 在 500 ms 輪詢裡……），改成 IPC 不可行 |
| 每個音源要有獨立安裝產物和外部拉取地址（v2-plan 階段 D） | 內建副本 + 官方簽名覆蓋 | 使用者決定 |
| 模組介面分頁用游標（1.9 文件 A4、開放問題 4） | 保持 offset | 九家內建和宿主所有呼叫方都是 offset；探索頁已有自己的游標。token 分頁的模組用 kit 裡的換算函式 |
| 文字統一成 `FoliumLabel`（開放問題 3） | 公開契約收 `FoliumText`，適配層換成 i18next 的 key | 宿主界面全是 `t(key, params)`，不改界面 |
| 憑據經通用 secrets API 對映到舊位置 | 內建音源用 `api.legacy.store` + `api.seal`，各平台 `session.cjs` 原樣搬 | 舊會話是主 `config.json` 裡一個鍵存密文，帶明文 V1 遷移和「解不開時保留舊值」的語義，`modSecrets` 的形狀裝不下 |
| 內建模組打進 app.asar | 放 `resources/builtin-mods/`（extraResources） | 依賴閉包要裝成 `deps.asar`，asar 里不能再嵌 asar |

**兩份計劃都沒提到、必須補的**

1. `folia-mods:rpc` 沒有來源校驗（`electron/modSystem/modSystem.cjs:691-708`），現有平臺通道都有。憑據搬過去之前必須補上，否則是安全退化。
2. `loadAll` 每次啟用、停用、安裝都卸掉並重啟**所有** main 入口（`modSystem.cjs:276-282,348`）。QQ 的後端包一個程序只能起一次，網易的沒有關閉入口。必須改成差量過載。
3. 啟動時的三處一次性邏輯會在音源晚註冊時造成資料損失：選中的平臺被永久改寫成網易雲（`providerAccountController.service.ts:313-334`）；佇列裡不可播的歌被濾掉並持久化（`useSessionRestoreController.ts:120-170`）；帳號只在掛載時讀一次（`useAccountReads.ts:32-36`）。
4. 匯出視窗會把所有已載入模組的 client 再啟動一遍（`src/mods/export/modExportPage.tsx:121`），音源模組不該在那裡啟動。
5. 依賴閉包超出模組上限：網易 4778 個檔案 / 47.8 MB，QQ 2567 個檔案；上限是 2000 條目、單檔案 32 MB（`zipInstall.cjs:26-31`、`modDigest.cjs:17-20`）。
6. 網易雲的會話在渲染程序的 localStorage 裡、同步讀寫（`providerStorage.ts`），模組現有的 `folium.storage` 是非同步 IPC。
7. `webRequest.onHeadersReceived` 每個 session 只能有一個監聽器，媒體的跨域規則必須由宿主統一登記，模組不能各掛各的。
8. 歌詞改成原始文本軌之後，現有的 `lyricsSource.ts` 會丟七處行為（見 §4.5）。
9. 實驗介面 `platform.raw` 和許可權 `platform.netease.read/write` 依賴網易雲是內建的。
10. 94 個測試檔案直接 import 平臺目錄，88 個依賴「模組載入時已註冊」。
11. Cloudflare、Docker 仍要從根依賴引三個 API 包，根 `dependencies` 不能刪。
12. 條目種類開放和 `surface` 播放（這次新增的要求），兩份計劃都沒有。
13. 音源類模組要有自己的一套豁免（網路、儲存、簽名、載入與解除安裝的時序）。兩份計劃都把音源當普通模組，只想著給它加許可權；現有的限額（`net.fetch` 只有文本且上限 5 MB、資料檔案 1 MB、金鑰 8 KB、第一屏只等 1.5 秒、任一模組變動全部重啟）沒有一條適合音源。見 §5.2。
14. 單獨停用音源。v2-plan 只說「支援零音源執行」，沒說使用者怎麼關、關了以後佔不佔資源、資料怎麼辦；現在連內建的都關不掉。見 §5.3。
15. 跨音源功能的降級。本地歌匹配寫死「網易雲 → QQ → 酷狗」，歌詞首選來源預設 `qq`，歌詞來源表只有 `needsAccount`、`needsConfiguredProvider` 兩個開關（`lyricSources.ts:43-51`、`useLyricMatchSources.ts`），都沒考慮「這個平臺根本不在」。音源能停用以後這是必然出現的情況。見 §7.1。

## 3. 架構

```text
界面 / hooks / stores
        │
      omni.ts（唯一入口，不變）
        │
  providerRegistry（去掉靜態 import，加所有權與生命週期）
        │
  適配層 src/mods/folium/registries/sources.ts
  （能力定義 → 內部的 OnlineMusicProvider）
        │                          │
 folium.sources.register()     registerWebSources()
 （桌面：模組的 client 入口）      （網頁版：宿主的 Web Provider）
        │                          │
 sources/<id>/client ───┐   src/services/onlineMusic/web/<id>.ts
        │               └────── 共用 sources/<id>/core（純 TS）
   folium.rpc
        │
 sources/<id>/main（今天的 electron/<id>/，只用 api.*）
```

- 桌面上音源的渲染側程式碼和 omni 在同一個程序裡，同步成員照舊同步。
- 主程序側程式碼仍在 Electron 主程序裡 `require`，和今天一樣；模組是可信程式碼不是沙箱，這一點不變。
- 第三方音源的 id 仍是 `folium.<modid>.<name>`。內建音源的短 id（`netease` 等）只能由宿主的受信表認領（唯一的例外是 §5.1 的合規預案）。

## 4. 穩定契約：`folium.sources`

契約放 `src/mods/folium/sources/`（不依賴 React、store、DOM、Electron），併入 `mods/folium.d.ts` 和 `docs/folium/api.md` 的生成。內部的 `src/types/onlineMusic.ts` 保持為宿主的內部形狀，由適配層從公開契約對映過去；S0 的逐成員矩陣保證沒有成員漏掉。

### 4.1 註冊與能力模型

```js
folium.sources.register({
  id: 'radio', displayName: …, mark: { letter, color },
  itemKinds: { video: { lyrics: 'none' } },          // 可選，見 4.4
  capabilities: {
    'search@1': { searchSongs, searchAlbums, searchPlaylists },
    'playback.audio@1': { getAudioSource, audioQualityLevels, … },
    'lyrics@1': { getLyrics, … },
    'x.mymod.comments@1': { … },                      // 自定義能力
  },
});
```

- 標準能力 id：`search`、`songs`（按 id 取歌）、`playback.audio`、`playback.external`、`playback.surface`、`reports`、`lyrics`、`auth`、`library`、`catalog`、`recommendations`、`explore`、`mutations`、`covers`、`raw`。每個 id 帶版本，各有一個型別化介面，成員與內部契約的對應子介面一一對應（S0 矩陣）。
- 宿主按「實現了哪些能力、其中哪些成員在」推導介面開關，取代手寫的 `ProviderCapabilities` 布林表。隨帳號或執行環境變化的（Spotify 的外部播放、YouTube Music 的音質檔位）繼續用 getter，模組調 `handle.changed()` 通知宿主重算。
- 協商：`folium.sources.supports(id, version)`。宿主不認識的標準能力在模組那一行報一次警告後忽略；清單 `sources[].requires` 裡列的能力宿主沒有時拒絕啟用，不假裝支援。
- 自定義能力（`x.<modid>.<name>@n`）宿主不解釋，別的模組經 `folium.omni.capability(sourceId, id)` 取用。平臺特有的介面用現成的擴充套件點（`homeTabs`、`playerPanelTabs`、`stageLayers`、命令）。
- 加一种新能力 = 加一個能力 id、一個介面、宿主的一處消費方，不動已有能力。內建和外部走同一個入口。

### 4.2 播放的三种方式

| 能力 | 含義 | 宿主路線 |
| --- | --- | --- |
| `playback.audio@1` | 給出地址，聲音進宿主的音訊圖 | 現有的地址路線 |
| `playback.external@1` | 平臺自己的播放器在應用外出聲，宿主驅動並跟它的時鐘 | 現有的 `external` 路線，成員即 `OnlineExternalPlaybackProvider` |
| `playback.surface@1` | 模組把自己的媒體畫面（`<video>` 或 `ui.embed` 的嵌入頁）掛進播放頁上宿主託管的容器，宿主驅動並跟它的時鐘 | 複用 `external` 路線，加 `mount(container, ctx)` |

`surface` 的實現（建在 `src/services/onlineMusic/externalPlayback.ts` 上，它本身不認識平臺）：

- 路線值沿用 `'external'`，選路、傳輸、automix 閘門、預取與快取跳過、均衡器提示、影片匯出拒絕這些現成的分支原樣生效。
- 新增常駐的 `SurfacePlaybackHost`，挂在 App 根、與 `app.overlay` 同級、層級在播放頁之下，容器是它自己建的 ShadowRoot 盒子（S6 實現時沒用 `FoliumMountHost`：那是 React 裡按條目掛、帶 ctx 和主題的元件，`surface` 是按歌、跟路線事件掛的；隔離方式相同）。不能掛在 `VisualizerBackdrop` 裡：那一層是條件掛載的，解除安裝等於停播，iframe 被移動還會過載。
- `surface` 生效時播放頁不畫不透明背景（`VisualizerBackdrop.tsx:130` 已有 `renderBackground`），歌詞和字幕照常壓在畫面上。
- 播放頁不顯示（首頁、設定）時容器 `visibility: hidden`，聲音繼續；OBS、遙控、匯出視窗沒有畫面。主視窗重建時容器隨視窗銷燬，舊視窗交接前先把它的播放器暫停，新視窗按交接位置重新 `play(item, startSec)`。
- 2.0 只做聲音不進宿主音訊圖的形態（`audio: 'own'`）：均衡器、頻譜、automix、音訊快取、影片匯出按 `external` 現有的規則停用。把同文件 `<video>` 接進音訊圖留作以後的 `playback.surface@2`。
- 一個音源可以同時有幾種播放能力，由同步的 `routeOf?(item)` 按條目選；沒有它、答了沒實現的方式或拋錯時，按定義裡 `capabilities` 鍵序的第一種播放方式（S6 定的解讀；同時有 `audio` 和 `external` 又不寫 `routeOf` 的，寫在前面的生效）。有 `mount` 且 `routeOf` 答 `surface` 的歌走重新播放，不走 `adopt`，所以只做外部播放的音源不要給 `mount`。

### 4.3 歌曲 DTO

公開的 `FoliumSourceSong`：`id`、`publicId?`（別的模組經 `folium.omni` 看到的 id 與 `id` 不同時寫它：QQ 的數字 songid，維護者 2026-11-20 定保持遷移前的值；宿主播放、存檔、查歌仍用 `id`）、`title`、`artists[{ id, name, ref? }]`、`album?{ id, name, coverUrl?, ref? }`、`durationMs?`、`coverUrl?`、`aliases?`、`translatedTitles?`、`kind?`、`variant?`、`pureMusic?`、`video?`、`lyricIds?`（取代頂層的 `qqMid` / `kgHash`）、`row?{ id?, listenCount? }`、`replayGain?`、`data?`（即 `sourceRef.providerData`，只能是 JSON）。

- 平臺自己的欄位（網易雲的 `fee`、`privilege`、`noCopyrightRcmd`、`resourceState`，酷狗和 QQ 的內部 id）進 `data`。
- 適配層雙向轉換：往宿主方向，認領舊 id 的三家繼續寫頂層的 `qqMid`、`kgHash` 等，直到宿主的讀者（`lyricMatchSources.ts`、`autoMatchBestLyric.ts`、`onlineMetadataSearchService.ts`、`amllDbProvider.ts`）改讀 `lyricIds`；往模組方向，把已持久化的舊歌的頂層欄位折回 `data`。
- 歌手和專輯帶真實 id 和目錄引用，不再造 `<id>#artist0` 這種假 id。
- 「沒有 `sourceRef` 的舊歌算網易雲」（`appPlaybackGuards.ts:57-58`）是舊資料規則，留在宿主。

### 4.4 條目種類開放

- `SongResult` 加可選的 `itemKind?: string`，缺省是 `song`；`sourceRef` 仍是 `kind: 'online'`，歌曲鍵仍是 `online:<pid>:<mid>`，舊資料不用遷移，舊版本讀到新欄位會忽略。
- 音源在 `itemKinds` 裡為每種宣告特性（`lyrics: 'none' | 'own' | 'match'`、能不能喜歡、要不要上報）。宿主集中成一個 `itemTraits(song)`，歌詞取得與跨源匹配、automix、快取、聽歌上報、佇列行、紅心都問它，不在各處散落判斷。

### 4.5 歌詞

所有音源都交原始文本軌（穩定的 `FoliumLyricsResult`），由宿主解析；解密（QRC、KRC）留在模組裡。`src/mods/folium/lyricsSource.ts` 要補：

1. 按軌原樣回傳 `mainText` / `wordByWordText`（`chorusResolver.ts`、`onlinePlayback.ts`、`prefetchService.ts` 在讀）。
2. 選中逐字軌時 `isWordByWord` 置 true。
3. 純音樂標記和歌詞可以並存（波點）。
4. 翻譯軌和羅馬音軌可以帶自己的格式（汽水的翻譯是 KRC）。
5. 平臺軌直接走 `parseLyricsAsync(format, …)`，不走本地檔案的預處理；加一個 `folia` 格式給飛牛。
6. 副歌由宿主的 `chorusResolver` 統一做，用測試核對與 QQ 現在的結果一致。
7. 保留 `context.userId`、`getChorusRanges`、`getSearchAlias`、`getAlternateArtistName`、`prefersOwnWordByWord`。

`krcDecrypt` 被宿主的本地檔案解碼用到（`lyricFileDecoding.ts:13`），挪到 kit。

### 4.6 文字、圖示、錯誤、診斷

- 文字：清單加 `locales` 目錄，宿主把它註冊成 i18next 名稱空間（`ponderText.ts` 已是這個做法）。公開契約的文字欄位收 `FoliumText`：直接寫的字串、按語言的表，或 `folium.i18n.key('login.title', params)` 指向模組自己的語言表。適配層把三種都換成一個 key，宿主界面不改。zh-TW 由建置指令碼用 `dev/i18n/traditionalLocalePlugin.mjs` 的轉換生成。
- 圖示：lucide 名字，或模組目錄裡的圖片（`folia-mod://` 增加 `.svg/.png/.webp/.json`，帶 `nosniff`）。登入方式的圖示表（`loginMethodIcons.ts` 的建置時 glob）改成讀它。
- 錯誤：`folium.sources.error(code, message, { httpStatus, retryAfterMs, cause })`，`code` 取內部的 `ProviderErrorCode`；保留 `describeFailure`、`describeLoginFailure`。
- 診斷：模組交 `{ label, value }`，宿主清洗後生成帶標記的 `LoginDiagnosticLine`。
- 頁面內的同步儲存：`folium.sources.pageStore(sourceId)`，落在 localStorage 的 `online_provider:<id>:<key>` 上（就是 `providerStorage` 現在的鍵，內建三家不用改名）。

### 4.7 匿名可用性

跨音源功能（§7.1）要知道一個音源不登入能做什麼。`search@1`、`songs@1`、`lyrics@1` 各帶一個同步的 `access`：`'anonymous'`（不登入也能用，預設）或 `'account'`（要登入）；隨執行環境變的用 getter 加 `handle.changed()`。`lyrics@1` 另有 `crossSource?: { linesOnly?: boolean }`，宣告自己可以給別的平臺的歌和本地歌配歌詞；`songs@1` 另有 `metadataMatch?: boolean`，宣告可以給本地歌配線上資訊。這三項取代歌詞來源表裡寫死的 `needsAccount`、`needsConfiguredProvider`、`linesOnly`、`localMetadataIdentity`。

## 5. 模組執行時的改動

### 5.1 清單與信任層級

- `mod.json` 接受 `folium: 1` 和 `2`。只給 2 的新字段：`sources`（靜態宣告音源 id、名字、`requires`，不執行模組也能知道它提供什麼）、`locales`、`assets`、`secrets`（不掛在設定欄位上的金鑰槽，上限提到 64 KB）、`contexts`、`native`。
- 新層級 `builtin`：來自 `resources/builtin-mods/`（開發時是 `dist-mods/`）。不受模組系統總開關影響，不彈確認，預設啟用，可以單個停用（資料保留）；「這次不帶模組啟動」和視窗卡死詢問都不把它算進去；不算內容摘要，用應用版本當版本記號；不帶簽名檔案，也不驗簽名（§5.2 的簽名一行）。
- 覆蓋：`userData/mods` 里同 id 的副本要同時滿足官方簽名校驗通過（`verified`，不含先行測試）、版本更高、`folia` 範圍滿足、使用者確認過一次，才替代內建副本；否則繼續跑內建的，並在模組面板寫明原因。簽名只貼標籤這條不變數保留。
- 受信表 `electron/modSystem/builtinSources.cjs`：模組 id → 認領的短音源 id、舊 electron-store 鍵、舊 session 分割槽、舊 userData 目錄。只對內建副本和驗籤通過的覆蓋副本生效。儲存鍵一個都不改名，降級回舊版本登入還在。
- 無內建副本時的接管（合規預案）：以後如果因為合規要求，安裝包不能再帶某個或全部內建音源，同一份宿主照樣能用外部安裝的音源模組，不用為此另改宿主程式碼。
  - **安裝包自己宣告帶了哪些。** 建置時把隨包的內建音源 id 寫進 app.asar 里 `package.json` 的 `foliaBundledSources`（和現有的 `foliaReleaseChannel` 同一個做法，`main.cjs:4098`）。聲明裡沒有的 id，這個安裝就是「不帶」它，才走下面的接管。聲明裡有、`resources/builtin-mods/` 裡卻找不到的，算安裝損壞：報錯，不放行外部副本。沒有這個欄位的安裝包讀作九個全帶。
  - **不帶的音源由外部模組直接頂上。** `userData/mods` 裡的音源類模組在清單的 `sources[].claims` 裡寫明它要接的短音源 id、舊 electron-store 鍵、舊 session 分割槽、舊 userData 目錄，內容和受信表裡那一行相同。接管時 `claims` 必須是受信表那一行的子集：要接的 id 得在受信表裡，鍵、分割槽、目錄不能超出那一行（維護者 2026-11-15 定：以清單寫的為準的話，九個全帶的正常安裝裡第三方模組也能認領別家的舊登入、清掉別家的目錄）。不帶這個音源的安裝包如果連受信表裡那一行也不帶，現在一律拒絕接管；那種情況下怎麼核對清單寫的 `claims`（不能碰別家的舊鍵，也不能碰宿主自己的鍵和目錄），在 S8 做不帶內建音源的打包形態時定。它要接的 id 這個安裝不帶時，不算覆蓋：不要求官方簽名，也不要求版本更高。它按第三方模組的規矩啟用（模組系統總開關、啟用確認、內容摘要變了重新確認）；確認視窗另加一段，逐項列出它要接管的音源 id 和上面那些舊資料，寫明它會用上您在這個平臺已有的登入。確認之後它認領短 id，佇列、歷史、歌單裡 `online:<id>:…` 的歌和舊登入都接著用。
  - **簽名在這裡仍然只貼標籤。** 官方認證、先行測試、無簽名的都能接管，確認視窗照實寫。簽名不匹配的（簽過之後內容被改過）不讓接管，只能當普通的第三方音源，用它自己的 `folium.<modid>.<name>`。
  - **一個 id 只給一個模組。** 兩個模組要接同一個 id 時，先確認的那個拿到；後一個在模組面板寫明原因，由使用者在「設定 → 音源」裡換。
  - **安裝包又帶回來時。** 換成帶這個音源的安裝包後，內建副本優先；外部副本回到上面「覆蓋」那一條的規矩，官方簽名、版本更高才替代，否則不載入並寫明原因。兩邊用的是同一批舊鍵，來回切換登入都在。
  - **界面。** 不帶的音源，宿主介面裡不出現它的名字。零音源的空狀態和「設定 → 音源」各給一個「安裝音源模組」的入口，走現有的 zip 安裝；`npm run sources:pack <id>` 出的 zip 就是能這樣裝的包。

### 5.2 音源類模組的豁免

清單裡聲明瞭 `sources` 的 `folium: 2` 模組是**音源類模組**，和普通模組分開對待。普通模組的許可權和限額是按「給介面加點東西」定的，音源要保管登入、整天發請求、比介面先起來、比別的模組晚走，套那一套行不通。豁免按類別給，內建和第三方的音源都有；信任上的三件事（總開關、啟用確認、不帶模組啟動）不屬於豁免，仍然只有 `builtin` 層級免。簽名那一行兩種都有：不帶簽名、不驗籤只給內建副本，第三方的音源是不要求籤名，帶了照舊驗。

| 方面 | 普通模組（不變） | 音源類模組 |
| --- | --- | --- |
| 網路 | 要宣告 `net.fetch`；Node `fetch`；只有文本；回答上限 5 MB；時限 15 秒（最多 60 秒）；沒有 cookie 和分割槽 | 不用宣告。client 的 `folium.net.fetch` 和 main 的 `api.net.*` 走 Electron `net`：二進位制、流式、不設回答上限、時限由模組自己定、可用自己的命名分割槽、媒體規則和 `_media` 流。音源自己發出的請求不算進 `folium.omni` / `platform.raw` 那份每模組每分鐘 120 次、同時 8 個的額度（那是給呼叫音源的模組定的） |
| 儲存 | 要宣告 `filesystem.data`；一個 1 MB 的資料檔案；金鑰只能是設定欄位、每個 8 KB | 不用宣告。同步的 `folium.sources.pageStore`；清單 `secrets` 宣告的金鑰槽，每個 64 KB；`api.storage` 的上限提到 16 MB；`api.cache.dir()` 併入宿主的快取預算和清理。內建音源另有受信表裡認領的舊鍵（§5.1） |
| 簽名 | 帶簽名檔案的模組每次載入都對整個目錄算簽名摘要並驗籤（最多 2000 個檔案、合計 64 MB，超了算驗不了）；結果只貼標籤：官方認證、先行測試、無簽名、不匹配；儲存庫 `mods/` 裡的示範模組必須帶有效簽名，改了要重籤 | 內建副本不帶 `folium.sig.json`，載入時不算簽名摘要、不驗籤，面板裡標「內建」，不標「無簽名」：它隨安裝包分發，來源由安裝包保證，和 app.asar 裡的宿主程式碼一樣。`sources/` 的原始碼和 `dist-mods/` 的建置產物都不籤，改了不用重籤，也不進 `sampleMods.test.ts` 的簽名檢查。第三方的音源類模組不要求籤名：沒有簽名照樣能啟用、照樣拿到本表其餘各行的豁免；帶了簽名的照舊驗過貼標籤。只有一處仍然要簽名：`userData/mods` 裡的副本要覆蓋內建副本，必須官方簽名校驗通過（§5.1）。安裝包不帶這個音源時不算覆蓋，走 §5.1 的合規預案，不要求籤名 |
| 載入時序 | 按依賴順序逐個啟動；每個 5 秒算慢；第一屏對所有模組合計只等 1.5 秒；main 入口在建視窗之後啟動 | 自成一組、排在所有普通模組之前：main 入口在建視窗之前並行啟動，client 並行啟動；第一屏單獨等這一組（上限 3 秒），過了時限的繼續啟動，回來後選中的平臺、佇列裡的歌、保留的帳號自動恢復。普通模組不用寫 `depends`，啟動時音源已經在了 |
| 解除安裝與過載 | 任何一個模組啟用、停用、安裝都會讓全部 main 入口重啟；停用立刻解除安裝 | 只有它自己變了才過載，別的模組變動和視窗重建都不碰它的 main 入口。解除安裝排在所有普通模組之後；解除安裝之前宿主先停掉它名下正在放的歌（外部播放器和 `surface` 先交還），再等它的 `api.onBeforeUnload`（最多 3 秒）收尾；退出應用時等 `api.onBeforeQuit` |
| 開銷與出錯 | 每次呼叫計時，慢了在面板裡標「慢」；出錯提示使用者 | 渲染熱路徑上的同步成員不計時，只包一層 try/catch：拋錯時回這個成員的保守答覆、記一行日誌，不讀時鐘、不寫 store（維護者 2026-11-15 定：不接住的話，一個第三方音源拋錯就會冒到介面渲染裡，整個主視窗白屏）。音源方法失敗照舊是平常結果（只記一行、不提示），失敗的含義由 `describeFailure` 說 |
| 匯出視窗 | client 照常啟動 | 不啟動 |

第三方的音源類模組啟用時，確認視窗多寫一段：它提供哪些音源、會保管您在這些平臺的登入、不受網路和儲存限額約束、隨應用一起啟動。模組面板裡這一類單獨分組，標「音源」。

`folium:check` 對音源類模組不再因為沒宣告 `net.fetch`、`filesystem.data` 報錯；普通模組想拿這些豁免而去宣告一個空的 `sources`，清單校驗拒絕（`sources` 裡每一項必須在 client 裡真的註冊，啟動完還沒註冊的在模組那一行報錯並撤銷豁免）。

### 5.3 單獨停用一個音源

每個音源類模組（內建的也一樣）都能單獨停用，停用的音源不佔任何執行時資源：

- **不載入**：main 入口不 `require`（沒有後端程序、worker、本機埠、分割槽、記憶體），client 不匯入，語言表不註冊，媒體規則和 `_media` 路由不登記。差量過載保證開關一個音源不碰別的音源。
- **介面裡不出現**：音源切換器、登入視窗、搜尋來源、歌詞來源、本地歌匹配的平臺按鈕、命令面板裡它的命令都沒有它這一行。它在佇列、歷史、歌單裡的歌留著，標「音源未啟用」，重新啟用後恢復；選中的是它時按 §7 第一行處理。
- **資料**：停用不動資料。音源那一行另有「清除資料」：登出並刪掉它的會話（受信表裡認領的舊鍵和分割槽、`secrets`、`pageStore`）、`online_provider_<id>_*` 快取、`api.cache.dir()` 和模組資料目錄，列出要刪什麼、確認後執行。清除是單獨的動作，和停用、解除安裝覆蓋副本分開。
- **磁碟**：安裝包裡的內建副本留著（約定如此）；停用內建音源時，`userData/mods` 裡它的覆蓋副本一併不載入，可以單獨刪掉。
- **入口**：「設定 → 音源」新頁面（用 `src/components/modal/settings/kit/` 的控制元件），每個音源一行：開關、狀態、佔用（資料與快取）、清除資料。它不受模組系統總開關影響；模組面板裡的音源分組指向這裡。開關同時進命令面板（`settings-feature-integration`）。頁面、命令面板和引導頁裡音源一律用清單名；每行是同一種三點狀態控制元件，停用的音源記住它上次宣告的能不能只用於匹配，停用時也能直接切過去。
- **預設值**：啟用狀態存在主程序的 `mod-system` store 裡，內建音源沒有記錄時讀作啟用，所以升級的使用者九個全開。全新安裝的開箱引導加一步勾選音源，沒勾的寫成停用，清單裡標了 `keepForMatching` 的內建音源（網易雲、QQ）沒勾時寫成「只用於匹配」；用 `?skipStartup` 跳過引導時全開。全新 profile 由主程序記下欠著這一頁（`mods.sourcesOnboarding`），答完之前不執行任何音源模組，沒勾的平臺一次網都不聯；欠著時在設定或命令面板裡切任意一家算答過。
- **網頁版**：同一個開關表對 `registerWebSources()` 生效，停用的不註冊。

**只用于匹配。** 歌詞匹配和後設資料匹配絕大多數時候靠網易雲和 QQ：後設資料匹配只有網易雲、QQ、酷狗參加，不登入就能配歌詞的平臺也是這三家，AMLL 庫又要靠這兩家的歌曲 id。所以音源在啟用和停用之間多一個狀態，讓不用這兩家聽歌的人也留著匹配：

- **誰能用這個狀態**：聲明瞭 `lyrics@1.crossSource` 或 `songs@1.metadataMatch`、並且對應能力是 `access: 'anonymous'` 的音源（§4.7）。別的音源只有啟用和停用兩種。
- **介面裡不出現**：音源切換器、登入視窗、搜尋來源、首頁、探索頁、命令面板裡它的命令都沒有它。它只出現在歌詞來源（歌詞設定的首選來源、匹配視窗的頁籤）和本地歌匹配的平臺按鈕裡。它在佇列、歷史、歌單裡的歌和停用時一樣，標「音源未啟用」。
- **只做匿名的匹配**：只參加歌詞跨來源匹配和後設資料匹配（含 AMLL 庫要的按平臺搜出歌曲 id），不參加聯邦搜尋；一律按沒登入對待，不讀、不顯示它的帳號。已有的登入資料原樣留著，切回啟用後還在。
- **後端隨應用啟動**（維護者 2026-11-20 改定）：client 和 main 入口都和啟用時一樣在啟動時載入，啟用與只用於匹配互切不重啟那份副本。原先的做法是 main 入口推遲到 client 第一次調 `folium.rpc` 才啟動；桌面實測時網易雲後端冷啟動約 7 秒，歌詞自動匹配每家只等 3.5 秒，只用於匹配的網易雲第一次被用到必定超時，所以改掉。各家自己的後端仍可以在 main 入口里按需拉起（QQ 的程序內服務是第一次請求才起）。
- **預設值**：升級的使用者九個全開，不受影響。全新安裝的開箱引導裡，使用者勾的是「我用哪些平臺」；沒勾的裡面，清單標了 `sources[].keepForMatching` 的內建音源（網易雲、QQ）落到這個狀態，旁邊寫一句它的用途，其餘落到停用。`keepForMatching` 只對內建副本生效，宿主自己不寫平臺 id。
- **入口**：「設定 → 音源」裡能用這個狀態的音源那一行是三選一（啟用、只用於匹配、停用），其餘是開關。三種狀態之間切換都不需要重啟。
- **合規預案**（§5.1）下經確認接管的外部音源模組同樣可以設成只用於匹配；安裝包不帶、使用者也沒裝的平臺，匹配就沒有它。
- **網頁版**：同一個狀態表，只用於匹配的照常 `registerWebSources()`、介面裡不出現。

停用和啟用都不需要重啟應用。主程序裡已經 `require` 過的上游包留在程序記憶體裡直到退出這一點做不到完全乾淨：QQ 的後端包一個程序只能起一次，所以「停用後再啟用 QQ」要求它的 main 入口支援重新啟動（依賴放在 `deps.asar` 裡時 `purgeModuleCache` 按目錄清快取即可），遷 QQ 時用測試釘住。

### 5.4 要改的函式

| 位置 | 改動 |
| --- | --- |
| `discovery.cjs:20-35` | 加內建目錄，每個目錄帶 `tier`；`:94-101` 內建與使用者副本同 id 時都留下 |
| `manifest.cjs:199-228` | 新字段；`folium` 接受 1 和 2；有 `sources` 的記為音源類 |
| `foliumShared.json` | 版本 2.0；音源類的限額表（網路、儲存、時限）和普通模組的並列放在這裡，主程序和渲染程序讀同一份 |
| `modApi.cjs:15-18,173-188` | 許可權閘門和 1 MB 上限按類別取 |
| `netFetch.cjs:32-34` | 音源類不查 `net.fetch` 許可權，換成 Electron `net` 的實現 |
| `modSecrets.cjs:14-20,35` | 清單宣告的金鑰槽不用等 client 登記設定分割槽；上限按類別取 |
| `src/mods/folium/omni/requestQuota.ts` | 額度只記呼叫方，不記音源自己 |
| `src/mods/runtime/guard.ts:148-155` | 音源的同步成員不經 `timeFoliumMod` |
| `nodeEntry.cjs:183-191`、`modSystem.cjs:276-282` | 解除安裝順序：普通模組先、音源後；音源解除安裝前的停播與 `onBeforeUnload` |
| `approval.cjs:248-279` | `builtin` 預設啟用，不綁摘要 |
| `modSystem.cjs:289-335` `planMods` | 內建跳過摘要和驗籤（`:312` 的 `verifyModSignature`）；覆蓋規則 |
| `modSystem.cjs:82-88` `publicSignatureState`、`approval.cjs:287-307` | 簽名狀態加一種「內建」，面板按它顯示；啟用確認視窗對第三方音源類模組照舊寫簽名那一行 |
| `discovery.cjs:94-101`、`modSystem.cjs:289-335`、`main.cjs:4098` 旁 | 短 id 的歸屬按順序定：內建副本，驗籤通過的覆蓋副本，安裝包不帶這個音源時經確認接管的外部副本（§5.1 的合規預案）；讀 `package.json` 的 `foliaBundledSources`，聲明裡有而目錄缺失的報安裝損壞 |
| `approval.cjs:287-307`、`manifest.cjs:199-228` | 清單的 `sources[].claims`；接管的確認視窗多一段，列出音源 id 和要接的舊資料；簽名不匹配的不讓接管 |
| `modSystem.cjs:348` | `unloadAll()` 改成差量：目錄、摘要、啟用狀態都沒變的保留 |
| `modSystem.cjs:349-353,381-386,471-501,831` | 總開關、不帶模組啟動、啟用確認、`hasRunningMods` 都只管非內建 |
| `modSystem.cjs:411-431` | 內建先啟動、並行 |
| `nodeEntry.cjs:157-176`、`modSystem.cjs:411-431`、`mod-system` store | 音源的狀態是三種：啟用、只用於匹配、停用（§5.3）。只用于匹配的音源 client 照常啟動，main 入口推遲到它的 client 第一次調 rpc 時才啟動；清單的 `sources[].keepForMatching` |
| `modSystem.cjs:691-708` | 所有處理器加主視窗來源校驗 |
| `nodeEntry.cjs:157-176` | 暴露 ready：非同步 activate 沒註冊完時 client 的 rpc 等它，不再答 `rpc-not-found` |
| `modProtocol.cjs:98-128` | 靜態資源副檔名；`/_media/<name>` 路由到模組登記的流處理器，支援 Range |
| `clientLoader.ts:236-244` | 內建一組並行，第三方仍按序；匯出 `builtinSourcesSettled`；音源模組在 `export` 上下文不啟動 |
| `mainWindowStart.ts:67-90`、`bootstrap.tsx:40,98-103` | 第一屏先等內建組（單獨上限 3 秒），再給第三方 1.5 秒；網頁版改調 `registerWebSources()` |
| `main.cjs:6635-6645` | `createModSystem` 提到建視窗之前，內建 main 入口並行啟動，取代 `:6467-6468` 的兩個後端啟動 |

內建 client 約定在 `activate` 的第一個 `await` 之前就 `register`，用測試釘住。

### 5.5 main 入口的 `api` 新成員

九家主程序程式碼用到的設施歸併後的最小集合。除了標「內建」的兩行，其餘只要是音源類模組就能用（§5.2），普通模組沒有：

| 成員 | 用途 | 誰在用 |
| --- | --- | --- |
| `api.legacy.store`、`api.paths.legacy(name)`（內建） | 受信表裡認領的 electron-store 鍵和 userData 目錄 | kugou、qq、bodian、qishui、ytm、spotify、fnmusic、appleMusic |
| `api.seal` | safeStorage 封裝 | 同上 |
| `api.secrets`（清單宣告的鍵） | 第三方音源的會話 | 第三方 |
| `api.cache.dir()` / `requestPrune()` | 併入宿主快取預算的目錄 | spotify |
| `api.net.fetch`、`api.net.session(name)`、`api.net.resolveProxy` | Electron `net`、二進位制、指定分割槽、不帶 cookie | bodian、qishui、ytm、spotify |
| `api.media.allow(…)`、`api.media.serve(name, handler)` | 媒體請求頭與跨域規則（帶有效期、跟隨重定向）；`folia-mod://<id>/_media/…` 流，取代三個特權協議 | kugou、qq、bodian、qishui、ytm、spotify、fnmusic |
| 清單宣告的證書例外、歌詞中繼域名 | 啟用確認窗口裡列出 | kugou、qq |
| `api.windows.hidden()`、`api.shell.openExternal`、`api.dialog.pickFile`、`api.host.locale` | 沙箱視窗、瀏覽器登入、選檔案、語言 | ytm、spotify |
| `api.onBeforeUnload`、`api.onBeforeQuit`、`api.onPlayersOrphaned` | 解除安裝前、退出前收尾；主視窗沒了時暫停外部播放器 | ytm、spotify、appleMusic |
| `api.diagnostics.register(…)` | 後端狀態、診斷、自檢的域名；宿主補系統代理和網路記錄 | netease、qq |
| `api.native.load(name)` / `path(name)` | 留在應用裡的原生件 | spotify、appleMusic |

遷移各家時補進來的（都在 Source main API 預覽節裡，2026-11-20）：

| 成員 | 用途 | 誰逼出來的 |
| --- | --- | --- |
| `api.net.session(name).intercept(scheme, handler)`、`refusePermissions()` | 本分割槽的 http(s) 由本地應答、拒絕一切許可權請求；每個分割槽只調一次 | ytm 的沙箱頁 |
| `api.windows.hidden({ backgroundThrottling: false })` | 隱藏視窗的計時器不節流；視窗自己關了宿主就放手 | ytm |
| `_media` 地址的查詢引數 `once` | 每次請求新做的一次性 key；宿主比較兩個地址是不是同一個檔案時不看它 | ytm、spotify |
| `api.cache.legacyDir(name)`（內建） | 受信表 `legacyCacheDirs` 認領的、媒體快取目錄下的舊快取目錄；清除資料時一起刪 | spotify |
| `api.diagnostics.snapshot(sourceId)`、`selfCheck(sourceId)` | 登入診斷快照與自檢，宿主補應用環境、系統代理和網路記錄 | qq、netease |
| `api.legacy.store` 的寫入在模組停下之後不生效 | 清除資料後還在路上的請求不會把舊登入寫回 | kugou |
| 建置期的 `@folia/source-deps`（`depsRequire`） | main 與 worker 按路徑取本模組 deps 歸檔裡的檔案 | netease |

`api.native` 的名字由宿主的 `electron/modSystem/nativeFiles.cjs` 解析（伴侶程式、librespot 的包），檔案不存在當作不可用。主視窗把聽者設的媒體快取上限經第一方通道 `set-media-cache-limit` 告訴主程序，音源的 `requestPrune()` 不帶上限時照它修剪。

worker、子程序、本機 HTTP 服務用 Node 自帶的。遷完後 `main.cjs` 裡的平臺塊全部刪掉（`:158-205, 367-449, 3850-3929, 5054-5100, 5419-5427, 6430-6432, 6702-6720, 7378-7463`），`preload.cjs:172-198` 的平台通道和 `vite-env.d.ts` 裡對應的型別一起刪。

## 6. 儲存庫內的音源模組

### 6.1 目錄與邊界

```text
sources/<id>/
  mod.json  package.json  README.md（接原 UPSTREAMS.md 裡這一家的內容）
  core/     純 TS，只有 netease / kugou / qq 有：createSource(env)
  client/   activate(folium)；原 src/services/onlineMusic/<id>/
  main/     activate(api)；原 electron/<id>/
  locales/  zh-TW / en / ja / ko
  assets/
packages/folium-source-kit/   純 TS 的共用函式（exploreReads、listeningRank、fmModes、
                              登入與請求限流、krcDecrypt、offset 與 token 的換算）
```

- 新的 Dedicatus 規則：`sources/**` 不得 import `src/**`、`electron/**`；宿主只有 `src/services/onlineMusic/web/*` 可以 import `sources/*/core`。`sources/` 只對著 `mods/folium.d.ts` 和 kit 編譯。
- `docs/repository-layout.md` 裡「平臺的目錄名就是 `providerRegistry.ts` 登記的 id」改成 `sources/<id>/`。
- 測試仍放 `test/unit/`，路徑隨搬移批次改。

### 6.2 建置與打包

- 新指令碼 `dev/sources/build.mjs`，用 rolldown（已隨 Vite 8 在 `node_modules` 裡，提成顯式 devDependency；儲存庫裡沒有 esbuild）。
  - client：打成單個 `client.mjs`。
  - main：打成 `index.cjs`（網易雲多一個 `worker.cjs`），npm 依賴按下表處理。
  - 語言表生成 zh-TW，產物放 `dist-mods/<id>/`。
- 依賴：

  | 平台 | 做法 |
  | --- | --- |
  | netease、qq、kugou | 生產依賴閉包裝進模組目錄裡的 `deps.asar`，入口用 `createRequire` 取。三個上游庫都依賴真實的檔案佈局（改 `require.cache`、掃 `module/` 目錄、按包內路徑掛鉤子），不能打進 bundle |
  | bodian、qishui | 直接打進 `index.cjs` |
  | ytm | 三個 ESM-only 的包打成一個 `vendor.mjs` |
  | spotify | librespot 原生件留在應用裡（現有 `asarUnpack`），經 `api.native.load` 引用；`ws` 打進 bundle |
  | appleMusic | 伴侶程式留在 `resources/apple-music`，經 `api.native.path` 引用 |
  | fnmusic | 無依賴 |

- 打包：`package.json` 的 `extraResources` 把 `dist-mods/` 放到 `resources/builtin-mods/`；`files` 加排除規則，不讓那幾個上游包再進一份 app.asar。根 `dependencies` 保留（Cloudflare 的 QQ 入口還在用）。隨包帶哪些內建音源由建置引數 `FOLIA_BUNDLED_SOURCES` 決定（預設九個全帶，可以給一個子集，也可以給空）：它同時決定 `extraResources` 里放哪些、`foliaBundledSources` 寫什麼、受信錶帶哪幾行、app.asar 的排除規則。不帶的音源，安裝包裡沒有它的任何程式碼和名字（§5.1 的合規預案）。
- 官方簽名的覆蓋包單檔案上限提到 64 MB、總量 96 MB（網易雲的 `deps.asar` 約 48 MB）。新增 `npm run sources:pack <id>` 出 zip，簽名仍走 folium-compound 的 `tools/sign.mjs`。
- **實際做法與上面兩條不同的地方（S8，2026-11-20）**：
  - `extraResources`、app.asar 的排除規則、原生件與伴侶程式不寫在 `package.json` 里，由 `build.extends` 指向的 `build/bundledSources.mjs` 按 `FOLIA_BUNDLED_SOURCES` 算（排除規則來自 `dev/sources/packaging.mjs`）。只在 Windows x64 上打包冒煙過；macOS、Linux 由 Cielo 的 CI 建置通過，安裝後的行為沒驗證。
  - 受信表九行都留，不隨 `FOLIA_BUNDLED_SOURCES` 減：外部模組接管時要拿它核對舊登入。「安裝包裡沒有它的任何名字」做不到（受信表、註冊順序、原生件名、舊鍵遷移表、語言包裡的版本說明都有平臺名），程式碼和上游庫做到了不帶。
  - 64 MB / 96 MB 的上限落在 `zipInstall.cjs` 和 `modDigest.cjs`，對所有 .zip 安裝生效，不只是官方簽名的覆蓋包：安裝流程在驗籤之前分不出來。
  - `npm run sources:pack <id>` 還沒有；維護者 2026-11-21 定要做，在收尾補項裡（§14）。
  - ytm 的 vendor 檔案帶內容指紋（`vendor.<指紋>.mjs`）；打進 bundle 的包裡音源沒宣告的可選依賴一律當沒裝。
- 原生件隨應用走，覆蓋副本用 `folia` 版本範圍鎖住宿主。
- 開發：`dev:electron` 同時以 watch 方式跑 `dev/sources/build.mjs`；改了文件 → 產物指紋變 → 現成的 client 過載機制只過載那一個。

**動手前先驗證**：模組目錄裡的 `deps.asar` 能被 `createRequire` 和 Worker 正常讀取（Electron 對磁碟上任意 `.asar` 路徑的支援），做一個最小樣例。

## 7. 宿主去硬編碼

| 位置 | 改成 |
| --- | --- |
| `omni.ts:153-159`、`accountRules.ts:48-53`、`providerAccountController.service.ts:313-334` | 選中的音源不在時只在記憶體裡回落，不寫回；回來後自動恢復（與歌詞樣式的缺失條目規則一致）；零音源走空狀態，不拋錯 |
| `useSessionRestoreController.ts:83-170` | 等 `builtinSourcesSettled` 再恢復；音源不在的歌留在佇列裡標為不可播，不濾掉 |
| `useAccountReads.ts:32-36` | 訂閱 `omni.subscribeProviders`，對新出現的平臺補一次啟動讀取 |
| `DEFAULT_ONLINE_PROVIDER_ID`、`useSearchNavigationStore.ts`、`searchCommands.ts:106` | 沒有預設平臺；搜尋命令按已註冊的音源生成 |
| `utils/lyrics/lyricSources.ts`、`lyricMatchSources.ts` 的 `OWN_ACCESS` | 歌詞來源登入檔（穩定）：音源模組自己登記來源，`LyricProviderSource` 改成開放字串，已存的取值不變；來源不在時按缺失條目處理 |
| `utils/coverUrl.ts`、`coverCache.ts` | 能力 `covers@1`：必填的 `hosts`，加同步的 `sized(url, size)`、`identity(url)`；宿主只拿 `hosts` 裡那些主機上的封面地址去問它，每次給一份 URL 的副本（維護者 2026-11-15 定：不限主機的話它是全域性規則，能看到別的來源帶憑據的封面地址、改到共用的 URL 物件）；宿主只留通用規則 |
| `onlineMetadataSearchService.ts`、`LocalSongMetadataMatchDialog.tsx`、`localMusicService.ts:1429-1490` | 按「宣告能做本地歌匹配的音源」生成，順序取登入檔 |
| `App.tsx` 的 `useNeteaseLibrary`、`homeSources.ts:59` | 刪，走帳號層 |
| `folia_netease_scrobble`、`settingsCommands.ts:158-164` | 宿主的通用「聽歌上報」設定，按音源 id 存，網易雲讀舊鍵 |
| `electron/stageApi.cjs` | 搜索和按 id 取歌改問渲染程序的 omni；成功時線上格式不變。不帶 provider 的搜尋失敗時回通用的三條錯誤碼（主視窗不在、平臺拒絕、超時），原來的 `NETEASE_API_UNAVAILABLE`、`NETEASE_SEARCH_FAILED` 不再出現；它用的是 Folia 裡網易雲的會話，不再是主程序的匿名搜尋 |
| `electron/loginBackendIpc.cjs`、`networkRecorder.cjs` | 併入 `api.diagnostics` |
| `folium/platformRaw.ts`、許可權 `platform.netease.*` | 改經認領該 id 的音源的 `raw@1` 能力轉發，1.x 模組無感 |
| 四份語言檔案裡各約 190 個平臺自己的 key | 搬進各音源的 `locales/` |
| `src/assets/providers/*.svg` | 搬進 `sources/qq/assets/` |

### 7.1 跨音源功能的降級

三個功能會去問「不是這首歌自己的平臺」：聯邦搜尋（搜尋頁的多個來源）、後設資料匹配（給本地歌和 Navidrome 的歌配線上資訊）、歌詞跨來源匹配（自動匹配和手動匹配視窗，含 AMLL 庫按網易雲 / QQ 的 id 查）。音源能停用、也可能沒登入，所以每一處都按同一條規則走，規則只寫一遍：

新模組 `src/services/onlineMusic/crossSource.ts`：`participants(feature)` 回 `{ ready, skipped }`。對每個聲明瞭這項能力的音源，按順序判：

| 音源此刻的狀態 | 怎麼辦 |
| --- | --- |
| 啟用著，這項能力 `access: 'anonymous'` | 直接用，不管登沒登入 |
| 啟用著，`access: 'account'`，已登入 | 用 |
| 啟用著，`access: 'account'`，沒登入 | 跳過，原因 `needs-account` |
| 啟用著，`getAvailability()` 說沒配好或執行環境不可用 | 跳過，原因照它說的 |
| 只用于匹配（§5.3），功能是歌詞匹配或後設資料匹配，這項能力 `access: 'anonymous'` | 用，走匿名通道，不讀它的帳號 |
| 只用於匹配，其餘情況（聯邦搜尋，或這項能力要帳號） | 跳過，原因 `matching-only` |
| 沒啟用、沒裝、啟動失敗 | 跳過，原因 `not-enabled` |

- **隱藏**：`skipped` 裡的音源在搜尋來源、匹配視窗的頁籤、歌詞首選來源的選項、本地歌匹配的平臺按鈕裡都不出現，不畫成停用的一行。
- **記下缺失**：每個功能每次執行對每個被跳過的音源記一行日誌（`[crossSource] lyrics: qq skipped (not-enabled)`）。介面上只在使用者的選擇因此落空時說一句，說清是哪個來源、為什麼、去哪裡開（例如歌詞設定裡「首選來源 QQ 音樂未啟用，現在按下一個來源匹配」，帶一個跳到「設定 → 音源」的入口）；自動流程裡靜默跳過。
- **存著的選擇不改寫**：歌詞首選來源（預設 `qq`）、每首歌匹配到的歌詞來源、本地歌的 `onlineMetadata.source` 都保留原值；來源不在時生效的是順序裡下一個 `ready` 的，來源回來後自動用回它。已經快取下來的歌詞和後設資料照常顯示，只是不再去重新取。
- **順序**：沒有寫死的平臺順序。自動歌詞匹配按使用者的來源優先順序。後設資料匹配按聲明瞭 `metadataMatch` 的音源的登記順序，不跟歌詞來源優先順序：九家都在時就是 2.0 之前的「網易雲 → QQ → 酷狗」（首選歌詞來源預設是 QQ，跟著它排會把這個順序改掉）。其餘按註冊順序。
- **依賴別家 id 的步驟**：AMLL 庫按網易雲 / QQ 的歌曲 id 查。歌自己帶著這個 id（`lyricIds`）就直接查；要靠去那個平臺搜出 id 的，那個平臺被跳過時這一步跳過，不算失敗。
- **一個都沒有**：`ready` 為空時功能入口本身隱藏（搜尋頁只剩當前音源，匹配按鈕不出現），不彈錯。本地歌的資訊匹配視窗例外：它還管恢復本地資訊、標記純音樂、選封面，入口留著，只是頁簽為空、不發搜尋。
- 匿名呼叫用音源自己的匿名通道（網易雲的匿名 cookie、酷狗的裝置標識），宿主不替它造身份。音源不在場（沒裝、沒起來、沒就緒，或沒宣告這項能力）時，歌詞匹配和後設資料匹配由宿主的匿名保底按平臺自己的 id 頂替（歌詞來源登記表的保底層，`src/utils/lyrics/lyricSources.ts`）；使用者停用的平臺不頂替，聯邦搜尋不用保底。走音源還是走保底見 `src/services/onlineMusic/crossSource.ts` 頂上的第二張表。

涉及的呼叫方：`components/app/search/searchSources.ts`、`onlineMetadataSearchService.ts`、`LocalSongMetadataMatchDialog.tsx`、`localMusicService.ts:1429-1490`、`utils/lyrics/lyricMatchSources.ts`、`autoMatchBestLyric.ts`、`hooks/useLyricMatchSources.ts`、`sourcePriority.ts`、`providers/amllDbProvider.ts`、`navidromeSongMatch.ts`、`useLibraryPlaybackController.ts:1000-1041`、`electron/stageApi.cjs` 的搜索。

## 8. 網頁版

- 網頁建置不載入模組、不調 `activate`。`registerWebSources()` 用宿主的 `src/services/onlineMusic/web/<id>.ts` 註冊 netease、kugou、qq 三家，經同一個適配層。
- 這三家區分桌面與網頁的程式碼只在傳輸層和歌詞代理（約 40 處判斷，Provider 本身各 1 處），所以抽 `sources/<id>/core`：`createSource(env)`，`env` 注入傳輸、同步頁面儲存、文字、歌詞代理、診斷。桌面的 client 注入 `folium.rpc` 和 `folium.sources.pageStore`；網頁的 adapter 注入 `VITE_*_API_BASE` 的 HTTP 傳輸和 `providerStorage`。不留兩份分叉的實現。
- 其餘六家在網頁版不存在（現在是「執行環境不可用」的一行，以後是沒有這一行）。
- 合規預案（§5.1）對網頁版同樣生效：`registerWebSources()` 只註冊建置引數 `FOLIA_BUNDLED_SOURCES` 裡有的，沒有的那一家連 `sources/<id>/core` 都不打進包。網頁版沒有模組執行時，不帶的音源在網頁版就是沒有。
- `api-ts/`、`worker/`、`deploy/docker/` 不動。

## 9. Folium 1 兼容

- `folium: 1` 的模組照舊載入，介面凍結在 1.9，internals 和舊名字照舊標廢棄；`deprecated/` 里「Folium 2 刪除」的那份清單改期到以後的 major。main 在 `edge` 切出之後又發了 Folium 1.10（2026-11-18，`folium.theme`），凍結線隨之定在 1.10（2026-11-21，§10「main 到 `edge` 的同步」；程式碼裡是 `foliumOneVersion`），上面的「1.9」按 1.10 讀。
- 實驗介面 `omni.providers` 改成新登入檔上的一層薄殼，行為不變；文件裡指向 `folium.sources`。
- `mods/README.md` 改寫成 Folium 2 規範，去掉「2.0 前不要做完整音源模組」那段；新增 `docs/folium/sources.md`（開發指南、能力一覽、舊簡化音源的遷移）。`docs/folium/sources.md` 已有（S8）；`src/mods/README.md` 只做了定點修改，整篇改寫等凍結線定。
- 示範模組：`dev/folium/sample-source-full`（覆蓋每個能力族的契約測試音源）、`dev/folium/sample-video-source`（`playback.surface`）。

## 10. 實施階段

S0–S4 與試點平臺（bodian）在集成分支 `folium-2`（從 main 切，單獨的工作樹）上做，做完就交付到 `edge`，不等九家遷完。

**交付**（維護者 2026-11-14 定：介面先行，拆分隨後）

- **第一步，介面進 `edge`**：S0–S4 加 bodian 做完、下面「進 `edge` 之前」補齊後，在 main 上按當時最新的 main 切出 `edge` 分支，整合分支對 `edge` 開 PR（目標是 `edge`，不是 main）。波點一起走：它的提交裡夾著契約補充與測試夾具的改動，切不乾淨；帶著它也正好驗證安裝包裡內建模組這條路。這一步的驗收是 §11 裡不依賴九家遷完的條目（單測、啟動、音源類的豁免、打包）加波點一家的桌面實測。
- **進 `edge` 之前**：打包版實測（Windows 安裝包，macOS、Linux 的 CI 建置）；波點用真實帳號在大陸網路下實測（維護者 2026-11-14 已測：可以播放，其它功能正常）；`dev/folium/folium-2-member-matrix.md` §4 的歸屬由維護者確認（2026-11-14 已確認）；對整個分支做一次完整審查；加上「預覽」標記（見第二步）。
- **釋出**：`edge` 釋出到 Cielo（canary）的滾動更新通道（`.github/workflows/canary-pre-release.yml` 的 `rolling`）。同時改這個 workflow 里的 release note 模板，寫明四件事：這個版本用於 Folium 2 的釋出測試；普通使用者可以下載；意見回饋問題要打上 `folium2` 標籤；建議模組作者都下載這個版本測試自己的模組。
- **滾動版只由 `edge` 發**（維護者 2026-11-15 定）：滾動版固定發到 tag `cielo`，main 和 `edge` 都發的話 Cielo 使用者會在兩版之間來回升級。workflow 的 `ROLLING_BRANCH` 限定只有 `edge` 能發滾動版，別的分支的 rolling 自動降成分支版；main 上的這個檔案也要有同樣的改動。`edge` 合進 main 之后把它改回 main。
- **第二步，介面進 main**：原先定的是 `edge` 在 Cielo 上觀察一到兩個發版週期、維護者確認穩定後合進 main。維護者 2026-11-20 改定：不設觀察期，剩餘階段一路做到收尾，介面和九家音源到收尾時隨 `edge` 一起合進 main（合併仍要維護者發話）；在那之前 main 繼續維護 0.7.x，其余平台的 PR 都以 `edge` 為目標。`folium: 2` 的音源接口（`folium.sources` 與 main 入口給音源的 `api`）在 `docs/folium/` 和模組面板裡標「預覽」，寫明九家內建音源遷完之前可能變動；`folium: 1` 凍結在 1.9 的承諾不變。合進 main 之前做完下面「剩餘階段的順序」的全部各步。
- **第三步，拆分**：其餘八家（下面遷移順序的 2–9）和 S6–S8 剩下的部分在介面合進 main 之後做，一家一個 PR，先後見下面「剩餘階段的順序」。這些 PR 的目標是 main 還是繼續走 `edge`，由維護者在介面合併之後定；2026-11-18 評估時的建議是繼續先進 `edge` 走 Cielo，至少 kugou（第一個依賴歸檔）、appleMusic 和 spotify（原生件）如此，否則它們第一次到真實使用者手裡就是在 main 上。期間內建的靜態註冊與音源模組並存（執行時已經支援）。九家遷完、S8 做完後去掉「預覽」標記。
- **main 到 `edge` 的同步**：定期把 main 上的改動同步進 `edge`，由維護者手動觸發，不自動做。
  - 2026-11-18 的情況：`edge` 切出四天，落后 main 147 個提交（含 0.7.29）。試合併有 15 個檔案衝突：6 個是 Folium 接口文件（`src/mods/folium/contract.ts`、`src/mods/folium/api.ts`、`mods/folium.d.ts`、`docs/folium/api.md`、`electron/modSystem/foliumShared.json`、一個模組測試），4 個是語言包，3 個是 Dedicatus 的登記表，另有 `searchCommands.ts` 和 `vite-env.d.ts`。同一段時間平臺目錄只動了 5 個檔案。
  - 衝突集中在介面檔案上，是因為 main 上介面還在加（Folium 1.10），而下面的凍結清單隻管平臺檔案。建議 main 上每次動過 `src/mods/folium/`、`electron/modSystem/`、`mods/folium.d.ts` 就同步一次，不等到每周。
  - Folium 1.10 怎麼進 2.0：凍結線挪到 1.10（`folium: 1` 的模組在 2.0 宿主上讀到 1.10）。2026-11-21 維護者把這件交給編排會話定；定 1.10 是因為 `folium.theme` 已經隨 main 釋出，退回 1.9 要把它從 2.0 宿主里拿掉。

**合併紀律**：搬目錄的提交只做 `git mv`、單獨成組；平臺檔案正文儘量不動，只改接縫；每週把 main 合進來一次（`merge.renameLimit` 調大，`-X find-renames=30%`）。期間 main 上凍結：`src/types/onlineMusic.ts` 的簽名、`providerRegistry.ts`、`main.cjs` 的平臺塊、`preload.cjs` 的平臺通道、平臺目錄的增刪檔案；平臺內部修 bug 照常。這份清單隻管平臺檔案，介面檔案見上面「main 到 `edge` 的同步」。

| 階段 | 內容 | 門檻 |
| --- | --- | --- |
| S0 基線 | 把本方案存為 `dev/folium/folium-2-plan.md`；生成逐成員矩陣「內部成員 → 呼叫方 → 公開能力 → 測試」；`deps.asar` 最小樣例 | 矩陣裡沒有未歸類的成員 |
| S1 宿主容錯與去硬編碼 | §7 全部，含 §7.1 的 `crossSource`（這一步先用現有的靜態登入檔餵它） | 九個都在時行為不變；零音源能啟動；測試裡逐個拿掉平臺，三個跨音源功能都不報錯 |
| S2 執行時 | §5：來源校驗、差量過載、層級、音源類的豁免、單獨停用與只用於匹配、無內建副本時的接管、協議、清單 v2、`api` 新成員 | 現有模組測試全過；內建目錄為空時行為不變；普通模組的限額一條沒松 |
| S3 契約與適配層 | §4；`registries/sources.ts`；`omni.providers` 薄殼；生成器；`folium:check` 的音源檢查 | `sample-source-full` 不改宿主就能覆蓋每個能力族 |
| S4 建置與測試夾具 | §6；kit；`test/unit/helpers/builtinSources.ts`（掛進 `vitest.config.ts` 的 `setupFiles`，用測試 `env` 調各家 `createSource` 並註冊）；CI 規則改指向 | 建置產物能在開發版裡以 `builtin` 載入 |
| S5 遷移九家 | 順序見下；每家一組提交：純搬移 → Core 接縫（三家）→ client → main → 語言表 → 刪 `main.cjs` / `preload.cjs` / `vite-env.d.ts` 裡對應的塊。bodian 隨介面交付，其餘八家在介面合進 main 之後一家一個 PR（見上「交付」） | 每家遷完桌面實測通過 |
| S6 `surface` | §4.2、§4.4；`sample-video-source`。不依賴其餘八家，排在 netease 之后、appleMusic 之前（見下「剩餘階段的順序」） | 示範模組能在播放頁放影片，切歌、暫停、跳轉、視窗重建正常 |
| S7 網頁版 | §8，分兩段。骨架（`registerWebSources()`、網頁建置改走它）排在 kugou 之前；netease、kugou、qq 各自的 Core 與網頁適配隨各自的遷移 PR | 網頁建置不含 Electron 與模組載入器，三家可用；三家遷移期間網頁版一家不缺 |
| S8 收尾 | 分三段（見下「剩餘階段的順序」）。介面進 main 之前：登入檔順序、「設定 → 音源」頁面。netease 與 qq 遷完之後：開箱引導的勾選（含只用於匹配的三選一和引導裡的預設落點）、覆蓋機制與上限。最後：不帶內建音源的打包形態（`FOLIA_BUNDLED_SOURCES`）；刪 `providerRegistry.ts` 的靜態 import；文件；`docs/repository-layout.md`；去掉音源介面的「預覽」標記（見上「交付」） | §11 全部通過 |

**遷移順序與各自逼出的宿主設施**

| 序 | 平台 | 逼出來的 |
| --- | --- | --- |
| 1 | bodian（試點） | 適配層、rpc、`legacy.store` + `seal`、`net`、媒體規則、語言名稱空間、歌詞軌補充、測試夾具。它引用的宿主模組最少，主程序只有 176 行，卻覆蓋登入、曲庫、歌單改動和媒體跨域 |
| 2 | qishui | FM 模式、探索頁、診斷的 kit；翻譯軌格式 |
| 3 | fnmusic | `_media` 流、登入表單 |
| 4 | kugou | 第一個 `deps.asar`、第一個 Core、證書例外、歌詞中繼、憑據寫入點登記 |
| 5 | qq | 程序內服務、狀態推送、診斷與自檢、歌詞來源註冊 |
| 6 | netease | worker、去掉預設平臺、`stageApi`、聽歌上報設定、`raw@1` |
| 7 | ytm | 命名分割槽、隱藏視窗、瀏覽器登入、退出前收尾、帶 Range 的流 |
| 8 | appleMusic | 原生路徑、外部播放、孤兒暫停、視窗交接、打包指令碼改路徑 |
| 9 | spotify | 原生載入、快取目錄與共享清理、迴環 OAuth、`keepAudio` |

**剩餘階段的順序**（維護者 2026-11-18 定；八家內部的先後不變，變的是 S6–S8 插在哪里）

1. **同步 main → `edge`，重發一版 Cielo。**（已做：PR #1305 于 2026-11-20 合進 `edge`，同日從 `7a23e83a5` 重發滾動版。）當時的滾動版還是 `a3c5e1dd0`，不含 0.7.29。同步時定 Folium 1.10 的去處（見上「main 到 `edge` 的同步」）。
2. **在 `edge` 上補三件。**
   - **登入檔順序**：遷成模組的音源按遷移前靜態註冊的順序排，不按 client 起來的先後。不做的話每遷一家它就排到最後，切換器、登入視窗、搜尋命令的順序會跟著變八次，測試裡的順序斷言也要各改一遍。
   - **「設定 → 音源」頁面**（從 S8 提前）：停用與只用於匹配的執行時在 S2 就有了，對宿主靜態註冊的平臺同樣生效（`omni.ts` 按 `sourceStates` 過濾），但介面裡沒有入口，觀察期測不到。S1 留下的「跳到設定 → 音源」的入口、接管與覆蓋的提示（`claim-unconfirmed` 等）一起做。還沒遷的幾家能做到哪一步開工時先核對（停用是不是只在介面上不出現、後端照舊隨應用啟動；清除資料能不能按受信表執行），做不到的在頁面上寫明。
   - **三個真實上游庫的依賴歸檔樣例**（只做樣例，不遷移）：netease、kugou、qq 的生產依賴閉包各打成 `deps.<指紋>.asar`，在打包版里載入並起各自的後端（網易雲的 worker、QQ 的程序內服務）。Windows 本機實測，macOS 和 Linux 在 CI 上至少跑到載入成功。這是 §13 剩下最大的未驗證前提，照原來的順序要到第 4 家才第一次碰到；不成立的話 §6.2 的打包做法和覆蓋包的上限都要改。
3. **（維護者 2026-11-20 取消）** 原先是「再觀察一個發版週期，介面合進 main」。現在不設觀察期，第 2 步做完直接接第 4 步，接口到第 8 步收尾時一起合進 main。合併推後，main 上介面還在變的那段時間變長，main → `edge` 的同步要更勤（見上「main 到 `edge` 的同步」）。
4. **qishui → fnmusic。** 兩家都只在桌面，逼出來的 kit 和 `_media` 流后面几家都要用。
5. **網頁版骨架 → kugou → qq → netease。**
   - `edge` 上還沒有 `registerWebSources()` 和 `src/services/onlineMusic/web/`，網頁版靠的是 `providerRegistry.ts` 的靜態註冊，而遷一家要刪它的靜態註冊。bodian、qishui、fnmusic 只在桌面，刪了不影響網頁版；這三家網頁版在用，骨架不先到位的話，從 kugou 的 PR 起網頁版會缺它們。
   - 三家各自的 Core 與網頁適配隨各自的 PR，每個 PR 合完網頁版都要建置一次確認它還在。
   - 三家遷完之後做開箱引導的勾選和覆蓋機制與上限。前者要網易雲和 QQ 已經是模組（全新安裝沒勾的這兩家落到只用於匹配，後端要能推遲啟動）；後者要有帶依賴歸檔的音源才有東西可測。
6. **S6 `surface`。** 契約裡 `playback.surface@1` 的型別 S3 已經有了，宿主的 `SurfacePlaybackHost` 和 `itemTraits` 還沒有。排在 appleMusic 之前，因為兩邊都要動視窗交接：appleMusic 實現了 `adopt`，S6 要在 `useElectronWindowPlaybackHandoff.ts` 裡給 `surface` 加重新播放那一支（§13）。它不依賴其餘八家，也可以單獨一條線和第 4、5 步並行。
7. **ytm → appleMusic → spotify。**
8. **收尾**：S8 的最后一段；做完后 `edge` 合進 main（「交付」第二步）。

**進度（2026-11-20，補項見 §14 的 2026-11-21 各段）**：第 2、4–8 步都已做完，九家平台全部是 `sources/<id>/` 下的音源模組。`edge` 推到 `7da6f50cd` 並從它發了 Cielo 滾動版（0.7.29-alpha.1795177495，四個平臺建置通過）；之後開發版桌面實測發現的問題另有一組修復。還沒做的只有維護者要定的幾件：去掉「預覽」標記、凍結線、`edge` 合進 main。實施中與本文不同的地方和待定事項匯在 §14。

**CI 要改指向的**：`dev/dedicatus/rules.mjs`（D110 加 `sources/**`，加新邊界規則）、`providerRegistration.test.ts`（D122 改讀 `sources/*/mod.json`）、平臺點名的登記表 `dev/dedicatus/platformNamePlaces.mjs`（D123）、`credentialWriters.mjs`（D604）、`ipcChannels.mjs`（D605，刪九個通道並改正 `folia-mods:rpc` 那條的說法）、`storageKeys.mjs`（D507）、`authMembers.test.ts`（換成從矩陣生成的一致性測試）、`providerName.test.ts`、`traditionalMainProcessText.test.ts`。`sampleMods.test.ts` 只掃 `mods/`，`sources/` 不受簽名要求影響，另加一個內建清單校驗測試。

實現按 `development-workflow` 走：每組提交自檢，S 階段結束時派獨立子代理審查。

## 11. 驗收

- **契約等價**：矩陣加型別檢查；內建和外部對同一個操作給出同樣的身份、結果、錯誤。歌詞用錄下來的平臺答覆做快照對比（舊路徑的 `LyricData` 對新路徑）。
- **單測**：`NODE_OPTIONS=--no-experimental-webstorage npm run test:unit`、`npm run typecheck`、`npm run dedicatus`、`npm run lint`、`npm run folium:check dev/folium/sample-source-full`。
- **啟動**：音源晚到、被停用、零音源三種情況下，選中的平臺、佇列、保留帳號都不丟（單測加桌面實測）。
- **桌面實測**（`run-desktop` skill，隔離 profile）：每家登入、搜尋、播放、歌詞、歌單、退出登入；從 0.7.x 的 profile 升級後登入還在，再降級回去也還在；停用和重新啟用一個音源時其它音源的後端不重啟。
- **外部播放與 `surface`**：暫停、恢復、跳轉、自然結束、單曲迴圈、視窗重建、程序退出；不重複切歌、不雙重出聲。
- **音源類的豁免**：`sample-source-full` 不宣告 `net.fetch`、`filesystem.data` 也能發二進位制請求、存超過 1 MB 的資料；啟用、停用一個普通模組時它的 main 入口不重啟；停用它時正在放的歌先停、`onBeforeUnload` 被等到；普通模組照舊被 5 MB、1 MB、許可權閘門攔住。內建音源的目錄裡沒有 `folium.sig.json` 也照常載入，面板裡標「內建」；`sample-source-full` 不帶簽名能啟用、能拿到上面的豁免。
- **單獨停用**：逐個停用九個內建音源，每次確認它的後端程序、worker、本機埠都沒有了（主程序裡求值檢查），切換器、登入視窗、搜尋來源、歌詞來源裡沒有它，別的音源沒有重啟；佇列裡它的歌標「音源未啟用」，重新啟用後能放；「清除資料」之後重新啟用是未登入狀態；升級來的 profile 九個全開，全新 profile 按引導裡勾的來。
- **只用于匹配**：把網易雲和 QQ 設成只用於匹配。切換器、登入視窗、搜尋來源、首頁、命令面板裡都沒有它們；沒登入的情況下給本地歌配歌詞、配線上資訊能成功，AMLL 庫按 id 查能成功；它們的 main 入口和啟用時一樣隨應用載入（2026-11-20 改定，原先要求匹配發生之前主程序裡沒有它們的後端），第一首本地歌的匹配不因後端冷啟動超時；它們在佇列裡的歌標「音源未啟用」；切回啟用後原來的登入還在；聯邦搜尋裡沒有它們。全新 profile 在引導裡一個都不勾時，網易雲和 QQ 是只用於匹配，其餘七個是停用，答完引導之前沒有任何音源在執行；升級來的 profile 九個全開。`crossSource` 的單測覆蓋新增的兩種狀態。
- **跨音源降級**：`crossSource` 的單測覆蓋表裡五種狀態；桌面上停用 QQ 後，歌詞首選來源仍存著 `qq`、匹配落到下一個來源、設定裡說明了原因，重新啟用後用回 QQ；停用網易雲、QQ、酷狗後本地歌資訊匹配視窗的頁簽為空、不發搜尋（入口留著）；九家都在時後設資料匹配的順序是網易雲、QQ、酷狗；只留一個不登入的網易雲時聯邦搜尋和歌詞匹配走匿名成功。
- **覆蓋**：乾淨的安裝版上放一個官方簽名的更高版本，確認後生效；未簽名、版本更低、`folia` 範圍不符的都繼續跑內建副本。
- **合規預案**：用 `FOLIA_BUNDLED_SOURCES` 出兩個安裝包，一個九個都不帶，一個只不帶 QQ。前一個啟動是零音源的空狀態，安裝包裡搜不到任何平臺的程式碼和名字；裝上 `sources:pack` 出的未簽名 zip 並確認之後，音源以短 id 出現，從九個全帶的舊版本升級來的 profile 裡登入還在、佇列裡的歌能放。後一個其餘八家照常，QQ 由外部副本接管。聲明裡有而目錄被刪掉的，報安裝損壞、不放行外部副本；簽名不匹配的不讓接管；兩個模組搶同一個 id 時只有先確認的拿到；換回九個全帶的安裝包後，未簽名的外部副本不再載入，登入還在。
- **打包**：按 `local-windows-installer-build` 的做法出 Windows 安裝包，確認 `resources/builtin-mods/` 齊全、app.asar 裡沒有重複的上游包。
- **網頁版**：`npm run build` 後三家可用，包裡沒有 Electron 和模組載入器的程式碼。
- **版本組合**：`folium: 1` 的現有示範模組和 `test/fixtures/folium-1.5-mods/` 照舊通過。

Windows 以外的系統、Apple Music 的 DRM、Spotify Soloist 以對應系統上的真實執行為準；沒有實測的寫進交付報告，不統稱通過。

## 12. 風險

1. **長分支合併**：`main.cjs` 八千多行、平臺程式碼約 1.7 萬行都還在變。靠 §10 的合併紀律和凍結清單控制。
2. **啟動回退**：§7 前三行任何一處漏掉都會改掉使用者的選擇或丟佇列，S1 必須先做完並有測試。
3. **舊會話儲存**：各平台 `session.cjs` 原樣搬，不重寫。
4. **依賴打包**：`deps.asar` 的做法要先過最小樣例；網易雲的摘要計算會整檔案同步讀入，內建跳過摘要和差量過載是前提。
5. **`builtin` 按目錄給信任**：按使用者安裝時該目錄可寫，和 app.asar 現在的處境相同，不比現狀差；內建副本不簽名、不驗籤靠的也是這一條。覆蓋副本必須驗籤加確認。
6. **豁免是按清單宣告給的**：第三方模組宣告 `sources` 就拿到不限額的網路和儲存。模組本來就是可信程式碼、許可權不是安全邊界，這沒有改變信任模型；靠啟用確認視窗寫明、空宣告被拒、上架審查來約束。
7. **同步成員跨模組邊界**：熱路徑上不計時，只有一層 try/catch 接住拋錯、回保守答覆（§5.2）；模組 bundle 裡不能自帶第二份 i18n 或 zustand，用宿主注入的。
8. **影片站**：Electron 不帶 Widevine，帶 DRM 的站點在嵌入頁裡放不了；嵌入頁不可見時可能自己暫停。寫進 `surface` 的文件。
9. **合規預案放寬了「短 id 只歸受信表」**：安裝包不帶某個音源時，未簽名的外部模組經確認就能拿到那個音源的舊登入。放寬的條件是安裝包自己的宣告，它在 app.asar 裡，和宿主程式碼同等可信；九個全帶的正常安裝包裡這條路走不通。模組本來就是可信程式碼，確認視窗逐項寫明它接管什麼。預案只管模組這一層：根 `dependencies` 裡給 Cloudflare、Docker 用的三個 API 包，`api-ts/`、`worker/`、`deploy/docker/` 裡的平臺入口，都不在它的範圍內，真到那一步要另行處理。
10. **只用于匹配靠的是匿名通道**：平臺對匿名請求限流或收緊時，匹配會變差或失效，和現在不登入的使用者處境相同；這個狀態不替使用者登入，也不借用已有的登入。後端隨應用啟動（2026-11-20 改定），代價是只用於匹配的音源也佔著它的工作執行緒和本機埠；原先推遲到第一次匹配才啟動，那一次匹配會因冷啟動超時。

## 13. 未驗證、動手時要先確認的

- `deps.asar` 在模組目錄裡被 `createRequire` 和 Worker 讀取（S0 的最小樣例）。
  - **S0 結果（2026-11-13）：四項前提都通過。** 樣例是 `test/manual/folium2DepsAsarProbe.cjs`，在儲存庫根目錄跑 `node test/manual/folium2DepsAsarProbe.cjs`；這次是 Electron 43.7.5 / Node 24.21.0 / win32-x64，退出碼 0。樣例包用 `@electron/asar` 打成 `deps.asar`，有 9 個檔案、三層目錄：入口相對 `require` 別的檔案、用 `readdirSync` 掃 `module/` 目錄再逐個 `require`、用 `readFileSync` 讀一個 JSON、再 `require` 裡一層 `node_modules` 的包。檢查在 Electron 主程序裡做，不開視窗，用隔離的 `--user-data-dir`。
    1. `createRequire(<模組目錄>/deps.asar/node_modules/_)` 載入這個包：**通過**。輸出：`載入自 deps.asar\node_modules\folium-probe-dep\index.js；require.cache 裡這個目錄下 5 條`。
    2. 從 asar 裡面的路徑起 `worker_threads` 的 Worker：**通過**。輸出：`Worker 入口 deps.asar\node_modules\folium-probe-dep\worker.js，回答 sum=5 modules={"alpha":"alpha","beta":"beta:42"}`；`workerData` 也傳到了。
    3. 模組目錄在應用目錄之外（系統臨時目錄裡的 `userData/mods/probe`）：**通過**。第 1、2、4 項在這個位置的輸出和在應用目錄裡面那一遍相同。
    4. 清掉 `require.cache` 裡這個目錄字首的條目之後重新載入：**通過**。輸出：`清掉 5 條後重新載入，得到新例項`。清之前再 `require` 一次拿到的是同一個例項。
  - 樣例順帶驗了三件不在前提裡的事：
    - **通過**：Worker 的入口在磁碟上（模組目錄裡的 `worker.cjs`），線上程裡用 `createRequire` 讀 asar 裡的依賴。§6.2 給網易雲設想的 `worker.cjs` 是這種形態。
    - **不通過：`deps.asar` 在原路徑被換成新內容之後重新載入。** 把它換成檔案佈局不同的新歸檔，清掉 `require.cache` 再載入，拋 `Unexpected string`。原因是 Electron 按路徑把歸檔的檔案表快取到程序結束，讀新檔案時用的還是舊的偏移。同一份新內容換一個檔名（`deps.v2.asar`）就能讀到。受影響的有三種情況：應用開著時升級覆蓋副本（§5.1）、開發時 watch 重建了依賴（§6.2）、停用到再啟用之間依賴換了版本（§5.3）。**建議**：歸檔的檔名帶上內容指紋（例如 `deps.<hash>.asar`，由 `index.cjs` 或 `mod.json` 指過去），內容變了路徑就跟著變；覆蓋副本原地升級這種做不到換名的場合，提示重啟後生效。檔案沒變時清快取過載沒有問題，就是上面第 4 項。
    - **主程序裡打過補丁的 `fs` 讀不了 `deps.asar` 這個檔案本身。** `fs.statSync` 說它是目錄；`fs.readFileSync(<模組目錄>/deps.asar)` 和以它為源的 `fs.copyFileSync` 拋 `ENOENT`；用 `readdirSync` 列模組目錄時它仍然是檔案。`electron/modSystem/modDigest.cjs:81` 算摘要時對列到的每個檔案做 `fs.readFileSync`，遇到 `deps.asar` 會拋錯；安裝、複製、算佔用的程式碼同理。**建議**：模組系統裡讀寫模組目錄檔案的程式碼（`modDigest.cjs`、`modSignature.cjs`、`zipInstall.cjs`、`modFiles.cjs`、`discovery.cjs`）在 S2 改用 `original-fs`，並加一條模組目錄裡帶 `.asar` 檔案的測試。
  - 執行時 Electron 打印一行 `[DEP0180] DeprecationWarning: fs.Stats constructor is deprecated`，出自它自己的 asar 包裝層，不影響結果。
  - **沒有驗證到的**：打包後的安裝版（宿主程式碼在 `app.asar` 裡、內建模組在 `resources/builtin-mods/`）；macOS 和 Linux；三個真實的上游庫（它們改 `require.cache`、按包內路徑掛鉤子）放進 asar 之後的行為，樣例包只模擬了「掃 `module/` 目錄」這一種。
  - **後續（2026-11-18 核對）**：上面兩條建議都已落地。模組系統經 `electron/modSystem/rawFs.cjs` 用 `original-fs` 讀寫模組目錄；`dev/sources/build.mjs` 把歸檔命名為 `deps.<指紋>.asar`。打包版在 Windows 上實測過（進 `edge` 之前的收尾），但到那時還沒有任何一家用依賴歸檔，波點的依賴是直接打進 `index.cjs` 的。三個真實上游庫的驗證提到 qishui 之前做（§10「剩餘階段的順序」第 2 步）。
- `adoptExternalPlayback` 在音源沒有實現 `adopt` 時是否乾淨地落到重新播放（`surface` 依賴這一點）。
  - **S0 結論（2026-11-13，讀程式碼得出，沒有執行）：過程是乾淨的，但落到的是「停在原位置、暫停」，不是重新播放。**
  - 音源沒有 `adopt` 本身不出問題。`omni.adoptExternalPlayback`（`src/services/onlineMusic/omni.ts:1135-1137`）用可選鏈調它，沒有就什麼都不做。接手的判斷在 `src/services/onlineMusic/externalPlayback.ts:595-647`，不靠這個成員：它問一次 `getStatus`，再用 `isStatusForSong` 看播放器裡是不是這首歌。Spotify 現在就是有 `externalPlayback`、沒有 `adopt` 的內建音源；它的播放器（Soloist）活過視窗重建，狀態對得上，接手照常完成。
  - 播放器裡不是這首歌、或者 `getStatus` 拋錯時，`adoptExternalPlayback` 回 `false`，路線退回 `web`。呼叫方（`src/components/app/playback/restore/useElectronWindowPlaybackHandoff.ts:386-401`）接著調 `releaseUnclaimedExternalTrack` 把播放器暫停（暫停失敗只記日誌，`externalPlayback.ts:726-733`），把播放狀態設成暫停、不自動播放。歌留在原來的位置，使用者按播放時由正常的播放路徑從那個位置開始（`restorePlaybackSource.ts:382-399`）。全程不拋錯，不會雙重出聲。
  - 所以 §4.2 說的「新視窗按交接位置重新 `play(item, startSec)`」現有程式碼做不到。`surface` 的容器隨視窗銷燬，新窗口裡一定走到「沒有可接手的」這一支，結果是暫停。**建議**：S6 在這一支加一段，只對 `surface` 路線生效：交接快照說當時在播、接手回了 `false`，就按交接位置調一次 `play`；`external` 路線（Spotify、Apple Music）保持現在的暫停，免得和還在出聲的外部播放器搶。另外 `surface` 的 `getStatus` 在沒有掛載任何東西時要回「沒有曲目」（`mediaId` 為空）而不是拋錯，這樣日誌裡不會每次重建都多一條警告。
- 各平臺依賴閉包的檔案數和體積是按當前 `node_modules` 量的，換版本後重量。

## 14. 實施記錄：與本文不同的地方、待定的事（2026-11-20）

九家遷完、S8 收尾做完之後彙總。各處正文裡已經就地改了的（只用於匹配隨啟動載入、引導答完前不執行音源、`publicId`、`surface` 的容器與 `routeOf` 的缺省、§5.5 補進來的成員、§6.2 打包的實際做法）不在這裡重複。

**別的模組看得見的變化**

- `folium.omni.listProviders` 裡網易雲的 `shortName` 隨語言變（英文 NetEase，中文網易雲）；遷移前是固定的。
- 宿主一側網易雲的歌、集合、使用者 id 都是文字（`'42'`），舊的數字 id 照讀；`folium.omni` 給出的歌 id 與遷移前相同。
- QQ 歌的 id 仍是數字 songid（`publicId`），songmid 也能解析。
- 純音樂只交 `isPureMusic`，`omni.getLyrics` 仍是空行。
- main 入口不應答時，Apple Music、ytm 的錯誤碼是 `network`，遷移前沒有 preload 橋時是 `unavailable`。

**行為上和遷移前不一樣的**

- 停用 Spotify 期間它在媒體快取目錄裡的快取不計入預算，「清除快取」清不到，要用「清除資料」。
- Soloist 選程式時預設開啟使用者目錄下的 `Downloads`，不是系統登記的下載目錄（契約裡沒有下載目錄）。
- 酷狗的 `api.media.allow` 只放 media / xhr / image 與 GET / HEAD / OPTIONS，比原來 `main.cjs` 裡的規則窄；媒體錯誤日誌沒承接。
- 網頁版裡遷移前存下、未過期的 http 酷狗地址不再被宿主升成 https（播放失敗會重新取地址）。
- fnmusic 被外部模組接管後，舊的 `folia-fnmusic://` 地址答 404，不轉交。

**S6 沒做到本文寫的**

- `itemKinds` 沒有 `label` 欄位；種類的顯示名以後要加時連同版本號一起定。
- 畫面只在外部播放事件來時同步：音源被登出或 `routeOf` 的答案中途變了，要等下一次狀態（約 500 ms）才卸下。
- 見過一次沒復現的：影片自然結束後下一首宿主音訊的歌沒有自動開始。

**宿主裡還認得平臺的地方**（本文的目標是隻剩受信表和註冊順序）

- `src/mods/folium/registries/sourcePageStore.ts` 的舊 localStorage 鍵遷移表（ytm 一條、網易雲兩條）。挪進受信表還是留在這裡，待定。
- `electron/modSystem/nativeFiles.cjs` 的原生件名字表。
- `localMusic.kugouSource`（本地歌資訊匹配的頁籤文字）、`kgHash`（歌詞 id 的相容橋）、兩份 `credentialCookies.cjs`（宿主日誌脫敏）、網易雲 `music.126.net` 的 http→https 規則。
- 根 `package.json` 的上游庫依賴：留著（`sources:build` 從根 `node_modules` 取，Cloudflare 的入口在用），app.asar 裡不再帶。

**沒做的**

- 網易雲上游寫在系統臨時目錄的 `anonymous_token`、`xeapi_public_key`，「清除資料」不刪（矩陣 §7 第 8 條；維護者定保持現狀，佔用裡也不算）。
- QQ 後端監聽所有網路卡（上游 `app.listen(PORT)` 不帶 host，遷移前就這樣；維護者定暫不處理）。
- 接管副本的原生件只做了一部分（見下面 2026-11-22 一段）：macOS 的 Apple Music 伴侶程式不帶，接管後那家在 macOS 上跑不了；zip 安裝不保留可執行位，現在帶的原生件用不到，將來帶 macOS / Linux 的可執行程式時要補。
- 洛雪：咪咕、指令碼的 `pic` 動作、指令碼自動更新、網頁版、專門的指令碼管理介面、指令碼視窗的空閒回收都沒做。
- 「清除資料」：持有者記錄指向已不存在的模組、或持有者被社群模組開關擋住時，短 id 名下受信表那一行的舊資料沒有入口可清（有意沒補：要補得加一種「只清行上舊資料、不帶模組目錄」的描述）。例外是受信表的 external 行（Folia 不再自帶、由第三方模組接上的音源）：沒有模組持有它時，外部音源提示的「移除」按那一行和 Folia 當年發它用的模組 id 描述並清除（`describeSourceData`）；模組系統總開關關著（使用者模組沒被發現）或有已裝模組佔著那個 id 時拒絕。
- `docs/folium/sources.md` 裡「九個隨安裝包分發」沒改成十家；影片匯出頁開發時寫死 `localhost:3000`（換埠起開發版時連錯）。

**2026-11-21 定下來的**

維護者定的：

- `npm run sources:pack` 做好。
- 「安裝音源模組」入口加在登入窗口裡，跳到音源安裝的入口。
- 設計變化：Folium 2 起模組系統預設開啟；預設只能安裝內建（官方簽名的）音源模組，另有一個開關開啟後才能安裝社群模組。
- 網易雲臨時目錄的兩個檔案，「清除資料」不刪，保持現狀。
- QQ 後端監聽所有網路卡，暫不處理。
- PR #1177 裡承諾的洛雪接入一併做。編排會話定的做法：不照 PR 的內建 provider 方式合，做成 `sources/lxmusic/` 下的音源模組；第三方指令碼隔離執行、預設不接管別家的歌、不隨應用帶指令碼、預設停用。
- Navidrome 暫不遷成 Folium 音源，只在音源選擇頁面給出說明和跳轉設定的按鈕。

維護者交給編排會話定的：

- `folium: 1` 的凍結線定在 1.10（§9、§10）。
- 「設定 → 音源」每行的佔用、飛牛的自簽證書進清單與啟用確認、`src/mods/README.md` 改寫，都在合進 main 之前補。
- 社群模組開關的細節：關著時非官方模組既不能裝也不載入（列表裡標明要開啟開關）；升級前總開關明確開著的 profile，升級後社群開關視為開；總開關明確關過的保持關。現狀：全新 profile（主配置庫和 mod-system 庫都是空的，`electron/modSystem/freshProfile.cjs`）第一次啟動時記為開；沒有記錄時讀作關；手動開啟仍經原生確認。
- 去掉音源介面的「預覽」標記（`foliumShared.json` 的 `sourcesPreview`）：放在 `edge` 合進 main 之前的最後一步做。補項合進來時清單又加了三個欄位，接管副本的原生件、洛雪的殘餘風險還可能動介面，現在凍結沒有好處。去掉之後 D513 開始按「只加不改」查 `mods/folium.d.ts` 的 Sources、Source main API 兩節。

**2026-11-21 合進 `edge` 的補項**（與本文不同或本文沒寫的）

- **十家內建音源**：九家線上平臺加洛雪 `sources/lxmusic/`，排在九家之後。洛雪是獨立的一家（維護者在它的會話裡定）：自己搜歌、列歌單與榜單，歌的 `source` 是 `lxmusic`，匯入的自定義源指令碼只給這些歌出播放地址和歌詞；不接管別家的歌，宿主沒有為它加取地址的鉤子。指令碼跑在模組自己的隱藏沙箱窗口裡，聯網只經一個按解析後地址判斷、逐跳重判的出口，音訊也由這個出口轉發。預設停用，不帶指令碼也不帶指令碼的下載地址。
- **清單新欄位**（都在預覽的 Sources 一節）：`sources[].offByDefault`（沒有記錄時讀作停用，只對內建副本生效）、`sources[].enableNotice`（啟用處顯示的說明）、`sources[].selfSignedUserServers`（宣告會接受使用者所填伺服器的自簽證書；放行規則仍在飛牛自己的橋裡，只放私網）。
- **模組系統預設開啟，社群模組另設開關**（`electron/modSystem/communityMods.cjs`，主程序配置 `MOD_COMMUNITY_ENABLED`，只能經帶原生確認的 IPC 開啟）。關著時只有「官方認證」（official 或 CI 金鑰驗籤通過）的**音源**模組能裝能跑；先行測試簽名的、官方認證的非音源模組都算社群模組。開發版原始碼目錄的 `mods/` 不受限。總開關上的「實驗性」標記去掉了。
  - 因此 §11 合規預案裡「裝上 `sources:pack` 出的未簽名 zip 並確認」要先開啟社群模組；只有官方簽名的包能直接裝。
- **安裝入口**（§5.1）：登入視窗平臺列底部常駐「安裝音源模組」，不只在零音源時出現；「設定 → 音源」補了「從 zip 安裝音源模組」，檔案選擇框由主程序開。
- **Navidrome** 不遷移：開箱引導的音源頁和「設定 → 音源」的「其它來源」各有一句說明和跳到 Navidrome 設定的按鈕。
- **`npm run sources:pack -- <id>`**（§6.2）：指令碼自己用宿主的簽名模組籤並自驗，沒有呼叫 folium-compound 的 `tools/sign.mjs`，也沒和它逐位元組對照；沒給私鑰時出未簽名的包。包裡的 `folia` 範圍預設 `>=<儲存庫版本>`，只是占位。
- **占用**：「設定 → 音源」每行按「清除資料」的同一範圍算，不含頁面儲存；「清除資料」現在連分割槽的 HTTP 與程式碼快取一起清。
- 所有模組的隱藏視窗都加了 `disableDialogs`。

**2026-11-22 合進 `edge` 的：接管副本自帶原生件**（維護者同意的做法，§5.1 原先沒寫）

- 安裝包不帶某家音源時，它的原生件也不在安裝包裡（librespot 的 npm 包、Apple Music 伴侶程式都只隨帶上的音源進包），所以接管副本自己帶：`<模組目錄>/native/<名字>/<系統>-<架構>/<入口>`，入口由宿主的固定表定（`electron/modSystem/nativeFiles.cjs`）。
- 內建副本和官方簽名的覆蓋副本照舊用應用帶的那份；接管副本的 `api.native` 解析到自己目錄。名字限於清單 `native` 與受信表那一行的交集；路徑逐級查連結，不能出模組目錄；沒有本系統那份時報 `native-not-in-mod`。音原始碼不變。
- `claims` 加 `legacyCacheDirs`，必須是受信表那一行的子集；接管確認視窗列出舊快取目錄，並多一行說明它帶著自己的原生程式。原生件在內容摘要裡，變了要重新確認。
- `npm run sources:pack -- <id> --system <系統>-<架構>` 按系統帶上 librespot（win32-x64、darwin-arm64、linux-x64、linux-arm64）和 Windows 的伴侶程式，`--no-native` 不帶；單檔案最大 18.3 MB，沒有動 zip 安裝的上限。
- 這之前的宿主不認識 `claims.legacyCacheDirs`，裝新的 Spotify 包會因未知欄位整包失敗。維護者 2026-11-22 定：`claims` 裡宿主不認識的欄位改成忽略、不認領任何東西，以後再加欄位時新包在舊宿主上也裝得上（已經發出去的滾動版仍會拒絕）。

**2026-11-22 合進本地 `edge` 的：Folia 聚合歌單與首頁兩級頁籤**（不在本文原範圍內；維護者定在 `edge` 上做完，和音源一起合進 main）

- **聚合歌單**：一張歌單裡可以混放本地、Navidrome、各線上音源的歌。存在單獨的 IndexedDB 庫 `FoliaPlaylistsDB`：歌單摘要一張表、條目一條一行（按 [歌單 id, 條目 key] 做主鍵，帶位置號），沒有給 `KineticPlayerDB` 升版本號；介面常駐的只有摘要與「我喜歡的音樂」的 key 集合，條目在開啟歌單、匯出、排序時才讀。最初做成的「一張歌單一行、放在 `api_cache`」沒隨任何版本出去過，讀到那種行會自動搬進新庫，舊行保留不刪；舊的本地歌單遷進來，原來那一行不改。第一張固定是「我喜歡的音樂」。條目的來源不可用（音源停用、解除安裝、Navidrome 沒配）時那一行置灰並寫原因，整張播放時跳過。本地檔案被刪時對應的行直接刪掉。
- **首頁兩級頁籤**：一級是【Folia】【當前音源的名字】【本地】【Navidrome】【模組…】，「當前音源的名字」只是頁籤，不兼作切換音源的入口（見下面看 dev 版之後改的）；線上組裡換二級頁時資訊條不整條翻；「本地」裡不再有「歌單」這一頁。Bravais 與 grid 都改了，TUI 沒動。
- **收藏框兩欄**：Folia | 當前來源，記住上次用的欄和上次選的 Folia 歌單；本地歌、沒有帳號歌單能力的音源、一次多個來源的歌只有 Folia 一欄。
- **紅心**：本地歌、沒有收藏能力的線上音源（看能力宣告，如洛雪）進 Folia 的「我喜歡的音樂」；有收藏能力的音源照舊只反映平臺帳號。
- **速記簿與佇列存成歌單**：儲存是複製，再存到同一張只追加；任何來源的佇列都能存。
- **「對應歌曲」能力**（預覽的 Sources 一節，沒升宿主版本號）：`songs@1` 多兩個可選成員 `counterpartSources`、`getCounterparts`，宿主問一個音源「別家的這首歌您有沒有對應的」，只做精確對應，批次、有超時，被問的音源只拿得到公開標識與公開後設資料。洛雪實現了網易雲、QQ、酷狗三家的換算。宿主裡沒有針對洛雪的分支。
- **轉存**：平臺歌單 / 專輯（含 Navidrome）「存成 Folia 歌單」，可選「改由某個音源播放」，能對應的歌換過去並記 `originalKey`，不能的保持原樣；轉存來的歌單可以「從原歌單更新」：新增的加進來，原歌單裡已刪的留著，手動加的保留。紅心不發回原平臺帳號。
- **順帶的**：本地檔案增量自動掃描改成預設開啟；重掃時資料夾讀不到（盤沒插、無許可權）不再刪歌，原來有歌的根目錄讀出零個檔案時也不刪（沒有 `.foliaignore` 規則時）——代價是真被清空的資料夾裡的歌要等移除資料夾或放回一個檔案才消失。

- **維護者看 dev 版之后改的**（2026-11-22）：「線上」組頁籤不再兼作音源下拉窗（和帳戶登入重複），只顯示當前音源的名字，換音源走帳戶 / 登入視窗；聚合歌單的封面對話方塊列出別的來源的歌的封面；聚合歌單可以存成 `.folia-playlist.json`（格式見 `docs/folia-playlist-file.md`），匯出視窗選 M3U8 或 JSON，匯入兩種都認並先預覽。JSON 裡本地歌按路徑、檔名、大小、時長認回，不按歌名歌手猜；Navidrome 的條目只寫 id 不寫地址；自定義封面的圖片不帶；同名歌單讓使用者選新建或併入。

- **2026-11-23 的遺留清理**（合併 `d0cd759a2`、`bb8b742f1`、`07a76e775`）：
  - 聚合歌單：一個視窗寫了歌單，別的視窗經 `BroadcastChannel` 跟著重讀（只傳歌單 id，不傳條目）。歌單檔案讀入：出處來自檔案的歌單第一次「從原歌單更新」前要確認一次；出處的附帶資料不進出檔案（檔案可以寫一張公開歌單的名字、配上指向別處的資料），代價是隻靠附帶資料才讀得到的原歌單（QQ 的榜單與不公開的自建歌單、酷狗推薦卡、YouTube Music 合輯、波點自建歌單等）從檔案讀回來後更新不了，本機轉存的不受影響；線上歌的 id 在 `mediaId` 和它自己的附帶資料裡都沒出現的條目不收（QQ 的歌本來就有兩個 id，不能一刀切）；憑據鍵名改按詞表認，十家逐家核對過沒有誤刪播放必需的鍵，只有波點隨歌發的 `freeSign` 按「拿不準的不帶出去」處理。
  - 介面：整張集合一首都收不進時不建空歌單；目標音源只問成一部分時說出沒問成的首數；匯入、匯出、更新三個視窗回車走預設動作；grid 裡刪除歌單（Folia 與 Navidrome 的）先確認；整張讀完的列表重新載入失敗後，「定位正在播放」仍按讀全了回答。開發版連哪個埠的 Vite 可以用 `FOLIA_DEV_SERVER_PORT` 指定。
  - 元件測試：之前量到的 59 條穩定失敗逐條判過，除上面「定位」那一條是產品缺口外，都是用例或探針沒跟上產品（帳戶用例遷到統一登入視窗，42 條併成 32 條），已改；整套 910 條裡 905 過、2 跳過。
  - 模組系統：「清除資料」找歸屬時只認正在跑這個音源的模組、停著但不是接管來的條目、記錄在案的接管持有者，只有等待接管者時答找不到；社群模組開關改了之後通知主視窗和遙控視窗；根目錄 `mods/README.md` 等處的預覽說明跟上、`mods.experimental` 刪了。
  - 洛雪出口：指令碼的請求按主機與整個模組限速（一口氣 20 / 40 個，之後每秒 2 / 4 個）、限併發；音訊轉發另用一套更寬的桶，一條流最多 4 GiB，播放器要資料而上游 30 秒不給就斷。斷了之後瀏覽器的媒體棧會從斷點重連（約 30 秒一次），不會自己判這首歌失敗；經應用的播放器會怎樣沒驗。
- **2026-11-23 合併前的準備**（維護者發話）：`origin/main`（`a772a9736`，多 20 個提交）合進 `edge`（`c1cfd4fd9`）。main 的搜尋改動（`865fb1e25`，本地與 Navidrome 搜專輯、歌單）裡本地歌單搜的是已經並進 Folia 的舊本地歌單，移植成讀 Folia 歌單摘要，所以搜尋頁「本地」來源搜到的歌單是 Folia 聚合歌單；grid 緊湊檔（視窗窄於 960）的選單列的是一級頁籤，標題是當前組的名字，二級頁籤仍在下面的小膠囊裡。音源介面的「預覽」標記去掉了（`be0cb8710`）：`sourcesPreview` 欄位連同讀它的常量、生成器裡的說明、面板上的標記與文案一起刪；D513 裡「標了預覽的一節整節算實驗部分」那條分支也刪了，Sources、Source main API 兩節從此按「只加不改」查；宿主版本留在 2.0。滾動版 workflow 的 `ROLLING_BRANCH` 和釋出說明裡的 preview 字樣等合進 main 之后再改。

沒做的、已知的：緊湊檔的 grid 頁頭和「本地」來源搜歌單沒在桌面版裡看過；真實本地檔案換機器後的認回、真實 Navidrome 與真實平臺音源的歌讀回後能不能播沒驗；真實帳號與真實洛雪指令碼下的轉存沒驗過；系統原生的儲存對話方塊沒有人點過（自動化裡由主程序代答儲存路徑）；封面地址過期後不會自己重新整理；「從原歌單更新」裡說的「沒問成幾首」是按原歌單每一首去問的結果，早就換過的歌也算在裡面；整套 Playwright 元件測試剩 3 條 `artistBehavior` 在滿載時偶發（單獨跑這份檔案全過，像是探針就緒時序）。細節在各步的交接說明裡。

**待維護者定**

1. 要不要再發一版 Cielo（線上那版是 `7da6f50cd`，不含之後的修復和補項）。
2. `edge` 合進 main 的時機；在那之前 main → `edge` 的同步（2026-11-20 時 main 比 `edge` 多 3 個提交）。
3. 去掉「預覽」標記時宿主版本號動不動：留在 2.0（預覽只在滾動版裡出現過），還是升到 2.1。
4. 洛雪在 fake-ip 的 TUN 代理下，出口按 IP 的判定看到的是佔位地址，指令碼可以借一個指向內網的域名連進內網。攔 198.18.0.0/15 會讓這類使用者放不了歌，所以沒攔；可選的補救是向固定 DoH 再問一次真實記錄，或在啟用說明裡多寫一句。
5. 「官方」要不要也包括官方認證的非音源模組（現在從嚴，只認音源模組）。
6. `sources:pack` 的簽名是否改成只出未簽名包、交給 folium-compound 籤；`folia` 範圍的上下界。
7. 使用者明確關掉模組系統總開關時，內建音源照常執行，但它們的命令面板命令（洛雪的指令碼管理全靠命令）不出現；要不要讓內建音源的命令不受總開關管。
8. 給 PR #1177 作者的回覆（草稿在洛雪的交接說明裡，沒發）。
9. 聚合歌單：封面地址過期後要不要重新整理。歌單檔案讀入的三處（出處來自檔案時先確認、出處的附帶資料不進出檔案、id 對不上的條目不收而不是改正）與波點的 `freeSign` 不帶出去，是編排會話 2026-11-23 先按保守的方向做的，等維護者追認；波點的歌從檔案讀回來還能不能播要真機驗。
10. 聚合歌單：重掃的保護（原來有歌的根目錄讀出零個檔案時不刪）的代價能不能接受。
11. 聚合歌單：新舊版本來回切換時兩邊的歌單資料會各走各的（舊版只認 `local_playlists`），能不能接受。
12. 聚合歌單：平臺自己的「我喜歡」偽歌單現在也能「存成 Folia 歌單」，要不要攔。
13. 聚合歌單：按條目存之後磁碟佔用穩定時約為原來的 2.7–3 倍（實測每條約 425 位元組，兩萬條約 8.5 MB；整張重排這類大批重寫之後暫時到每條約 700 位元組，等資料庫自己回收；早先寫的「十倍」是沒整理時量的，不對），要不要把快照按歌去重或少存些欄位（條目表改用短的歌單編號實測只省一成出頭，不建議）；搬完留在 `api_cache` 裡的舊行什麼時候清；自動封面只看歌單最前面 500 條能不能接受。（跨視窗同步已做。）
14. 洛雪出口的限速數值是按「一首歌 1–3 個請求」估的，真實指令碼下夠不夠要真機聽一陣再定；卡住的流被切斷後應用的播放器該重試、報錯還是跳下一首。

**要真實帳號、真機驗的**：洛雪拿真實的自定義源指令碼匯入並在四個平臺各放一首、官方私鑰籤的音源包在社群模組關著時能直接裝、0.7.29 升級後兩個開關的取值、九家登入後的路徑、Apple Music 與 Spotify 的真實播放和視窗交接、各家「清除資料」的原生確認框、確認覆蓋的對話方塊、0.7.x profile 升級再降級、macOS 與 Linux 的安裝包，都還只有單測、替身或 Windows 上的冒煙。
