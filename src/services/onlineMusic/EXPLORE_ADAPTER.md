# 探索頁：接入一個新平臺

讀這一頁就夠動手。各平臺實測到的數字和日期在同目錄 `README.md` 的平臺條目裡，不在這裡重複。

## 要做的事

1. 寫一個 `OnlineExploreProvider`（定義和契約註釋在 `src/types/onlineMusic.ts`），放在平台自己的 adapter 里。
   現成的三個：`sources/spotify/client/spotifyExplore.ts`、`sources/ytm/client/ytmExplore.ts`（音源模組）、`sources/qq/core/qqExplore.ts`。
2. 挂到 provider 上：`explore` 成員，加 `capabilities.explore: true`，兩樣一起加。首頁的“探索”頁籤只看 `capabilities.explore`（`src/library/core/home/homeSources.ts` 的 `canUseExplore`）和使用者的設定（頂部膠囊入口裡的“探索”，`showHomeTabExplore`；開關沒開的平臺那一項是暗的）：只開開關、沒有成員，頁籤會出現但頁面是空的。`omni.supportsExplore` 兩樣都看，但介面沒有用它。
3. 界面（`src/components/app/home/explore/`）、頁面資料（`src/stores/useExploreFeedStore.ts`）和佇列拼貼的探索牆（`src/components/app/lattice/exploreWall.ts`）不認平臺，不用改，`explore*` 文案也不用加。
   介面顯示不了平臺需要的東西時，停下來說明，不要為一個平臺改各平臺共用的規則。
4. 單元測試放在平臺自己的測試目錄（例如 `test/unit/ytm/`），見下面“驗收”。

接入一整個平臺的其他步驟見同目錄 `README.md` 的“接入一個新平臺”。由 mod 提供的平臺怎麼接探索頁，見 [`docs/folium/api.md`](../../../docs/folium/api.md) 和 [`docs/folium/contributing.md`](../../../docs/folium/contributing.md)。

## 接口

```ts
getFeed(cursor?, listened?)  // → { sections, nextCursor?, refreshReadsAnew? }   不帶 cursor = 從頭讀
getSectionItems?(cursor)     // → { items, moreCursor? }      一欄的後續條目
```

- 一欄：`{ id, title, items, moreCursor?, changesWithRead? }`
- 一個條目：一首歌，或一張開啟集合（歌單、專輯、歌手）的卡片；可選 `wideCoverUrl`、`isMix`、`subtitle`
- 游標是平臺自己定的字串，呼叫方不解讀
- `refreshReadsAnew`：從頭讀的那一頁可以帶上，宣告“換一批”要把這一頁從頭重讀（見規則 2）。不帶就按預設規則；mod 提供的平臺走同一個約定

## 動手前要量清楚的平臺事實

每條用真實請求量一次，不要猜；量到的寫進 `README.md`。

- 平臺自己的推薦頁是哪個介面；是否按帳號生成；隔幾秒連讀兩次，內容是否相同
- 一欄給幾條，欄內能否翻頁；整頁有沒有下一頁；翻頁游標認的是欄目還是頁面上的位置
- 欄目有沒有每次讀取都不變的標識；標題會不會變
- 條目有哪幾種；圖片是方圖還是寬圖，多大
- 頁面裡有沒有平臺自己的“最近播放”“再聽一次”一類欄目，靠什麼認出來
- 有沒有按一首歌取相似歌曲的介面：一次幾首，同一首歌再問是否相同
- 未登入能拿到什麼；登入過期時介面答什麼
- 請求頻率的限制

## 規則

