# Folia 功能形象片｜Gate 0 企劃

**狀態：僅企劃，待核准。** 原始碼基準：`main` 的 `f258e70be03030e7dbf9c6e9aba9b76e9a516895`。下方功能依該提交的實作核對，不等於已跑實機、連上服務或完成影片。製作範圍僅 `promo/`，不改應用程式。

## 拍攝構想：一條線的旅程

同一條線先是播放進度，接著劃過歌詞、成為封面的邊，再變成佇列的讀頭，最後收進 Folia 字標下方。功能用其真實狀態變化證明；穿字、空間位移、折疊、疊化都是剪輯語言，不當成軟體功能。不放螢幕錄影、截圖、完整視窗、游標操作教學、功能卡或生成影像。影片以桌面功能為例，不暗示所有功能皆可在 Web 使用。

## 功能與原始碼核對

| 功能 | 證據檔案與已核對的行為 | 沿用或重建 | 風險與拍攝界線 |
|---|---|---|---|
| 播放／暫停 | [playbackCommands.ts](../src/components/command-palette/commands/playbackCommands.ts) 的播放、暫停與切換命令 | 重建單顆播放控制和進度線 | 延伸的線是鏡頭設計，不是播放器波形功能 |
| 歌詞捲動、逐詞掃亮、譯文、按行跳轉 | [MonetLyricsRail.tsx](../src/components/visualizer/monet/MonetLyricsRail.tsx) 的 rail、譯文資料與 `handleLineSeek`（跳至 `line.startTime`）；[MonetRailLine.tsx](../src/components/visualizer/monet/MonetRailLine.tsx) 條件式 click/Enter 及 timed tokens；[monetLyricsModel.ts](../src/components/visualizer/monet/monetLyricsModel.ts) 的量測與行高 | 重建渲染；沿用 rail 的排版比例、逐詞時間語意和能獨立驅動的純計算 | 用具詞級時間的原創文字資料；不暗示任何歌詞都支援逐詞，譯文不做假的逐詞時間；跳轉只發生在可跳轉的狀態 |
| 歌詞樣式與封面背景 | [VisualizerMonet.tsx](../src/components/visualizer/monet/VisualizerMonet.tsx) 的歌詞軌；[Lattice scene](../src/components/app/lattice/lyrics/latticeLyricScene.ts) 分別處理活動行譯文與計時詞；[Monet background](../src/components/visualizer/backgrounds/monet/entry.tsx) 明確有 cover-derived／上傳圖模式 | 重建 Monet、Lattice 的活動行及封面背景構圖 | 不混淆前景樣式與背景；Lattice 只示範單譯文，不疊逐字或雙譯；不納入 Director，不聲稱頻譜／節拍已實測 |
| 拖移、聚焦並開啟封面；另一個瀏覽佈局 | [BravaisStage.tsx](../src/library/suites/bravais/BravaisStage.tsx) 的 pointer/camera、focus 和 action；[BravaisWall.tsx](../src/library/suites/bravais/BravaisWall.tsx) 的 focused/expanded 狀態；[Grid3D.tsx](../src/library/suites/grid/home/Grid3D.tsx) 的另一種入口 | 重建少量封面與定位；借用轉入曲線 | Wall 與 Grid 分別是既有呈現；兩者間形變是剪接，不是 App 內的連續切換 |
| 切換來源搜尋、加入佇列；本機與自架媒體庫 | [useSearchNavigationStore.ts](../src/stores/useSearchNavigationStore.ts) 的 sourceTab、`submitSearch` 與分開呼叫本機、Navidrome、網路提供者；[SearchResultRow.tsx](../src/components/app/search/SearchResultRow.tsx) 的加到佇列操作；[navidromeService.ts](../src/services/navidromeService.ts) 的 `search3`；[localMusicService.ts](../src/services/localMusicService.ts) 的匯入資料路徑 | 重建查詢列、分次查詢結果和加入動作；用虛構資料 | 不演成跨服務單次聯搜；自架庫需先設定，不演示登入、第三方帳號或免付費播放 |
| 曲目交接／Automix | [crossfadePlanner.ts](../src/services/automix/crossfadePlanner.ts) 有淡接與 hard cut；[crossfadeGraph.ts](../src/services/automix/crossfadeGraph.ts) 有分頻與增益曲線；[useHifiAutomixGate.ts](../src/components/hifi/useHifiAutomixGate.ts) 會阻擋不相容的路徑 | 重建兩曲可混音情境的交接圖；不跑音訊圖 | 用重疊包絡抽象表示兩曲交接，非音訊實測；不用「每首都混」「所有來源都混」等字樣 |
| Folium 擴充改變歌詞視覺 | [樣例 client](../mods/sample-aurora-visualizer/client.mjs) 在 `activate` 註冊 `aurora-text` visualizer；[Folium API](../src/mods/folium/api.ts) 限定註冊所有權與卸載清理 | 重建登錄前後的同句外觀，不直接掛載含即時狀態的樣例 | 只演已註冊的樣式切換；拼件不是安裝機制，不顯示樣例的簡體名稱、商店或簽章 |
| 命令面板與鍵盤 | [useCommandPalette.ts](../src/components/command-palette/useCommandPalette.ts) 的查找／`executeMatch`；[playbackCommands.ts](../src/components/command-palette/commands/playbackCommands.ts) 的「下一首」命令 | 重建單列輸入和選中列；不畫整個框架 | 「下一首」只改曲目；下一鏡才手動改主題。不演遠端或特定 OS 的全域鍵綁定 |
| 主題、桌面歌詞畫面匯出 | [useThemeParkDraft.ts](../src/components/modal/theme-park/useThemeParkDraft.ts) 的色彩草稿；[useElectronVideoExportController.ts](../src/hooks/useElectronVideoExportController.ts) 調用桌面擷取、選路徑與寫入；[videoExportMp4.cjs](../electron/videoExportMp4.cjs) 的收尾處理 | 重建同一歌詞畫面的主題交替，再抽出影格與檔案標記 | 匯出受桌面支援與錄製條件限制；影片自己的渲染不是 Folia 匯出功能示範實測；不演透明匯出有聲、雲端渲染或秒出檔 |
| 字標與出處 | [NOTICE](../NOTICE)、[LICENSE](../LICENSE)：Folia 基於 chthollyphile 與上游貢獻者的 folia-major，依 GNU AGPL 第 3 版散布 | 以本片字型排 Folia；不借第三方圖樣 | 致謝留足閱讀時間；取用的來源程式或素材個別保留原通知 |

