# 寫一個音源模組（Folium 2）

Folia 的線上平臺（網易雲、QQ 音樂、酷狗……）在 Folium 2 里都是**音源模組**：儲存庫 `sources/<id>/` 下的十個隨安裝包分發（九家線上平臺和預設停用的洛雪），
第三方的音源模組用同一套介面。本文講一個音源模組由哪幾塊組成、宿主替它做了什麼、它要守哪些約定。
每個型別和成員的簽名以生成的 [API 參考](api.md) 為準（「音源（Folium 2）」與「音源類模組的 main 入口」兩節），這裡不重複。
普通模組的寫法（清單、許可權、client 與 main 入口、登入檔）見 [Folium 規範](../../mods/README.md) 和
[模組開發與貢獻指南](contributing.md)。

## 1. 什麼算音源模組

`mod.json` 寫 `"folium": 2`、並且聲明瞭 `sources` 的模組就是音源類模組。它和普通模組分開對待：

- **不受普通模組的網路和儲存限額約束**：不用宣告 `net.fetch`、`filesystem.data`；main 入口的 `api.net` 走 Electron 的 `net`
  （二進位制、流式、不設回答上限、時限自己定、可用自己的命名分割槽）；`api.storage` 上限 16 MB；清單 `secrets` 宣告的金鑰槽每個 64 KB。
  音源自己發的請求不算進別的模組經 `folium.omni` 調它時的次數額度。
- **比普通模組先起來、後離開**：音源一組排在所有普通模組之前啟動，第一屏單獨等這一組（最多 3 秒），晚到的回來後選中的平臺、
  佇列裡的歌和保留的賬號自動恢復。解除安裝排在普通模組之後，解除安裝前宿主先停掉它正在放的歌，再等它的 `api.onBeforeUnload`（最多 3 秒）。
  別的模組啟用、停用、安裝都不會讓它的 main 入口重啟，只有它自己變了才過載。
- **熱路徑不計時**：宿主在渲染時同步讀的成員（`getAvailability`、`routeOf`、能力的 getter 等）只包一層 try/catch，拋錯時回這個成員的
  保守答覆、記一行日誌；音源方法失敗是平常結果，只記一行、不彈提示，失敗的含義由 `describeFailure` 說。
- **匯出窗口裡不啟動**：`folium.sources` 只在主窗口里能用。

信任上的幾件事不在豁免之列：第三方音源模組照樣受模組系統總開關管；沒有官方簽名的要「社群模組」開著才能安裝和載入；啟用要確認（確認視窗多寫一段：它提供哪些音源、會保管您在這些平臺的登入、
不受網路和儲存限額約束、隨應用一起啟動，以及下面清單裡宣告的證書例外與歌詞中繼域名）、「這次不帶模組啟動」時不載入。
第三方音源模組不要求籤名；帶了簽名照舊驗過貼標籤。