1. **欄目 id**：同一欄在每次讀取裡 id 相同（頁面先按 id 認欄目，認不上再按標題）。每次讀都換標題、換內容的欄（按種子現做的）用新 id，並標 `changesWithRead`。
2. **“換一批”預設不重讀頁面**：頁面先向每一欄要後續條目，所有欄都換不出新條目時才從頭重讀。所以能翻頁或能重取的欄都要給 `moreCursor`；很長的列表要限制一次讀取裡交出的批數，否則頁面永遠不會重讀，下一次從頭讀再接著上次停的地方。只要有一欄還能從自己的游標換出新條目，這一次“換一批”就不重讀，只有重讀才換得了的欄（平臺每讀一次重新挑、連標題一起換的欄，條目只有一批的種子欄）這一次就不變。平臺的頁面上這種欄多時，在從頭讀的那一頁上宣告 `refreshReadsAnew: true`（QQ 這樣做）：每次“換一批”都直接從頭重讀，頁面不向任何一欄要後續條目；每欄一次讀取交一批，由 adapter 記住上次交到哪裡（記在哪裡見規則 10）。宣告之後各欄照樣給 `moreCursor`，它只給“更多”用：把這一欄接著展開，不換內容。“更多”展開過的條目要算作這次讀取交過的，下一次重讀從沒展開到的接著給（見 `sources/qq/core/qqExplore.ts`）。
3. **游標只在下一次從頭讀之前有效**：上一次讀取的游標一律答空，不發請求，更不能答成“那個位置現在的內容”。靠在游標前面寫上讀取的序號來認的，用同目錄 `exploreReads.ts` 的 `stampCursor` 寫、`cursorWords` 讀（網易雲和 YouTube Music 這樣做），不要自己再寫一份；序號後面寫什麼仍由 adapter 自己定。
4. **收聽記錄欄去掉**：平臺頁面裡帳號自己的收聽記錄不屬於這一頁。“最近播放”“再聽一次”由應用自己的播放記錄給出，各平臺一樣。
5. **`listened`**：從頭讀時交來的、聽者在應用裡聽過的本平臺歌曲，常聽的在前。可以拿來做“與某首歌相似”的欄；一次從頭讀做幾欄、發幾個請求要有上限。
6. **部分失敗不拖垮整頁**：一段讀不到就略過這一段，全都讀不到才報失敗（`OnlineProviderError`，斷網用 `network`）。
7. **條目用平臺已有的 normalizer**：點開卡片走的是平臺已有的 catalog 讀取，所以集合的 `type` 和 `id` 必須是 catalog 認得的。
8. **平臺自己的措辭留在 adapter**：卡片第二行要按平臺的說法寫時，放進條目的 `subtitle`。
9. **日志**：行首 `[平台名] Explore`（例如 `[Netease] Explore page: ...`、`[Ytm] Explore radio of ...`），寫數量和做出的決定，不寫標題。行首的 `[Explore]` 留給各平臺共用的頁面資料（`useExploreFeedStore.ts`）。
10. **交過什麼記在共用模組裡，不在 adapter 自己的變數裡**：前幾次讀取交過哪些條目、拿哪些歌問過，用同目錄 `exploreReads.ts` 的 `createHandedOut()` 記。規則只有一條，各平臺相同：候選裡沒用過的排最前，其餘按最久以前用過的在前（`inTurn`）；這一次用了哪些，用 `note` 記（先後由模組自己記：後記的算後用的，同一次讀取裡也分先後；adapter 不用報這是第幾次讀取）。所以不管列表比一批長多少，都是從頭走到尾才回到開頭，每一條輪到的次數一樣，不用自己寫“全用過了重來”。範圍是 adapter 自己定的鍵，每次讀取都要相同：一欄的條目用這一欄的 id，拿來問的歌用一個固定的詞；欄的 id 每次讀取都不同的（Spotify 自己做的電臺欄），這類欄共用一個範圍。每個範圍最多記 5000 個，超出時忘掉最久以前用過的，忘掉的當作沒用過。記錄只在記憶體裡，重啟就沒了；什麼時候整份丟掉由 adapter 自己定（網易雲在登入狀態變化時另起一份，YouTube Music 和 Spotify 不丟）。只屬於一次讀取的東西（這次讀取裡各欄持有什麼、還剩哪些歌可以問）和翻頁的列表讀到的位置不在此列，留在 adapter。

## 介面怎麼用這些欄位

- 第一欄：第一條放大，其餘列在旁邊。其後每欄一排橫向卡片。只有一條的欄顯示成橫幅。
- 有 `wideCoverUrl` 按 16:9 顯示，沒有按方圖；歌手一律圓圖。
- 第二行：有 `subtitle` 就用它；否則歌曲寫歌手名，集合寫主人名，都沒有才寫型別。`isMix` 的卡片型別寫“動態歌單”。
- 一批有幾條，按這一欄第一次給了幾條算。
- 卡片的文字由 `src/components/app/home/explore/exploreFace.ts` 的 `faceOf` 決定，佇列拼貼的探索牆也用它。

## 驗收

- 單元測試（毫秒級）：欄目 id 是否穩定、哪些欄被去掉、舊遊標是否答空、條目去重。
- 用真實帳號跑一遍：從頭讀到底；連讀兩次比較；每一欄的後續條目走到頭。只記錄數量。
- 在 `README.md` 補上平臺條目。

## 接入新平臺時常一起做的兩件事（不屬於探索頁）

- **電臺頁籤**：`recommendations` 成員（`getPersonalFm`、`getDailySongs`、`getRecommendedCollections`、`dislikeSong`）加 `capabilities.recommendations`。平臺沒有對應內容的卡片就不出，不拿別的東西充數。
- **音質檔位**：`playback.audioQualityLevels` 列出平臺真正分得開的檔位，控制面板只顯示這些。