**不納入：** Director（未核准）、登入持久性、私人上傳播放、未經實機證實的提供者播放或訪客可用性、跨來源聯搜、遠端控制。本片不顯示服務商 logo、實際曲目／帳號或任何即時連線結果。

## 分鏡、畫面文案與共用時間座標

總長 **150 秒／9,000 格**。以下是**剪輯用參考格**：96 BPM、4/4、每拍 0.625 秒、每小節 2.5 秒。小節由 1 起算；進出點以左閉右開計。這不是配樂，也沒有對應的音訊、旋律或和聲。各標題的一組中英在同一基線並排（英文較小）；不與試聽文字同時擠在畫面。範例歌詞的原文＋譯文屬功能內容，而非疊加標題。

| 小節 | 時間 | 影像動作與轉場 | 全部畫面文字與停留時段 |
|---|---|---|---|
| 1–4 | 00:00–00:10 | 黑底中，三角切成暫停，再回到播放；進度線向右延伸，最後成為文字基線。不像心電圖一樣閃。 | 00:03–00:06「播放 / Play」 |
| 5–16 | 00:10–00:40 | 日本語活動行從留白浮現；依詞時序掃亮，譯文在下；視線行進中，未亮的下一句一度被選中，讀頭跳至那句起點，接著從字形縫隙穿出。 | 00:11–00:14「同步歌詞 / Synced lyrics」；00:16–00:23「夜の余白に、灯りをひとつ。」「夜色的留白裡，留一盞燈。」；00:24–00:31「窓の向こうで、雨がほどける。」「窗外，雨絲慢慢鬆開。」；00:32–00:38「まだ名前のない朝へ。」「走向尚未命名的清晨。」 |
| 17–23 | 00:40–00:57.5 | 同一句先以 Monet rail 收住，再以 Lattice 活動詞與單譯文呈現；封面色層慢慢佔滿畫幅。背景與歌詞樣式分開切換。 | 00:41–00:44「歌詞視覺化 / Lyric visuals」；00:45–00:52「まだ名前のない朝へ。」「走向尚未命名的清晨。」 |
| 24–29 | 00:57.5–01:12.5 | 色面退成專輯方形封面；側向拖移後聚焦、敞開細節。景別切向 Grid；留下選中封面。 | 00:59–01:02「封面牆 / Album wall」；01:03–01:06「窗外留白 / Beyond the Window」；01:08–01:11「格狀瀏覽 / Grid view」 |
| 30–36 | 01:12.5–01:30 | 打字、送出、換來源後分次取得結果；兩個選中的曲目列一前一後進同一佇列。虛構檔案資料，不展示連線。 | 01:13–01:16「搜尋 / Search」；01:16–01:18.5「留白」；01:18.5–01:21.5「本機檔案 / Local files」；01:21.5–01:24.5「自架媒體庫 / Self-hosted library」；01:24.5–01:27「窗外留白 / Beyond the Window」；01:27–01:30「遠岸的燈 / Far Shore Light」 |
| 37–42 | 01:30–01:45 | 從佇列抽出相鄰曲目，在已啟用且適用的情境畫一次淡接：曲 A 減、曲 B 起。兩條線壓成兩塊色面。 | 01:31–01:35「曲目交接 / Track transition」 |
| 43–48 | 01:45–02:00 | 色面拼到字形上後淡出，留下擴充前後兩種確實存在的歌詞風格；不出現假按鈕。 | 01:46–01:50「Folium 擴充 / Folium mods」；01:51–01:56「まだ名前のない朝へ。」 |
| 49–53 | 02:00–02:12.5 | 字距打開形成一列命令，選定「下一首」後下一曲進場；焦點框成為主題色票的外框。 | 02:01–02:04「命令面板 / Command palette」；02:05–02:09「下一首 / Next track」 |
| 54–57 | 02:12.5–02:22.5 | 色票帶動同一歌詞構圖換色，然後畫面邊緣變成單張影格；影格收成檔案符號。 | 02:13–02:16「主題 / Themes」；02:18–02:21.5「桌面影片匯出 / Desktop video export」 |
| 58–60 | 02:22.5–02:30 | 安靜收回基線與字標。畫面的最後一秒仍有極微量漂移，無高亮切黑。 | 02:22.5–02:25「Folia」；02:25–02:30「衍生自 chthollyphile/folia-major · GNU AGPL-3.0」 |