只想讀線上平臺的資料（搜歌、按 id 找回歌、歌詞）的模組不用寫音源，用 [`folium.omni`](api.md#foliumomniservice) 即可。

## 2. 清單

```json
{
  "folium": 2,
  "id": "my-source",
  "name": "我的音源",
  "version": "1.0.0",
  "client": "client.mjs",
  "main": "index.cjs",
  "locales": "locales",
  "assets": "assets",
  "sources": [
    {
      "id": "main",
      "name": { "zh-TW": "我的音源", "en": "My source" },
      "requires": ["search@1", "songs@1", "playback.audio@1"]
    }
  ]
}
```

`sources` 裡每一項是一個音源，不執行模組也能知道它提供什麼（「設定 → 音源」、開箱引導、啟用確認都讀它）：

| 字段 | 說明 |
| --- | --- |
| `id` | 模組裡的音源 id。宿主認它的名字是 `folium.<模組 id>.<音源 id>`（內建音源是短 id，如 `qq`），歌曲的 `source` 就是這個名字 |
| `name` | 名字，字串或按語言的物件，最多 64 個字 |
| `requires` | 它要用的標準能力（`search@1` 這樣帶版本）；這臺宿主沒實現其中一個時清單校驗就拒絕。自定義能力不寫在這裡 |
| `keepForMatching` | 開箱引導裡使用者沒勾它時落到「只用於匹配」而不是停用（見第 6 節）。只對內建副本生效 |
| `offByDefault` | 沒有記錄時讀作停用：新裝、升級上來的使用者都要自己去啟用，開箱引導裡也不預先勾選。只對內建副本生效 |
| `enableNotice` | 啟用這家前要讓人看到的一句話，字串或按語言的物件，最多 300 個字；顯示在「設定 → 音源」那一行和開箱引導裡它的那一項下面。只對內建副本生效 |
| `claims` | 接管一個安裝包不帶的內建音源時要接的短 id 和舊資料：`storeKeys`、`partitions`、`userDataDirs`、`legacyCacheDirs`（媒體快取目錄下的舊快取目錄），都不能超出受信表那一行（見第 6 節）。`claims` 裡宿主不認識的欄位會被忽略，不認領任何東西，這樣給新宿主打的包在舊宿主上也裝得上 |
| `certificateExceptions` | 要放寬證書檢查的域名，啟用確認窗口裡列出 |
| `lyricRelayHosts` | 要經宿主歌詞中繼的域名，啟用確認窗口裡列出 |
| `selfSignedUserServers` | `true`：連使用者自己填寫的伺服器（如家裡的 NAS）時接受它的自簽證書。只是如實宣告，請求由 main 入口自己發、宿主攔不住；第三方與覆蓋副本的啟用確認窗口裡列出，內建副本不經確認，在「設定 → 音源」那一行寫明 |

只有 `folium: 2` 才有的其他字段：`locales`（語言表目錄，每種語言一個 `<語言>.json`）、`assets`（靜態資源目錄）、`secrets`（金鑰槽，最多 64 個）、
`contexts`（client 在哪些視窗執行）、`native`（內建音源隨應用帶的原生件；接管副本用自己包裡 `native/` 下的那份，見第 6 節；第三方用不了）。聲明瞭 `sources` 就必須有 `client`：音源在那裡註冊。
空的 `sources` 不算數：清單校驗拒絕，不能拿它換豁免。

`npm run folium:check <目錄>` 會核對清單裡每個音源都在 client 裡註冊了、用到的能力宿主都認得。

## 3. client：註冊音源

```js
export default function activate(folium) {
  const handle = folium.sources.register({
    id: 'main',
    displayName: folium.i18n.key('name.full'),
    shortName: folium.i18n.key('name.short'),
    capabilities: {
      'search@1': { /* … */ },
      'songs@1': { /* … */ },
      'playback.audio@1': { /* … */ },
    },
  });
  // 之后才 await
}
```

- **在 `activate` 的第一個 `await` 之前註冊**，第一屏才找得到它。清單沒宣告的 id、同一個 id 註冊兩次、沒有能力的定義都會拋錯。
  使用者停用的音源根本不註冊（`handle.unregister` 那時什麼也不做）。
- 定義的成員見 [FoliumSourceDef](api.md#foliumsourcedef)：名字、記號（`mark`，一個字加一個顏色，不用平臺的商標圖）、
  `getAvailability`、`describeFailure`、`capabilities`、`itemKinds`、`routeOf`。
- 介面上的文字用模組自己的語言表：交 `folium.i18n.key(...)`，宿主按當時的介面語言取，換語言時跟著變；只能交字串的地方
  （歌單名之類）用 `folium.i18n.text(...)`。見 [FoliumI18nService](api.md#foliumi18nservice)。
- 失敗拋 `folium.sources.error(code, message, details)` 造的錯，宿主按 `code` 認（要登入、沒會員、地區限制、網路……），
  見 [FoliumSourceErrorCode](api.md#foliumsourceerrorcode)。
- **「沒有」和「沒問到」分開答。** 搜歌（`search@1`）答空頁、取歌詞（`lyrics@1.getLyrics`）答 `null`，宿主都當成「確實沒有」：
  自動配歌詞會把它記作這首歌在這裡找不到，連著幾次都找不到就不再自動去搜。請求失敗、超時、被限流、上游拒絕、回答讀不懂，
  都要拋錯，不要吞成 `null` 或空頁；宿主把拋錯當成「沒問到」，不記成沒有，以後還會再問。只有確實沒有時才答 `null` 或空頁，
  比如歌缺了取歌詞必需的標識、上游正常回答了卻沒有這首的歌詞。一條路失敗後改走另一條（換匿名再搜之類），另一條也失敗時同樣拋錯，
  不要拿前一條答的空結果頂上。宿主看不到模組裡面做了什麼，外部模組也無從審計，只能按這條約定理解您的答案：吞掉的失敗會讓
  使用者的歌被當成沒有歌詞、不再去找。這是對已有答法的說明，不是新介面：不守這條的舊模組照常能用，宿主不會因此出錯，
  最多是某首歌的自動搜歌詞被提前停下（使用者手動搜一次就恢復）。
- 渲染時要同步讀的小東西（會話 token、裝置 id）放 `folium.sources.pageStore(id)`，同步讀寫。
- 能力或成員的答案隨賬號、系統變了（getter 的值變了），調 `handle.changed()`，宿主重新讀。
- 不請自來的提示（自己的本地服務停了）用 `handle.notify(...)`。
- client 和 main 之間用 `folium.rpc` / `api.rpc`，和普通模組一樣。

### 能力

能力按標準 id 加版本宣告，一個音源只實現它有的那些：

| 能力 | 做什麼 |
| --- | --- |
| `search@1` | 搜歌（以及專輯、歌手、歌單） |
| `songs@1` | 按 id 取歌、一首歌的已知資訊與可用性；可選的「對應歌曲」（見下面） |
| `playback.audio@1` | 給地址，宿主自己放 |
| `playback.external@1` | 應用外面的播放器，宿主驅動並跟著它 |
| `playback.surface@1` | 播放頁上模組自己的畫面（`<video>`、嵌入頁），聲音也是它自己的（見第 4 節） |
| `reports@1` | 聽歌上報 |
| `lyrics@1` | 自己歌的歌詞；帶 `crossSource` 時也給別的歌、本地歌配歌詞；可選的「歌手別名」（見下面） |
| `auth@1` | 登入與退出（掃碼、瀏覽器、表單） |
| `library@1` | 登入賬號自己的歌單、收藏 |
| `catalog@1` | 專輯、歌手、歌單與其中的歌 |
| `recommendations@1` | 每日推荐、私人 FM 等 |
| `explore@1` | 平臺自己的推薦頁 |
| `mutations@1` | 紅心、歌單增刪、收藏 |
| `covers@1` | 封面按尺寸取圖的規則 |
| `raw@1` | 平臺後端的原始介面，給 `platform.raw` |

成員簽名見 API 參考裡各能力的型別（[FoliumSourceCapabilities](api.md#foliumsourcecapabilities) 列出全部）。幾條約定：

- 宿主不認識的標準能力在模組那一行警告一次、略過；`folium.sources.supports(id, version)` 問這臺宿主實現了什麼。
- 自定義能力寫成 `x.<模組 id>.<名字>@<版本>`，宿主不讀，別的模組經 `folium.omni.capability(sourceId, id)` 取。
- 每個能力可以宣告 `access: 'account'`（只有登入了才能用）；預設是匿名可用。「只用於匹配」只給匿名就能配歌詞或資訊的音源（第 6 節）。
- 同時有幾種播放方式的音源要寫 `routeOf(song)`：同步、不發請求，答這首歌走 `audio`、`external` 還是 `surface`。沒寫、答了沒實現的方式、
  或者拋錯時，按 `capabilities` 裡寫的先後取第一種。
- 歌以外的條目（影片之類）在 `itemKinds` 裡宣告種類和特性（有沒有歌詞、能不能紅心、上不上報），歌用 `kind` 指明。沒宣告的種類按歌對待：
  會去取歌詞、跨源匹配、上報、紅心可點。

### 對應歌曲（`songs@1.counterpartSources` / `getCounterparts`）

有的音源能只憑 id 說出「別家的這首歌，在我這裡是哪一首」（同一個平臺上的同一條錄音，只是經不同的音源去播）。使用者把一張平臺歌單
轉存成 Folia 歌單並選了「改由某個音源播放」時，宿主拿歌單裡的歌來問那個音源；答得出的歌換成它的，答不出的照原樣留著。

- `counterpartSources`：能替哪些音源的歌回答，寫它們的音源 id（內建的是短 id，如 `netease`、`qq`、`kugou`）。可以是 getter，
  變了調 `handle.changed()`。不寫或是空的，`getCounterparts` 不會被調。
- `getCounterparts(songs)`：按順序答每一首在自己這邊的那首（`FoliumSourceSong`），沒有就是 `null`。
- 只做精確對應：要按歌名歌手去找的，答 `null`。宿主不做、也不要音源做模糊匹配。
- 只讀、沒有副作用，最好不發請求。宿主一次問一整張歌單：每次呼叫最多 200 首、最多等 10 秒，一整張最多等 60 秒；超時、拋錯、
  答的不是陣列的那一批全部算「沒有」，
  有一批超時了就不再往下問。雲盤歌和歌以外的條目（影片之類）不拿來問。
- 拿到的每首歌（[FoliumSourceForeignSong](api.md#foliumsourceforeignsong)）只有公開的東西：來源音源的 id、歌在那邊的 `id` 和
  `publicId`、歌名、歌手名、專輯名、時長、封面。來源音源的 `data`、賬號、憑據都不給。
- 答出來的歌之後就當作這個音源的歌存進歌單、拿去播，所以要帶上列表裡要顯示的欄位（歌名、歌手、專輯、封面、時長），
  直接用傳進來的那些就行，不必為此聯網。答了別的音源的歌、不成樣子的東西，宿主當成 `null`。
- 宿主什麼時候不問：音源沒註冊（模組沒裝、沒啟用、還沒載入完）、在「設定 → 音源」裡被停用或只用於匹配（它的歌現在播不了，
  換過去沒有意義）、`getAvailability()` 說沒配好、沒有宣告任何來源。沒配好的音源最好照樣宣告來源：介面才能把它列出來並提示去配。這幾種情況歌全部照原樣留著，介面會說明原因。

內建音源的歌在別的音源眼裡的 id：網易雲的 `id` 是數字歌曲 id；QQ 音樂的 `id` 是 songmid（上游沒給 songmid 的歌是數字 songid），
`publicId` 是數字 songid；酷狗的 `id` 是歌曲的 hash。

### 歌手別名（`lyrics@1.getArtistAliases`，Folium 2.2）

有的音源把歌手寫成另一種文字（本地檔案寫「あいみょん」，音源寫「愛繆」）。給別的歌、本地歌配歌詞和資訊時，宿主會遇到歌名和時長都對、
只有歌手名寫法不同的候選；這時它問音源這些歌手還叫什麼，答得出的名字能讓候選對上。

- 要和 `crossSource` 一起寫；`getArtistAliases(songs)` 收几首自己的歌（一次最多 10 首），按歌手 id（歌的 `artists[].id`）答
  `{ [歌手 id]: 別名[] }`。沒有別名的歌手不列。
- **別名只取歌手自己的資料**：平臺給這位歌手登記的原文名、外文名、本名。不要從歌的簡介、備註、歌詞、專輯名之類的自由文字裡讀：
  翻唱歌的簡介寫「原唱：某某」，那是另一位歌手；專輯名裡的括號也常寫著別人。讀了這些，翻唱會被當成原唱。
- 宿主怎麼用：只問歌名和時長都對上（兩邊時長都已知）、歌手沒對上的候選；別名只當作「同一個名字的另一種寫法」，名字要整個相同，
  不按包含算，一位歌手的別名只用在這位歌手身上，單個字的不算。和同一首歌其他歌手撞名、或者同時對上歌曲的兩位歌手的，那位歌手的別名整批不用。
  門檻不降：別名只是讓歌手這一項算對上。歌名也要靠候選標題括號裡的譯名才對上（兩項都靠別名）時，兩邊時長最多差 1 秒，
  其他情況照舊是 3 秒。
- 宿主按「音源 + 歌手 id」記住答案：有別名的記 24 小時，沒有的記 1 小時，最多記 2000 位歌手。等它的時間和一次搜尋一樣（3.5 秒）；
  超時、拋錯、答的不成樣子都算沒有別名，照常配，不報錯。答案裡不是這幾首歌的歌手的 id、不是文字的、空的、超過 100 個字的都扔掉，
  一位歌手最多留 8 個（宿主也只讀前 8 個）。後臺自動補全資訊時，已經有候選按原寫法就能收下的，不再問別名；匹配視窗照舊問。
- 不寫這個成員：宿主一次都不會問，請求次數不變，歌手別名也不起作用。和這個成員無關、對所有音源都生效的只有一條：候選標題括號裡的譯名
  （以及歌的 `translatedTitles`、`aliases`）可以讓歌名算對上，但只在本地寫了歌手、兩邊時長都已知且對上時才用；本地沒寫歌手的歌不用它
  （「Opening」「Theme」這類通用標題太容易撞上）。
- Folium 2.1 及更早的宿主不認這個成員，也不會問；寫了它的模組在舊宿主上照常載入，不用檢查 `minor`。

### 用表单登录的一种方式（登录方式的 `form`，Folium 2.3）

扫码或浏览器登录之外，有的平台还能让用的人粘贴一把 token 或 cookie 登录。这种方式和别的方式并列在登录窗口的选择器里：

- 在 `getLoginMethods`（或 `resolveLoginMethods`）答的那一种方式上写 `form`，字段、按钮、说明和失败文字的写法同 `getLoginForm`；
  再写 `auth@1.submitLoginMethodForm(methodId, values)`。没有 `submitLoginMethodForm` 的音源，带 `form` 的方式被宿主去掉。
- 选中这种方式时宿主停下正在进行的扫码或浏览器登录，不向平台要码、不开浏览器，在选择器下面画表单，标题和说明用这种方式的
  `label`、`note`；换回别的方式照常开始。
- 扫码是主要的方式时，给扫码那一种标 `preferred`：登录窗口一打开就用它要码，表单那一种留在选择器里。Folium 2.3 起扫码登录才认
  `preferred`；更早的宿主在几种扫码方式之间先等用的人选。
- 提交走 `submitLoginMethodForm`：reject 时错误留在表单上（按 `errors` 里的码显示）；resolve 之后宿主读账号，读不到时表单上说
  登录了却没读到账号，窗口不关。凭据怎么验、存在哪，由音源自己决定。
- 和 `getLoginForm` 的区别：写了 `getLoginForm` 的音源整个只用表单登录，选中它就给表单，没有别的方式；`form` 只管那一种方式。
- Folium 2.2 及更早的宿主不读 `form`，会把这种方式当成普通方式开始（`startLogin(methodId)`）。所以只在
  `folium.host.folium.minor >= 3` 时列出它；网页版的模块没有 folium API，看 `createSource` 拿到的 `env.folium`
  （[网页音源](web-sources.md)，没有它的是更早的网页版）。

## 4. `playback.surface@1`：播放页上的画面

掃碼或瀏覽器登入之外，有的平臺還能讓用的人貼上一把 token 或 cookie 登入。這種方式和別的方式並列在登入視窗的選擇器裡：

- 在 `getLoginMethods`（或 `resolveLoginMethods`）答的那一種方式上寫 `form`，欄位、按鈕、說明和失敗文字的寫法同 `getLoginForm`；
  再寫 `auth@1.submitLoginMethodForm(methodId, values)`。沒有 `submitLoginMethodForm` 的音源，帶 `form` 的方式被宿主去掉。
- 選中這種方式時宿主停下正在進行的掃碼或瀏覽器登入，不向平臺要碼、不開瀏覽器，在選擇器下面畫表單，標題和說明用這種方式的
  `label`、`note`；換回別的方式照常開始。
- 掃碼是主要的方式時，給掃碼那一種標 `preferred`：登入視窗一開啟就用它要碼，表單那一種留在選擇器裡。Folium 2.3 起掃碼登入才認
  `preferred`；更早的宿主在幾種掃碼方式之間先等用的人選。
- 提交走 `submitLoginMethodForm`：reject 時錯誤留在表單上（按 `errors` 裡的碼顯示）；resolve 之後宿主讀賬號，讀不到時表單上說
  登入了卻沒讀到賬號，視窗不關。憑據怎麼驗、存在哪，由音源自己決定。
- 和 `getLoginForm` 的區別：寫了 `getLoginForm` 的音源整個只用表單登入，選中它就給表單，沒有別的方式；`form` 只管那一种方式。
- Folium 2.2 及更早的宿主不讀 `form`，會把這種方式當成普通方式開始（`startLogin(methodId)`）。所以只在
  `folium.host.folium.minor >= 3` 時列出它；網頁版的模組沒有 folium API，看 `createSource` 拿到的 `env.folium`
  （[網頁音源](web-sources.md)，沒有它的是更早的網頁版）。

## 4. `playback.surface@1`：播放頁上的畫面

`playback.surface@1` 是 `playback.external@1` 的成員再加一個 `mount`：宿主像驅動外部播放器一樣驅動它（每半秒問一次 `getStatus`），
畫面由模組自己畫。聲音不進宿主的音訊圖：均衡器、頻譜、automix、音訊快取、影片匯出都不作用於它。

- **盒子**：宿主在播放頁下面給一塊容器，歌詞和字幕畫在它上面，播放頁自己的背景在它顯示時讓開。`mount(container, { song })`
  在宿主接手這首歌時、`play` 之前調，把畫面放進 `container`（ShadowRoot 裡一塊鋪滿的新元素，不接指標），返回拿掉它的函式。
  換歌、換播放方式、停播、視窗沒了時宿主調這個函式。同一個 `<video>` 在兩個容器之間挪動會接著放。`mount` 不要拋錯：拋了盒子是空的，聲音照舊。
- **可見性**：離開播放頁時盒子隱藏，聲音繼續。只有主視窗有盒子：OBS 來源、遙控視窗、匯出窗口裡沒有畫面。
- **窗口重建**：播放器在視窗的頁面裡，主視窗重建（比如切換透明模式）時它跟著沒了。宿主交接時先把它暫停；交接前在放的，
  新視窗按離開時的位置再調一次 `play(song, startSec)`，交接前是暫停的就停在原位。所以 `play` 要能在一個新頁面裡從任意位置開始。
- **沒載入時**：`getStatus` 什麼都沒載入時回空的 `mediaId`，不要拋錯（否則每次視窗重建都多一條警告）；`isStatusForSong` 要能分清是不是這首。
- **DRM**：嵌入頁在這裡放不了網站的 DRM 媒體；隱藏時嵌入頁可能自己暫停。盒子不接指標，要點選的頁面（登入、驗證）不能放進去，放在模組自己的介面裡（比如面板裡經 `folium.ui.embed` 嵌入）。
- 影片類條目記得在 `itemKinds` 裡宣告，並寫 `routeOf`。

示范：[`dev/folium/sample-video-source`](../../dev/folium/sample-video-source/README.md)（三段測試影片走 surface，一首歌走宿主音訊）。

## 5. main 入口與 `api` 的新成員

音源模組的 main 入口拿到的 `api` 是 [FoliumSourceMainApi](api.md#foliumsourcemainapi)：普通模組的全部成員，再加下面這些（普通模組沒有）。
成員的簽名和細節以 API 參考為準：

| 成員 | 做什麼 |
| --- | --- |
| `api.net` | Electron `net` 的 `fetch` / `request`、自己的命名分割槽 `session(name)`、`resolveProxy` |
| `api.net.session(name)` | 分割槽裡的 `fetch`、代理、清儲存，以及給沙箱頁用的 `intercept`（本分割槽的 http(s) 請求都由處理函式應答）和 `refusePermissions`（拒絕一切許可權）。**這兩個每個分割槽只調一次**：撤銷不計數，`intercept` 每种 scheme 只有一個處理函式，`refusePermissions` 撤銷時把分割槽的許可權處理函式一起拿掉 |
| `api.media` | `allow(rule)`：給平臺的媒體地址加跨域頭（可帶有效期、跟隨重定向）；`serve(name, handler)`：`folia-mod://<模組 id>/_media/<name>/…` 的流，支持 Range；`url`、`parseRange` |
| `api.cache` | 併入宿主媒體快取預算的目錄 `dir()`、請宿主修剪 `requestPrune()`、把自己的快取條目交給宿主的快取檢視 `provideEntries()` |
| `api.seal` | 用系統憑據庫（safeStorage）加密 |
| `api.secrets` | 清單 `secrets` 宣告的金鑰槽（第三方音源保管會話用） |
| `api.windows` | 隱藏的沙箱視窗 `hidden()`、主窗口在不在 |
| `api.shell.openExternal`、`api.dialog.pickFile`、`api.host.locale` | 瀏覽器登入、選檔案、介面語言 |
| `api.onBeforeUnload`、`api.onBeforeQuit` | 解除安裝前、退出前收尾（各最多等 3 秒）。`onBeforeQuit` 只要登記著，每次退出都會等它：只在真有收尾要做時登記，做完就撤 |
| `api.onPlayersOrphaned` | 主視窗沒了、也沒有視窗接手播放時，暫停應用外面的播放器 |
| `api.diagnostics` | 登入診斷報告與自檢裡這個音源的那一段 |
| `api.reportError` | 自己處理不了的錯交進宿主的當機報告，不打擾使用者 |
| `api.legacy.store`、`api.paths.legacy`、`api.cache.legacyDir`、`api.native` | 只給內建音源（和接管它們的副本）：受信表或 `claims` 裡認領的舊 electron-store 鍵、userData 目錄、舊快取目錄，以及原生件（內建與覆蓋副本拿隨應用帶的，接管副本拿自己包裡的） |

worker、子程序、本機 HTTP 服務用 Node 自帶的。憑據（cookie、token、密碼）的值不寫進日誌。

## 6. 使用者怎麼管它

- **三種狀態**：「設定 → 音源」裡每個音源一行，啟用 / 只用于匹配 / 停用，命令面板裡有同樣的切換命令，切換不用重啟。
  停用的音源什麼都不執行（main 入口不 `require`、client 不匯入、語言表和媒體規則都不登記），它在佇列、歷史、歌單裡的歌留著、標「音源未啟用」。
  「只用於匹配」只給聲明瞭 `lyrics@1.crossSource` 或 `songs@1.metadataMatch`、並且對應能力匿名可用的音源：它不出現在切換器、登入、搜尋裡，
  一律按沒登入對待，main 入口推遲到它的 client 第一次調 `folium.rpc` 時才啟動。
- **清除資料**：登出並刪掉它的會話（受信表或 `claims` 裡的舊鍵和分割槽、`secrets`、`pageStore`）、`online_provider_<id>_*` 快取、
  `api.cache.dir()` 和模組資料目錄。和停用、解除安裝分開。
- **覆蓋**：`userData/mods` 里同 id 的副本要官方簽名校驗通過、版本更高、`folia` 範圍滿足、使用者確認過一次，才替代內建副本。
- **接管**：安裝包沒帶某個內建音源時（安裝包自己宣告帶了哪些），外部模組可以在 `sources[].claims` 裡寫明要接的短 id 和舊資料，
  經使用者確認後以那個短 id 出現，舊登入、佇列裡的歌接著用。`claims` 不能超出受信表那一行；簽名不匹配的不讓接管；一個 id 只給先確認的那個模組。
  徹底移除的內建音源（汽水，2026-12）在受信表裡留著那一行、標成 `retired`：任何安裝包都不帶它，只有官方簽名（`verified`）的副本能接管，
  未簽名、預覽簽名的只能以自己的名字執行（「設定 → 音源」提示 `claim-not-official`）。
  內建音源自己的舊媒體協議（如 `folia-fnmusic://`）只交給內建副本：接管的模組拿到短 id 後，存下來的這類舊地址回 404。
  安裝包不帶的音源也不帶它的原生件：接管副本的 `api.native` 解析到自己目錄裡的 `native/<名字>/<platform>-<arch>/<入口>`（入口由宿主按名字定），
  名字要清單 `native` 與那一行 `native` 都寫了；路上有符號連結或出了模組目錄答 `native-unsafe-path`，沒帶本系統那份答
  `native-not-in-mod:<名字>:<系統>`。確認視窗會說它帶著自己的原生程式。
- **打包**：儲存庫裡的內建音源用 `npm run sources:pack -- <id>` 打成能「從 zip 安裝」的包：清單補上受信表那一行的 `claims`，給了私鑰就帶
  `folium.sig.json`，聲明瞭原生件的按系統帶上那一份（`--system`；Apple Music 伴侶程式只有 Windows 的）。未簽名的包只能接管（`retired` 那一行連線管也要官方簽名），
  官方簽名、版本更高的才能覆蓋。各家裝上後能跑到哪一步見 [`dev/sources/README.md`](../../dev/sources/README.md) 的「打成 zip」。

### 分發

第三方音源模組不收進 folium-compound 儲存庫，也不經它簽名：放在您自己的儲存庫裡釋出 zip，再到 folium-compound 開
[「Awesome-Folia 登記」issue](https://github.com/chthollyphile/folium-compound/issues/new?template=awesome-entry.yml)，以外部連結登記。
它會出現在應用裡模組市場的「Awesome-Folia · 外部作品」一段，使用者點「前往儲存庫」下載，拖進「設定 → 模組」安裝（要「社群模組」開著），
有問題也去您的儲存庫意見回饋。清單裡寫上 `repository` 和 `bugs`，模組詳情裡就有這兩個連結。

**應用內安裝（推薦）**：儲存庫在 GitHub 上的話，登記時把「應用內安裝」選成「提供」，然後每次發版建一個**正式 Release**
（不是草稿或預釋出），tag 寫 `v<版本>` 或 `<版本>`（x.y.z，與 `mod.json` 的 `version` 一致），附上名為 `<模組 id>-<版本>.zip`
的檔案（和拖進來安裝的 zip 一樣，`mod.json` 在根目錄或唯一的一層目錄裡，`id` 就是登記 id）。folium-compound 每隔幾小時讀一次您的
最新 Release，記下版本和 SHA-256；之後使用者在模組市場裡點「安裝」或「更新」，Folia 直接從 GitHub 下載這個檔案，核對 SHA-256、
id 和版本後按未簽名的模組安裝（啟用時照常要使用者確認）。發新版不用再開 issue。資產名對不上、或者最新 Release 裡沒有它時，
市場裡退回只有「前往儲存庫」。已經登記過的條目要開通，再開一個登記 issue、填同一個 id、選「提供」即可。

### 接管網易雲、QQ 音樂、酷狗：和匿名保底對齊

宿主給 `netease`、`qq`、`kugou` 三家帶了**匿名保底**：這家的音源模組不在或用不了時，宿主自己匿名去平臺網頁介面取歌詞、歌曲資訊和副歌，
只用於歌詞的跨源匹配和歌曲資訊匹配（本地歌、Navidrome 歌配線上資訊），不搜歌、不放歌、不登入。使用者在「設定 → 音源」的「匿名保底」一組
可以整個關掉，那裡也逐家顯示現在由誰提供。保底不在公開契約裡：模組不用、也不能為它宣告什麼，接管這幾家時守下面兩條即可。

**歌曲 id 寫法與保底一致。** 匹配記下的只有平臺和歌曲 id（`matchedLyricsSource` 加歌曲 id、本地歌的 `onlineMetadata.songId`），不記當時是
模組還是保底取的；以後再取這首歌的歌詞，按那時的走法去問。所以同一首歌經您的模組和經保底給出的 id 必須相同：

| 平台 | `id` | 還要寫的 |
| --- | --- | --- |
| `netease` | 歌曲數字 id 的十進位制文本，如 `'186016'` | `lyrics@1.songIdOf` 把正整數的文本認作自己的歌（保底同樣憑 id 就能取歌詞，本地歌按存下的 id 重新取） |
| `qq` | songmid；上游沒給 songmid 的歌用數字 songid 的文本 | 有 songmid 時 `publicId` 寫數字 songid 的文本（不以 0 開頭的正整數，不超過 int32），`lyricIds: { qq: <songmid> }` |
| `kugou` | 歌曲 hash，大寫 | `lyricIds: { kugou: <hash> }` |

本地歌配上 QQ 音樂、酷狗的資訊時，存的是 `lyricIds` 里的 songmid、hash（宿主把它們寫成歌上的 `qqMid`、`kgHash`），網易雲存的是 `id`。
寫法對不上的後果：舊記錄在您的模組裡查不到。查不到時答「沒有這首」不會改問保底，只能等使用者重新匹配；拋錯也只有下面熔斷裡那幾種才計數。

**模組就緒就用模組，保底只補空。** 每個平臺、每項功能（`lyrics@1.crossSource` 的歌詞匹配、`songs@1.metadataMatch` 的資訊匹配）分別判斷：

- 您的模組啟用（或「只用於匹配」）、聲明瞭這項能力、`getAvailability()` 說配好了、這項要賬號時也登入了：用您的模組，保底不發請求。
- 保底只在這幾種情況下頂上：模組沒裝、啟動失敗、還沒註冊；在場但沒宣告這項能力；`getAvailability()` 說沒配好或執行時不可用；
  這項要賬號卻沒登入（包括「只用於匹配」時要賬號的那幾項）；模組熔斷。
- **熔斷**：模組就緒，但連續 2 次丟擲 `network`、`invalid-response`，或帶 `httpStatus: 429`、`retryAfterMs` 的錯誤
  （`folium.sources.error(...)`），這一家改走保底 10 分鐘，到期先回到您的模組。只有這幾種錯誤計數；其他結果（包括答「沒有這首」、
  別的錯誤碼）讓計數歸零。
  單次失敗不當場改問保底：自動匹配本來就會接著問下一個來源。
- 使用者在「設定 → 音源」**停用**的平臺不補：停用就是這家一次網都不聯。
- 也不補的：聯邦搜尋（保底的歌放不了）；啟動後音源還沒到齊的頭幾秒（最多 3 秒，免得剛問了保底、模組隨即註冊上來）；
  保底總開關關著、開箱引導的音源一頁還沒答完、這份建置不帶這家（建置引數 `FOLIA_LYRIC_FALLBACK_PLATFORMS`），或保底自己被平臺限流暫停時。

## 7. 從實驗介面 `omni.providers` 遷過來

Folium 1 的實驗介面 `omni.providers`（[FoliumOmniProviderDef](api.md#foliumomniproviderdef)）還能用，它現在是新登入檔上的一層薄殼。
要更多能力（登入、曲庫、歌單改動、外部播放、自己的網路與儲存）就改寫成音源模組：

1. 清單改 `"folium": 2`，加 `sources`，去掉 `experimental` 里的 `omni.providers` 和為它宣告的 `net.fetch`。
2. `search` → `search@1`，`getSong` → `songs@1`，`getAudioUrl` → `playback.audio@1`，`getLyrics` → `lyrics@1`；歌曲從
   `FoliumProviderSong` 換成 [FoliumSourceSong](api.md#foliumsourcesong)。
3. 要在主程序裡請求的（憑據加密、跨域、本地服務）挪進 main 入口，用 `api.net`、`api.seal`、`api.media`。

## 8. 示範與儲存庫裡的音源

- [`dev/folium/sample-source-full`](../../dev/folium/sample-source-full/README.md)：實現每個標準能力族的契約測試音源，外加一個外部播放器音源和一個自定義能力。
- [`dev/folium/sample-video-source`](../../dev/folium/sample-video-source/README.md)：`playback.surface@1`。
- 儲存庫裡的內建音源在 [`sources/`](../../sources/README.md)，每家的 `README.md` 寫它靠哪個上游、版本釘在哪。它們怎麼建置、依賴怎麼打包、
  安裝包帶哪幾家見 [`dev/sources/README.md`](../../dev/sources/README.md)。往 Folia 儲存庫里加一個平臺的步驟見
  [`src/services/onlineMusic/README.md`](../../src/services/onlineMusic/README.md) 的「接入一個新平臺」。
- 網頁版和 Docker 不跑模組：要在那裡用一個沒編進建置的平臺，平臺維護者另提供一個外部網頁音源模組，由部署者配置載入，見
  [外部網頁音源模組](web-sources.md)。