歌詞文字為本片虛構素材，曲目另設虛構演出者「玻璃潮室 / Glass Tide Room」與「側光工房 / Sidelight Room」。演出者、檔名、來源標記或時間碼若未列於文案欄，就不渲染在畫面上。歌詞切換時的活動行／鄰行可短暫同框；沒有另一個功能標題。

## 風格定格與運動規則

- **主定格：00:27.5。** 近黑底（`#09090b`）與霧白（`#e4e4e7`）取自 [src/index.css](../src/index.css)。144px 左安全邊、視覺焦點約在畫幅高的 46%、右側至少留三分之一空白，均為電影構圖而非預設介面數值。原文與譯文約 2:1，參考 [latticeLyricLayout.ts](../src/components/app/lattice/lyrics/latticeLyricLayout.ts)；Monet 定格依原元件量測譯文盒，不把 Lattice 比例硬套給所有樣式。掃光用當前主題色，低飽和青為本片自訂 `primaryColor`，不冒充預設值；色彩分層參照 [Theme Park 的色彩草稿](../src/components/modal/theme-park/useThemeParkDraft.ts)。
- **字體。** [fontStacks.ts](../src/utils/fontStacks.ts) 有 Inter 與按樣式挑選的歌詞／翻譯字型，原始 fallback 有 SC 排序且 [CSS](../src/index.css) 仍可走遠端字型，不能原封不動用來匯出。影片使用本地 Inter＋Noto Sans CJK TC/JP，以 `lang="zh-Hant-TW"`、`lang="ja"` 固定地區字形；TC 是明列的電影替代字型。不渲染簡體標籤。先核對字型檔與 OFL，檢查實際文字的 cmap 與裝載，目視比較「邊／灯／窗／窓」，不靠系統 fallback 碰運氣。
- **運動。** 逐詞亮度取詞的起終點，對照 [monetLyricMotion.ts](../src/components/visualizer/monet/monetLyricMotion.ts) 的 smoothstep；行位移參考 [MonetRailLine.tsx](../src/components/visualizer/monet/MonetRailLine.tsx) 的 `[.32,.72,0,1]`。牆面切入採 [BravaisTile.tsx](../src/library/suites/bravais/BravaisTile.tsx) 的無回彈翻入曲線 `[.2,.7,.25,1]`，不採原牆面有 overshoot 的另一條。連續微漂移、穿字和跨場形變皆為電影層；控制視角與對比變化，避免亮度閃爍。
- **封面。** 手寫 SVG 幾何：磨砂青、深藍、紙白；拱口、細線、偏角光帶。同一張原創封面跨鏡連接，無圖庫、無 AI 圖像或錄像，品牌字也不用別家素材。之後在 `ASSETS.md` 記逐項來源、授權與雜湊；此階段尚未建立素材。

## 渲染與資料契約

採 **HyperFrames 0.10.67**。[官方 LICENSE](https://github.com/heygen-com/hyperframes/blob/v0.10.67/LICENSE) 是 Apache-2.0；[CLI 套件](https://github.com/heygen-com/hyperframes/blob/v0.10.67/packages/cli/package.json) 要 Node.js ≥22.19.0，[官方 README](https://github.com/heygen-com/hyperframes/blob/v0.10.67/README.md) 另列 FFmpeg。使用本機 HTML/CSS/JS，不使用任何影像生成或託管服務。[HTML schema](https://github.com/heygen-com/hyperframes/blob/v0.10.67/docs/reference/html-schema.mdx) 的 `data-composition-id`、`data-composition-src` 與 `window.__timelines` 支援可單獨替換的場景與暫停後定位的時間軸。上述版本與格式已查核；CLI 尚未安裝或試渲染。

- 計畫檔名：`promo/data/timing.json`（fps、每拍秒數分數、拍數、小節長度、場景邊界、accent frame）；`promo/data/copy.json`（旁標、譯文及致謝）；`promo/data/features.json`（證據、可見動作、禁用說法）；`promo/data/lyric-cues.json`（原創文字，行與詞起訖，按行跳轉事件）。**只是介面規格，不建立這些檔案或程式。** 動畫統一讀 timing；若將來有可用的配樂製程，才共讀 timing，不能宣稱第二讀取端已存在。累積小節長度重算後段起點；半格拍點由有理數一次量化至整格，不能逐拍累加四捨五入誤差。
- 分離 `filmFrame` 與 `lyricTime`：前者固定遞增，後者在示範 seek 時依資料跳至選中行。場景純取時間與資料，不執行即時播放器、自由運行的 RAF、計時器、CSS transition、即時音源分析或亂數。鎖住 npm、Node、Chromium、FFmpeg 及字型雜湊；離線以同一座標系輸出 1080p60，可等比到 4K。
- 交付規格：1920×1080、60 fps、H.264 High、yuv420p。如果符合音樂要求方可完成最終版，聲音交付規格是 AAC 48 kHz、≥320 kbps。後續才用 ffprobe、五格重渲染雜湊、blackdetect／freezedetect、每景肉眼檢視與閃光檢查驗證；Gate 0 沒有影片可以宣稱通過。

## 配樂規格與不可交付項

- **可交付的是畫面節拍和聲音方向，不是樂曲。** 上表已列 60 小節及所有時間碼，保留安靜開場（1–4）、歌詞段留白（5–16）、逐步累積（17–42）、單一高點（43–53）、乾淨收束（54–60）。音色方向：柔鋼琴質地、暖合成墊、低頻、疏落打擊，無人聲、口白或 TTS；這是聲音描述，不是生成指令或配器實作。沒有選定調性、寫出音符或合成器；我不能自行作曲或用程式合成原創配樂，也不會選工具去執行這個要求。
- 您已排除外部曲目、取樣、循環、音色庫和 AI 音樂服務，也不要提供音樂。此企劃不引入上述來源、不請您供檔，亦不把沒有聲音的版本標成合格成片。照目前條件，Gate 1 的配樂試片與最終成片不能交付；不跨關。
- 若日後存在合規的音訊母帶，量測規格為 48 kHz／24-bit WAV，`ffmpeg -hide_banner -i master.wav -af ebur128=peak=true -f null -`。讀取 summary 的 Integrated Loudness 與 True Peak，目標約 −14 LUFS、峰值不得高於 −1 dBTP；AAC 編碼後亦重測峰值，分段接縫另需聽檢。不顯示虛構量測結果。

## 下關前還未驗證

尚缺本地字型／授權清單、向量封面／詞級示範資料、運行中的 Monet 並排校對、離線渲染及一切音訊／影片實測。Gate 0 在此停止：沒有場景程式、沒有音訊程式、沒有渲染或部署。
