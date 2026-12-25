<!-- docs/library-suites.md：音樂庫瀏覽的 headless core 與 UI suite 之間的關係，以及一套 UI 可以 / 建議實現的 core 能力。 -->

# 音樂庫：core 與 UI suite

這份文件講清楚兩件事：

1. 音樂庫瀏覽（首頁、集合詳情、歌手頁）與線上賬戶（掃碼登入、選平臺、切換確認、登出）的程式碼怎麼分成「core」和「UI suite」，它們之間怎麼配合；
2. 想寫一套新的 UI 時，core 提供了哪些能力、哪些建議實現、哪些可以不做。

程式碼都在 `src/library/` 下。目前有三套 suite：

- `grid`：預設 suite，也是**回退 suite**——未知 id、某套 suite 缺某個 surface 時都由它渲染。
- `bravais`：library v2 的正式新 UI（「一面牆 + 一道縫」），實現 home / collection / artist 三個 surface（account 回退到 grid），開發階段是沒做過選擇的使用者的**初始選擇**。
- `tui`：開發驗證 suite，預設關閉，需顯式啟用。

選哪套、初始選擇與回退見「選哪套：設定項、初始選擇與回退」。

## 一句話

**core 負責「資料和規則」，suite 負責「長什麼樣、怎麼操作」。** core 說「這個歌單現在能刪歌、能訂閱」；suite 決定「刪歌是點卡片上的紅色按鈕，還是按 Delete 鍵」。同一份資料、同一套規則，可以有任意多套 UI。

## 四個角色

```mermaid
flowchart LR
    Shell[應用外殼<br/>Home / App] --> Host[宿主 library/app<br/>建立資源、控制器、埠]
    Host --> Registry[registry.ts<br/>按 surface 選 suite]
    Registry --> Grid[suites/grid]
    Registry --> Bravais[suites/bravais]
    Registry --> Tui[suites/tui]
    Grid --> Core[core<br/>契約 · 規則 · 資源 · 狀態 · hooks]
    Bravais --> Core
    Tui --> Core
    Bravais --> Wall[components/wall<br/>共享 wall 引擎]
    Host --> Core
    Core --> Svc[既有服務<br/>Omni · 本地曲庫 · Navidrome · 播放器]
```

| 角色 | 位置 | 做什麼 | 不做什麼 |
| --- | --- | --- | --- |
| core | `src/library/core/` | 定義能力；載入、快取、分頁；判定「此刻能不能做」；執行刪歌、訂閱等動作；儲存篩選詞、選中項、焦點；持有線上賬戶的掃碼登入、待確認切換與登出流程 | 不知道任何 UI 長什麼樣，不 import 任何 suite 或元件 |
| suite | `src/library/suites/<id>/` | 把 core 的資料畫出來，把按鍵 / 點選對映成 core 的動作；宣告自己實現了哪些能力 | 不自己請求資料，不直接調 Omni / Navidrome / 本地曲庫服務，不讀賬戶 store，不 import 別的 suite |
| 宿主 | `src/library/app/` | 為當前開啟的頁面建立資源和控制器，接好播放、編輯等埠，掛載共用的對話方塊，通過 registry 渲染當前 suite（以及它的常駐舞臺）；建立線上賬戶 controller（`useLibraryAccountController.ts`），接好切換清理埠（`createLibraryAccountPort.ts`），在首頁外殼裡按 suite 渲染賬戶介面（`LibraryAccountHost.tsx`） | 不畫具體介面 |
| registry | `src/library/registry.ts` | 自動發現 `suites/*/entry.ts`；給定「哪個頁面 + 使用者選了哪套 suite」，返回該渲染的元件和它宣告的動作；給出生效 suite 的 stage | — |

suite 可以 import `src/components/`（共享元件，例如 bravais 用的 wall 引擎 `src/components/wall/`）、`src/hooks/`、`src/stores/` 里的 app 級 store（播放、動效設定等），但不碰 core 的 service（`*.service.ts`）、不讀賬戶與網易後端 store（見「賬戶」與「規則」兩節）。

core 按功能分資料夾：`account/`、`artist/`、`collection/`（含 `resource/`、`mutations/`）、`directory/`、`home/`（含 `online/`、`navidrome/`）、`suite/`、`shared/`（幾個功能共用的契約、資源 registry 與會話）。每個檔案屬於哪一層由檔名說，依賴只能從上往下：

| 層 | 文件名 | 內容 |
| --- | --- | --- |
| contract | `*.contract.ts` | 只有型別：能力清單、各頁面的 props、資源快照、埠介面 |
| model | 其它文件 | 純函式：篩選、條目身份、批次範圍、能力判定、賬戶規則（選平臺、可登出、登入文案）、導航棧規則 |
| service | `*.service.ts` | 資源（載入、分頁、快取、作廢晚到結果）、動作控制器、賬戶 controller 與登入會話 |
| state | `use*Store.ts` | zustand store：瀏覽會話、目錄會話、隱藏項、當前 suite、外觀動作註冊 |
| binding | 其余 `use*.ts(x)` | React hooks：訂閱資源、讀寫會話、拿到動作、註冊外觀動作 |

沒寫字尾的檔案按 model 查：它去調 service 或讀狀態，分層檢查當場失敗。判斷寫在 `dev/mcp/ts-code-map/libraryLayers.mjs` 一處，Dedicatus 的分層規則（D201–D211，`dev/dedicatus/rules.mjs` 的 `BOUNDARY_RULES` 和 `dev/dedicatus/importPins.mjs`）和 `test/unit/stores/storeContract.test.ts` 都讀它，違反會直接報錯。

## 環境與依賴注入

契約、純計算和資源 / 動作 controller 不依賴 React、元件、DOM 几何、CSS 或 framer-motion；React 生命週期與訂閱在 binding 文件（`use*.ts(x)`），Zustand 狀態在 `use*Store.ts`。`core/suite/suite.contract.ts` 是宿主與檢視之間的結構化裝配協議：`Theme`、`isDaylight` 等展示輸入不參與資源或 controller 的業務規則，元件型別也沒有引入 React。

預設裝配複用 Folia 現有環境服務。需要在其他執行環境中複用 controller 時，應注入對應依賴，而不是從 suite 直接訪問這些服務；當前整個 `src/library/` 沒有獨立 npm 包、跨框架或服務端執行承諾。

| 預設裝配入口 | 環境依賴 |
| --- | --- |
| `core/collection/resource/createCollectionResource.service.ts` | Omni、應用快取 / IndexedDB、當前 Navidrome 賬號與伺服器作用域；本地集合接收宿主已解析的曲目 |
| `core/collection/resource/navidromeCollectionTracks.service.ts` | Navidrome 配置儲存、Subsonic 請求、現有播放佇列轉換 |
| `core/collection/mutations/collectionMutationDeps.service.ts` | Omni 變更、應用資料庫的快取失效 |
| `core/artist/artistResourceDeps.service.ts` | Omni / Navidrome、本地封面與佇列轉換、翻譯與等待埠 |
| `core/home/online/onlineHomeFeedDeps.service.ts` / `onlineHomeProvider.service.ts` | 當前 provider、賬戶與 feed、封面 metadata |
| `core/home/navidrome/navidromeHomeLibraryDeps.service.ts` / `core/directory/localDirectoryTreesDeps.service.ts` | 當前 Navidrome 配置與概覽、本地匯入根快照 |
| `app/createLibrary*Port.ts` / `useLibraryHomeResources.ts` | 播放與導航 store、匯入匯出、對話方塊、狀態提示、收藏專輯重新整理事件 |
| `core/account/providerAccountDeps.service.ts` | Omni 的登入 auth（開始、輪詢、取消、TTL、登入方式、本地服務、診斷、自檢）、讀賬號與 provider 登入檔、`useOnlineProviderAccountStore`（provider 列表與當前平臺）、window 定時器、`__APP_VERSION__` / `navigator` 與建置來源 |
| `app/useLibraryAccountController.ts` / `createLibraryAccountPort.ts` | App 的登出與登出前的問話（`useProviderSignOut`）；切換清理時的播放 store、播放器控制程式碼、歌詞、prefetch / track profile 執行態、搜尋與集合導航 store |

`core/account/providerAccountController.service.ts` 與 `providerLoginSession.service.ts` 本身只經埠工作（auth、賬戶讀寫、重新整理 / 登出、切換清理、時鐘、診斷環境），不 import Omni、store（`use*Store`）或 React，分層測試檢查這一點；單測注入假埠與手動時鐘。賬戶真源仍是 `useOnlineProviderAccountStore`，controller 不建第二份賬戶狀態。

## 相容介面與遷移結束點

P5 收尾後，首頁、集合與歌手業務的真源統一為 core 資源、會話與 controller。舊 libraryUi 目錄和無消費者的業務轉出已移除；新增 suite 不再從舊元件位置取得業務實現，也不增加第二套載入或快取流程。

以下介面仍有應用消費者，保留在適配邊界：

- `components/app/home/gridViewCollectionAdapters.ts` 將現有應用輸入轉換成 core 描述，並解析本地曲目、封面和排序；來源通用適配及 `GridView*` 類型別名繼續供導航、搜尋與播放器入口使用。
- `homeSurfaceTypes.ts` 的契約別名、grid 的 collection / artist surface 展示适配、命令面板的 Grid 命令 ID 對映繼續使用；業務能力和操作範圍仍由 core 判定。
- 收藏專輯重新整理事件、舊瀏覽恢復記錄的讀取 / 單向遷移、隱藏歌單的儲存 key 和格式保留。佈局記錄屬於各 suite，顯式完成頁面時由宿主統一清除。重新整理後恢復開啟的集合仍不在本次範圍內。

資源 registry 有界保留已釋放資源並回收孤立例項；suite resolver 按實際解析的 suite、surface 與回退狀態共享結果，未知或當前建置停用的 ID 不再擴張快取。未知 ID 仍沿用預設 suite 的現有解析標記；已註冊 suite 缺少某 surface 時 `isFallback` 為 true。

線上曲目快取沿用 main 的 schema 7，保留原始 `nextOffset`、`hasMore` 與 `total`。混合分頁的可見歌曲數可能少於上游位置，不能按行數恢復；舊快照缺少安全游標時重新讀取，已完成快照也不按集合估計總數繼續補頁。日推卡片由首頁 feed 的 provider 能力決定，空結果與不支援分別表達。

沒有可靠更新時間的歌單與專輯，已讀取的資源在現有有界 LRU 中最多複用 5 分鐘（從首頁成功讀取時算起，不因再次開啟延長），不把無版本磁碟快照視為有效。此類資源按賬號隔離；歌曲數變化、手動重新整理、刪除曲目或超時後重新讀取，不對每日推薦與私人 FM 啟用此兜底。QQ 自建歌單使用 `/user/playlist` 的秒級 `updateTime` 轉成毫秒作為版本，快取回讀保留毫秒值；空的“我喜歡”實測該值隨讀取變化，不採用它的版本。

## 一次「開啟歌單並刪一首歌」是怎麼走的

1. 使用者在首頁點開一個歌單。首頁只調用 `onOpenGridView(歌單描述)`，導航 store 記下「現在開啟的是它」。
2. 宿主看到導航變化：為這個歌單拿到一份**資源**（負責載入曲目）和一個**變更控制器**（負責刪歌、訂閱等）。宿主自己不訂閱它們。
3. 宿主問 registry：「`collection` 頁面，使用者選的是 tui，該用誰？」registry 返回 TUI 的集合元件，以及 TUI 宣告的動作清單。
4. TUI 元件訂閱資源，拿到曲目，畫成列表。
5. 使用者按 Delete。TUI 調 `mutations.removeEntry({ entryKey, track })`。
6. 控制器先問 core 的規則「這個歌單能刪歌嗎」，再調上游介面；上游確認後，更新資源。
7. 資源一更新，**所有訂閱它的 UI 同時看到**。如果這時切回網格，網格拿到的是同一份資源：不重新請求，篩選詞和焦點也還在（它們在瀏覽會話裡，不在元件裡）。

網格刪歌時有 460ms 的卡片退出動畫。動畫是網格自己的事：它在展示層「按住」舊的一幀，動畫放完再顯示已提交的資料。core 不等動畫，TUI 也不受影響。bravais 同理：它比較前後兩份條目認出移除，先把被刪的那一格翻成空、按住舊幀，再讓後面的條目依次前移一格（兩段翻牌），也不需要 core 通知。

## 能力是怎麼定義的

core 把能力分成兩級：

- **surface（頁面）**：`home`（首頁與目錄）、`collection`（集合詳情）、`artist`（歌手頁），以及疊在首頁之上的 `account`（切換確認；登入在共用的登入窗口裡，見「賬戶」一節）。
- **動作**：每個 surface 上的語義動作，例如集合頁的 `play-scope`（播放當前篩選範圍）、`remove-entry`（刪掉一個條目）。

一個動作最終出現在 UI 和命令面板裡，要同時滿足兩條：

| 條件 | 誰說了算 | 例子 |
| --- | --- | --- |
| core 判定「這個物件此刻能做」 | core 的規則（`core/<功能>/` 下的 `*Capabilities.ts`、`*Surface.ts`） | 別人的歌單不能刪歌；載入中不能重新拉取 |
| suite 宣告「我的 UI 做這件事」 | suite 的 `entry.ts` | TUI 沒有歌單選擇器，所以不宣告 `add-to-playlist` |

**沒實現的 surface 會回退到預設 suite（grid）**：某套 suite 沒有歌手頁，開啟歌手時就由網格渲染，使用者照樣能用。**沒宣告的動作**則既不出現在這套 UI 上，也不出現在命令面板裡，避免「面板裡有、介面上卻做不到」。

core 之外，suite 還有兩類自己的操作：

- **區域性動作**（`extraActions`）：掛在某個 surface 上、只屬於這套 UI 的動作，例如網格集合頁的「開關資訊面板」「開關曲目側欄」「編輯模式」。
- **外觀動作**（manifest 的 `chromeActions`）：不挂在任何 surface 上的呈現操作，只出現在命令面板裡，例如 bravais 的縫等級、開啟列表、透光檔位。見「外觀動作（suite-chrome）」一節。

## 宿主交給每個頁面的東西

不管是哪套 suite，同一個頁面拿到的輸入完全一樣（型別在 `core/suite/suite.contract.ts`）：

| 頁面 | 主要輸入 |
| --- | --- |
| collection | `collection`（描述）、`resource`（曲目資源）、`mutations`（變更控制器）、`playback`（播放埠）、導航（`onBack` / `onDone` / `onOpenAlbum` / `onOpenArtist` / `onPopTo`）、`declaredActions`、`isInteractive` |
| artist | `collection`、`resource`（歌手資源：詳情、熱門歌曲、專輯）、`playback`、導航（同上）、`onEditEntity`、`declaredActions`、`isInteractive` |
| home | 首頁資料（歌單、本地曲庫……）、`account`（線上賬戶 controller：provider 列表、當前平臺、選平臺、登出）、`homeResources`（收藏專輯、電臺 feed、首頁動作、Navidrome 概覽、資料夾樹）、`directoryActions`（目錄批次動作）、`onOpenGridView`、`declaredActions`、`isInteractive` |
| account | `account`（同一個 controller）、`layer`（首頁 surface 交上來的賬戶層）、`theme`、`isDaylight`、`declaredActions`（賬戶動作）、`isInteractive`（首頁外殼層的值） |
| stage（可選，見「常駐舞臺」） | `isInteractive`、`theme`、`isDaylight`、`navigation`（導航快照：`depth` / `origin` / `activeType` / `trail`）、`reportPlayerOcclusion`、`reportPlayerBackdrop`、`onBackToPlayer?`、`onTogglePlayback?`、`onEnterPlaybackView?`、`onOpenLattice?` |

`isInteractive` 為 false 時（例如另一層蓋在上面、或正在退場），頁面不要接鍵盤、不要往命令面板註冊。

## 導航棧：壓棧、返回與跳層

集合與歌手頁是一個導航棧（`src/stores/useCollectionNavigationStore.ts`），執行都在宿主（`src/library/app/GridViewOverlayHost.tsx`）與 `src/hooks/useAppNavigation.ts`，suite 只按手勢選一個回撥。

### 壓棧：只摺疊緊鄰往返

`core/collection/collectionNavigation.ts` 的 `resolveCollectionPush(snapshot, collection)` 決定一次開啟怎麼落：

- 棧頂就是它 → `noop`；
- 正好是倒數第二層（X → Y → X）→ `back`：當作一次返回，瀏覽器歷史同步退一步（`popCollectionLayer({ leaveLayer: true })`，連同這一層之上 suite 自己寫的面板記錄一起越過，見下面「suite 自己的 history 記錄」）；
- 其余 → `push`。棧裡**可以有重複的集合**，深度不設上限（A › B › C › D › E 再開啟 B 是壓棧，不會丟掉 C、D、E）。

`useCollectionNavigationStore.push` 返回這個決定。宿主只在 `push` 分支跑 `transitions.beforePush`；`back` 分支與瀏覽器後退一樣，由彈棧通知跑一次 `beforeBack`。`history.back()` 在途（popstate 落地前，≤1 秒）時忽略新的壓棧與跳層。

### 返回：「完成」與「離開」

同一個手勢在每套 suite 裡含義相同：

| 手勢 | 回撥 | 含義 | 宿主做什麼 |
| --- | --- | --- | --- |
| 顯式的返回按鈕 | `onDone` | 看完了 | 清掉這一層的瀏覽會話（篩選、焦點）；讓**每一套** suite 忘掉這一層的佈局記錄（manifest 的 `layout.forget`，網格丟掉 `folia_gridview_state:v2:` / `folia_artist_grid_state:v2:` 兩份記錄，bravais 丟掉 `folia_bravais_layout:v1:`）；再返回 |
| Escape 階梯的最後一步 | `onBack` | 離開但保留 | 只返回 |
| 瀏覽器後退 | —（不經過 suite） | 離開但保留 | popstate 彈棧之前由導航 store 通知（`subscribeCollectionPop`），宿主讓渲染這一層的 suite 跑 `transitions.beforeBack` |
| 麵包屑跳層 | `onPopTo(depth)` | 一次退回到某一層 | 見下面「跳層」 |

要點：

- 兩條返回路徑都只跑一次 `beforeBack`：應用內返回先跑，再走 `history.back()`；隨後的彈棧通知認出這是同一次彈棧，不再跑。瀏覽器後退時 `beforeBack` 也是在介面與導航 store 都還沒變的時候執行，網格的反向移形換影與卡片散開和點返回按鈕一樣出現。
- 「完成」先清會話再返回。離開的那一層解除安裝時如果還想把焦點寫回（TUI 會），要先比較會話的「代」（`getLibrarySessionGeneration`）：掛載以來被清過就不寫，否則會把剛清掉的會話又寫出來。
- 佈局記錄不在 core 裡，但「忘掉」要由宿主統一發起：在 TUI 裡看完的集合，下次在網格里開啟也應該從頭開始。有佈局記錄的 suite 在 entry 裡給 `layout: { forget(sessionKey) }`。

### 跳層：`onPopTo` 與 `trail`

- **`onPopTo(depth)`**（`LibraryCollectionNavigation.onPopTo`，經 `useAppNavigation.popCollectionTo` → `HomeViewModel.onPopCollectionTo` → 宿主 prop 交給集合 / 歌手 surface）：`depth` 是保留的層數（與導航快照的 `depth` 同一种量，0 = 整個關掉），棧有重複時按位置算；不比當前淺、負數、非整數時什麼都不做。導航層在歷史日誌（`src/hooks/navigationHistoryJournal.ts`）裡找到目標層的第一條記錄後 `history.go(-k)`，一次 popstate；找不到時兜底為通知彈棧 + 壓一條截短的記錄。呼叫方**不要**自己跑 `beforeBack`（彈棧通知觸發一次），也不要先關自己的面板。
- **`trail`**（`LibraryNavigationContext.trail`，`core/collection/collectionNavigation.ts` 的 `projectNavigationTrail` 投影）：導航棧每一層的 `{ key, name, type }`（key = collectionKey），自底向上按位置，重複的集合各佔一項，長度等於 `depth`。麵包屑用它顯示中間層的名字；宿主總會給，測試替身可以不給（當作不知道中間層的名字）。stage 的 `navigation` 與轉場鉤子的上下文都帶它。

### suite 自己的 history 記錄

suite 可以為自己的「導航狀態」（例如 bravais 的列表 / 目錄樹面板：打開面板是一次導航，瀏覽器後退先關面板）寫 history 記錄，規則：

- 沿用 `useAppNavigation` 的歷史狀態形狀：拷貝當前記錄（含 `appHistorySession`），加上自己的標記（bravais 是 `bravaisPanel: 層 key`）、`appHistoryIndex + 1` 后 `pushState`。這樣歷史日誌認得它是本會話的記錄。
- 宿主 popstate 在這類記錄之間來回時導航棧不變，不算彈棧，不跑 `beforeBack`；suite 自己聽 popstate 按標記開合。
- 應用內返回（返回按鈕 / Esc）在面板記錄在頂上時只關面板；N1 的摺疊往返與 `onPopTo` 跳層會越過它們：`findLayerBaseIndex` 把「往回連著的、首頁檢視、集合棧逐層一致」的記錄認作同一層，摺疊往返退到上一層、跳層落在目標層的第一條記錄上。網格與 TUI 不寫這種記錄。

## 轉場與背景板

集合和歌手頁的轉場由實際渲染該 surface 的 suite 提供，包括回退到預設網格的情況。宿主不讀取網格的動效設定，也不儲存網格專屬時長。

`transitions.backdrop` 是可選的訂閱介面（型別在 `core/suite/suite.contract.ts`）：

- `getSnapshot()` 返回穩定的快照：`enabled`、`enter`，以及可選的 `exit`。`enter` / `exit` 包含以秒計的 `duration` 和四點貝塞爾曲線 `ease`；沒有 `exit` 時退場沿用 `enter`。
- `subscribe(listener)` 返回退訂函式。suite 自己解析設定，只有最終快照變化時通知；宿主通過 `app/useLibraryBackdrop` 訂閱，切 suite 時自動換訂閱。
- `enabled` 控制這套 suite 的 `beforePush` / `beforeBack` 與 `Overlay`。沒有宣告背景板時使用 0.18 秒的中性淡入淡出，並保留該 suite 已宣告的轉場鉤子；服務端渲染也使用中性快照。

`transitions.reset` 在切換 suite 時對每一套都呼叫（`app/switchLibrarySuite`），丟掉還沒用掉的轉場計劃。

各 suite 的做法：

- **網格**在 `suites/grid/transitions/gridBackdrop.ts` 解析「降低動態效果」的 `collectionMorph` 設定：正常入場 0.62 秒、退場 0.28 秒；降低動效時使用 0.18 秒中性背景板，並關閉移形換影（`Overlay`）。應用內返回與瀏覽器後退仍走同一套 `beforeBack`，一次返回只調用一次。
- **TUI** 沒有宣告轉場，使用中性背景板。
- **帶 stage 的 suite（bravais）** 的轉場由 stage 觀察導航深度驅動，所以只宣告需要的鉤子：`beforePush`（宿主壓棧前記下起點磁貼）與 `reset`（丟掉沒用掉的起點）。不宣告 `beforeBack`（應用內返回、瀏覽器後退、摺疊往返、跳層都是一次深度變淺，stage 各翻一次）、`Overlay` 與 `backdrop`（宿主不給它墊背景板；「降低動態效果」由 stage 自己解析）。entry 只能靜態 import react，鉤子的實現由 stage 的 chunk 載入後裝上，沒選過它的人鉤子是空操作。

## 常駐舞臺（stage）

有的 suite 不是「首頁一張圖、集合層蓋一張圖」，而是一塊橫跨首頁與集合層的畫面（bravais 的整面牆：換層時牆上的磁貼原地翻牌，不能因為換 surface 而重掛）。這種 suite 在 manifest 上宣告可選的 `stage`（型別 `LibrarySuiteStageProps`，在 `core/suite/suite.contract.ts`）：

- **輸入**：`isInteractive`（首頁外殼層的值，集合層開啟時仍為真；上面蓋了別的層時為假）、`theme`、`isDaylight`、`navigation`（集合導航快照：`depth` / `origin` / `activeType` / `trail`，首頁時 `depth` 為 0），以及回撥 `reportPlayerOcclusion` 與 `reportPlayerBackdrop`（見下面「遮擋播放頁」「透出的畫面」）與可選的 `onBackToPlayer`（回到播放頁，與首頁資料的同名回撥同一個；bravais 左上角的隱藏式返回在首頁根層、有歌時用它，不在根層時它是縫裡 ‹ 的層返回）、`onTogglePlayback`（暫停 / 繼續正在播放的那首，首頁資料的同名回撥；bravais 正在播放的聚焦卡上的播放鍵用它）與 `onEnterPlaybackView`（按「播放後進入的檢視」去 Lattice 或播放頁，「留在原處」時去播放頁，與播放膠囊同一條規則；bravais 聚焦卡的「進入」用它）、`onOpenLattice`（進入 Lattice，首頁資料的同名回撥，與首頁工具格「佇列拼貼」同一個入口；bravais 右下角工具面板的「前往 Lattice」用它）。牆上工具面板的洗牌、生成主題、音量預覽、前往播放頁與佇列編輯不經 stage 契約：App 在 `WallToolsDockHost` 上提供牆面工具宿主（`components/wall/wallToolsHost`，App 側由 `components/app/wall-tools/useAppWallToolsHost` 組裝，命令面板的同一條命令 `theme-generate-current` / `playback-shuffle` 與佇列操作），bravais 與 Lattice 的工具面板經 `components/wall` 直接讀它；音量本身讀寫應用的音量 store。播放埠另有可選的 `togglePlayback`（同一個開關），網格在「留在原處」時給正在播放的卡片用。導航快照不含當前層的資料；層身份與內容由這套 suite 的 surface 交給 stage。
- **分工**：stage 負責畫面；這套 suite 的首頁 / 集合 / 歌手 surface 不畫畫面，只把自己的資料投影成層描述交給 suite 內部的 store，並照常註冊命令面板。
- **宿主怎麼掛**：`GridViewOverlayHost` 經 `registry.resolveLibraryStage(store 的 suite)` 只挂**生效 suite** 的 stage（未知 id 生效的是 grid，grid 與 TUI 都沒有 stage），掛載位 `app/LibrarySuiteStageSlot.tsx` 在首頁容器之後、中性背景板與集合層之前，包 `Suspense`（fallback 為 null）。開啟 / 關閉集合只換 props，不重掛；換 suite 時解除安裝（換成另一套帶 stage 的 suite 時重掛）。首頁外殼整個解除安裝時（播放頁全屏約 350ms 后 `Home` 返回 null）stage 也解除安裝，跨解除安裝要保留的佈局放進 sessionStorage 或模組級 store，並在 `layout.forget` 裡能丟掉。設定彈窗蓋在首頁上時首頁外殼**不解除安裝也不隱藏**（2026-10-09，使用者要求）：首頁層照常顯示在設定的半透明遮罩下面（不淡出、不 `visibility: hidden`），只是不可交互（`isInteractive` 為假、首頁層 `pointer-events: none`，鍵盤讓給設定）；關掉設定原樣回來，不重新入場、不重新請求。規則在 `components/app/presentation/buildHomeSurfacePresentation.ts`：`shouldKeepHomeMounted`（挂着）、`shouldRevealHomeSurface`（看得見：首頁檢視且沒被面板蓋住，或交接進 Lattice 期間）、`shouldShowHomeSurface`（可互動：首頁檢視且設定彈窗與面板都沒蓋著）。播放頁上開啟設定不受影響（首頁本來就沒顯示）；面板蓋著、回播放頁、Lattice 照舊。
- **背景板與首頁**：渲染當前層（集合或歌手頁）的 suite 正是挂着 stage 的那套時，宿主不渲染中性背景板，首頁容器也不加 `visibility: hidden`（`aria-hidden` 與 `pointer-events: none` 照舊）；當前層回退到 grid 時與沒有 stage 一樣。規則是 `core/suite/libraryStage.ts` 的 `resolveLibraryLayerPresentation`。
- **和 `transitions.Overlay` 的區別**：Overlay 是**每一套** suite 都常駐掛載的轉場層，只拿到 `enabled`，`enabled=false`（降低動效、或當前層不歸它）表示「不做轉場」，承載不了常駐畫面；stage 只在這套 suite 生效時掛載，是畫面本身。網格的移形換影繼續用 Overlay；有 stage 的 suite 一般不需要 Overlay。
- **按需載入**：非預設 suite 的 stage 必須是 `React.lazy`（D309，`dev/dedicatus/suiteEntries.mjs`），沒選它的使用者不載入它的 chunk。
- **與 Lattice 的翻牌交接**（可選，manifest 的 `stageWallHandoff`）：進 / 出 Lattice 時 stage 與 Lattice 疊著換內容，而不是首頁層瞬間解除安裝、Lattice 整層淡出。協議在 app 層的 `src/stores/useWallHandoffStore.ts`：stage 用 `registerHomePeer({ canHandoff, seeThrough, reduced })` 登記「首頁牆」，App 的 director（`components/app/presentation/wallHandoffDirector.ts`）在檢視切換的同一刻開會話；stage 按會話階段（進 Lattice：closing → flipping；回來：waiting → flipping → opening）合上 / 張開縫與窗、翻出 / 翻進磁貼，用 `markHomeReady` 報準備好（進 Lattice 時帶上起點與對齊資訊，回來時帶上有沒有窗），回來時掛上就 `reportSeeThrough`。會話期間宿主讓首頁層留著（進）或 Lattice 留著（出），不跑首頁層的 0.25s 淡入淡出；visualizer 的掛載多一條「交接要求掛著」（見下一節）。離開 Lattice 時 stage 還沒掛上，宿主據 `registry.libraryStageHandsOffWall(suite)` 決定要不要讓 Lattice 等它接手；不宣告的 suite（grid / TUI）照舊。時間表與對齊幾何在 wall 引擎的 `components/wall/wallHandoff.ts`，bravais 的實現見設計稿 §7「進 / 出 Lattice」。

### 遮擋播放頁（`reportPlayerOcclusion`）

stage 用 `reportPlayerOcclusion(occludes)` 告訴宿主自己此刻是否**完全**蓋住了下面的播放頁（visualizer）。只有畫面完全不透光時才報 `true`（bravais 的「實色」檔）；只要有透光處（窗、半透明材質）就報 `false`；沒報過視為 `false`。值不變時重複報告沒有開銷，函式引用在同一次掛載內穩定。

- 宿主怎麼用：掛載位把報告寫進 `src/stores/useLibraryPlayerOcclusionStore.ts`，App 讀 `selectLibraryOccludesPlayer`，visualizer 的掛載條件是 `handoffKeepsVisualizer || (currentView !== 'lattice' && hasLatticeExited && !(shouldRevealHomeSurface && libraryOccludesPlayer && hasLibraryOcclusionSettled))`（`components/app/presentation/playerVisualizerMount.ts`）。`handoffKeepsVisualizer` 來自與 Lattice 的翻牌交接（`wallHandoffPresentation`）：stage 有窗時，進 Lattice 在窗關上之前、回來從 stage 報「有窗」起都掛著。App 不認識任何 suite，也不讀 suite 的偏好。
- 時序：進入時首頁顯示著並且遮擋持續約 0.3 秒（首頁 0.25 秒淡入結束）之後才解除安裝 visualizer（`hooks/useLibraryOcclusionSettled.ts`），淡入過程中仍能看到它；首頁一不顯示（回播放頁、面板蓋上）或 stage 改報 `false`，同一次渲染裡就重新掛載。設定彈窗蓋著首頁時首頁仍顯示在遮罩下面（遮罩是半透明的黑，不模糊，透出來的是牆而不是播放頁），遮擋照舊成立、visualizer 不重挂——設定開著時也省下 visualizer 的渲染與重新初始化；在設定裡切到透光檔時 stage 改報 `false`，照常立即掛上。改報 `false` 之后 visualizer 出畫面前有一小段空白（Pixi 初始化），透光的 suite 應在透光處自己墊一層底色。
- 復位不靠 stage：掛載位解除安裝（包括離開首頁約 350ms 后 `Home` 返回 null）、換 suite、生效 suite 沒有 stage 時自動回到 `false`，stage 不需要在解除安裝時報 `false`；已解除安裝的 stage 晚到的報告不生效。grid / TUI 沒有 stage，永遠是 `false`，visualizer 的行為與以前相同。

### 透出的畫面（`reportPlayerBackdrop`）

stage 用 `reportPlayerBackdrop({ lyrics, blur })` 告訴宿主：從它的透光處透出來的 visualizer 要不要畫歌詞文字、要不要模糊（bravais「牆後的畫面」設定，2026-10-09）。只有畫面有透光處時才可能報 `true`；沒報過、復位後都是兩項 `false`（與沒有 stage 的 suite 一樣）。持有者、生效與復位規則與遮擋相同（同一個 store，`selectLibraryPlayerBackdrop`，沒報時返回同一個常量）。

- 歌詞：visualizer 的 `showText` 原來只在播放頁為真；首頁顯示著（不被面板蓋住；設定彈窗蓋著時首頁仍顯示著，照畫，牆後的畫面不隨設定開關變）且報了 `lyrics` 時首頁也畫（`components/app/presentation/playerVisualizerBackdrop.ts` 的 `resolveVisualizerShowText`，`useVisualizerRendererModel` 讀）。播放頁不受影響。
- 模糊：首頁牆露著（`shouldRevealHomeSurface`，含設定彈窗蓋著、進 Lattice 的交接期間）且報了 `blur` 時，App 給 visualizer 那一層（`player-visual-surface`）加 `filter: blur(24px)`（過渡 300ms，`data-library-backdrop-blur`）；回播放頁立即撤掉。用一次合成層模糊而不是在每個透光處放 `backdrop-filter`，開銷與透光處的多少無關。

## 外觀動作（suite-chrome）

suite 自己的外觀操作（bravais 的縫等級、打開面板、定位正在播放、透光檔位）不是 core 的資料動作，掛不到任何 surface 上，又不該佔全局快捷鍵。它們走命令面板的 `suite-chrome` 作用範圍。

- **什麼時候用**：只屬於這套 UI 的呈現操作，別的 suite 沒有對應物。core 的資料動作（播放、篩選、排序、刪歌……）照舊走 grid / directory / artist surface；網格的三個區域性動作（資訊面板、曲目側欄、編輯模式）仍是 grid surface 的 `extraActions`，不改造。
- **manifest 宣告**（靜態，命令契約測試能列舉）：`chromeActions: [{ id, title, description, keywords, executeShortcut? }]`，型別 `LibrarySuiteChromeActionMeta`（`core/suite/suiteChrome.contract.ts`）。沒有 `labelKey`：`id` 是 suite 內唯一的小寫 kebab-case；`title` / `description` 只是缺譯時的英文回退，正式文案寫在 `src/i18n/locales/` 下每個語言檔案的 `commandPalette.commands.<命令 id>`（與其它命令同一約定，契約測試缺一份就紅）。`keywords` 寫英文與中文，不手寫拼音、ASCII 關鍵詞不照抄標題；拼音由建置期外掛從中文生成，它只掃 `suites/<id>/entry.ts` 與同目錄的 `chromeActions.ts`，所以宣告只能放在這兩種檔案裡。建索引時校驗 id 格式、重複與空文案（`core/suite/suiteChrome.ts`）。
- **執行時註冊**：suite 用 `useLibrarySuiteChromeRegistration({ suiteId, isInteractive, handlers })`（`core/suite/useLibrarySuiteChromeRegistration.ts`），`handlers` 是「動作 id → `{ isAvailable(): boolean; run(): void }`」，每次渲染可以給新物件（latest-ref，不重註冊）。`isInteractive` 為假或元件解除安裝（換 suite）時登出；舊例項晚一步解除安裝不會清掉接手的新例項。store 是 `core/suite/useLibrarySuiteChromeStore`，命令面板經 `useCommandPaletteContext` 的 `scope.chrome` 讀它。動作只描述做什麼，不碰 DOM。
- **命令 id 與可用性**：命令 id 為 `<suiteId>-<動作 id>`（`libraryChromeCommandId`），由 `createSuiteChromeCommand` 生成，group 為 `grid`。可用要同時滿足：當前檢視是首頁（`suite-chrome` 作用範圍要求 `view === 'home'`，集合層開啟時也是首頁檢視）、註冊著的正是這套 suite、它給了這條動作的實現且 `isAvailable()` 為真。執行時再問一次 `isAvailable()` 才調 `run()`。
- **怎麼進命令列表**：命令文件不 import registry（會把預設 suite 的整套元件拉進命令面板的模組圖），所以命令不是靜態宣告的：`library/app/installLibrarySuiteChromeCommands` 在 bootstrap 渲染前（只在主窗口）用 registry 的可用 suite 生成命令，經 `commandRegistry.setSuiteChromeCommands` 裝進列表（重複呼叫替換上一批）。契約測試與拼音覆蓋測試用同一個 `buildSuiteChromeCommands(listLibrarySuites())` 自己生成並檢查。Vitest 與 dev-probe 不經過 bootstrap：元件用例要從命令面板執行外觀動作時，探針裡先調一次 `installLibrarySuiteChromeCommands()`（冪等）。
- **執行鍵**：給不給 `executeShortcut` 的判斷與其它命令相同（危險、不可撤銷、要確認的不給）。裝入時對整張列表做無字首衝突檢查，衝突直接拋錯（啟動即暴露）。`suite-chrome` 只在首頁檢視成立，與 `lattice`（Lattice 檢視）、`player-surface`（播放頁）互斥，可以複用它們的鍵（例如 Lattice「聚焦當前歌曲」的 `c`）；不同 suite 的外觀動作同一時刻只有一套可用，彼此也可以同鍵。與全域性命令（`n` 下一首、`l` 迴圈……）和同時可能出現的 grid / directory / artist surface 命令必須無字首衝突。

## 頁面教程（Ponder）

頁面教程跟實際渲染的頁面走，按可見的 `data-ponder-page-scope` 解析。網格首頁、集合 / 歌手頁和目錄保留各自的教程標記；TUI 的 `home` / `collection` / `artist` 顯式宣告 `data-ponder-page-scope="none"`，表示當前頁面沒有教程；bravais 的這三個 surface 宣告 `bravais-wall`（牆的頁面教程，資訊條 `bravais-seam` 作為本頁元件掛在它下面）。某套 suite 回退到網格時，由網格頁面的標記提供教程。

顯式的 `none` 與沒有標記不同：`none` 返回空目標；缺失或未知標記仍按主檢視回退。隱藏或尺寸為零的標記不參與解析；設定、幫助等上層頁面可覆蓋底下的頁面，首次使用引導優先開啟總覽。

`services/ponder/pagePonderTarget.ts` 的 `readCurrentPagePonderTarget()` 統一讀取當前目標；它與 `resolvePagePonderTarget()`、`openCurrentPagePonder()` 都可能返回 `null`。空目標時，長按 Ctrl+G 不顯示提示、不預熱教程層、不啟動計時，觸屏和命令入口也不建立教程 session。新 suite 沒有對應教程時，應顯式宣告 `none`，避免繼承主檢視的教程。

## 能力清單：哪些建議實現

分級的意思：

- **基礎**：不做的話，這套 UI 在這個頁面基本沒法用。
- **推荐**：常用；做起來不難，core 已經把規則和動作都備好了。
- **可選**：低頻，或者需要額外的互動（輸入框、確認框、選擇器）。不做也沒關係，使用者可以切回網格完成。

### 集合詳情（`collection`）

建議**第一個**實現的頁面：它是瀏覽的核心。

| 動作 | 是什麼 | 分級 | 用到的 core |
| --- | --- | --- | --- |
| `play` | 播放某一首（队列 = 视图的 `trackClickQueue`：默认整个集合，设置「点歌只播放筛选结果」开着时是当前筛选范围） | 基础 | `useCollectionActions().playTrack` |
| `enqueue` | 某一首加入队列 | 基础 | `.enqueueTrack` |
| `play-scope` | 播放当前筛选范围 | 基础 | `.playScope` |
| `shuffle-scope` | 随机播放当前筛选范围（打乱后成为队列，第一首也是随机的） | 推荐 | `.shuffleScope`（端口 `playAll(tracks, { shuffle: true })`，打乱由宿主做）；能力与 `play-scope` 相同；命令面板的 `shuffle-play-filtered` 由 `buildCoreSurfaceParams` 的 `shufflePlayFiltered` 发布 |
| `enqueue-scope` | 当前筛选范围加入队列 | 基础 | `.enqueueScope` |
| `collect` / `collect-scope` | 某一首 / 当前筛选范围收进速记簿（不动队列的暂存区，出处记集合名） | 推荐 | `.collectTrack` / `.collectScope`（`useCollectionActions` 传 `collectionName`）；能力 `capabilities.collect`（宿主播放端口给了 `collectTracks`）；命令面板的 `collect-filtered` 由 `buildCoreSurfaceParams` 的 `collectFiltered` 发布 |
| `save-to-playlist` | 某一首收藏到歌单：打开应用的歌单选择器（按歌自己的来源列歌单，在线歌还有「我喜欢」一行）。与只管 Navidrome 的 `add-to-playlist` 不同 | 推荐 | `.saveTrackToPlaylist`，能不能由 `.canSaveTrackToPlaylist(track)` 说（宿主播放端口给了 `pickPlaylistFor` / `canPickPlaylistFor`） |
| `filter` | 按关键词筛选 | 基础 | `useLibrarySessionQuery` + 命令面板筛选框（`useGridCommandFilter`）；自己画输入框的 suite 在注册里给 `ownInput`（见第 4 步，bravais） |
| `reload` | 跳过缓存重新拉取在线集合 | 推荐 | `.reload`，能力 `capabilities.reload` |
| `resume-sync` | 后台补页中断后续传 | 推荐 | `.resumeSync`；快照的 `sync.status === 'interrupted'` |
| `remove-entry` | 删一首（每日推荐里是「不喜欢」） | 推荐 | `mutations.removeEntry`；能力 `capabilities.removeEntry` |
| `subscribe` | 收藏 / 取消收藏歌单或专辑 | 推荐 | `mutations.toggleSubscribe`；快照 `subscribed` / `subscribing` |
| `sort` | 本地文件夹排序 | 推荐（有本地曲库时） | `useLocalTrackSortStore` |
| `rename` | 改名（本地 / Navidrome 歌单） | 可选，需要输入框 | `mutations.rename` |
| `delete-collection` | 删除歌单 / 文件夹 | 可选，需要确认 | `mutations.deleteCollection` |
| `resync-folder` / `resync-all-folders` | 重新扫描文件夹 | 可选 | `mutations.resyncFolder` / `resyncAllFolders` |
| `export-playlist` | 导出本地歌单 | 可选 | `mutations.exportPlaylist` |
| `save-to-folia` | 把平台歌单 / 专辑（在线音源或 Navidrome）存成 Folia 歌单（打开宿主的对话框） | 可选 | `mutations.saveToFolia` |
| `refresh-from-origin` | 转存来的 Folia 歌单从原歌单更新（打开宿主的对话框） | 可选 | `mutations.refreshFromOrigin` |
| `edit-entity` / `organize-song-info` / `match-song` | 打开宿主的编辑 / 整理 / 匹配对话框 | 可选，几乎零成本（对话框由宿主提供） | `mutations.editEntity` / `organizeSongInfo` / `matchSong` |
| `set-cover` | 打开宿主的集合封面对话框（本地文件夹 / 专辑 / 歌单的自定义封面：poster.png、上传、选一首歌的封面，或恢复默认） | 可选，几乎零成本（对话框由宿主提供） | `mutations.setCover`；能力 `capabilities.setCover`。封面本身由 core 解析好（首页分组、集合描述的 `coverUrl`、本地歌手页的专辑），suite 不必自己查；画曲目本身时，自己没封面的歌用描述的 `automaticCoverUrl`（本地专辑是专辑借给这些歌的那张，设了自定义专辑封面就是它，与播放器、列表行一致；自带封面的歌照旧画自己的） |
| `daily-date` | 切换每日推荐的历史日期 | 可选 | `mutations.setDailyDate` |
| `add-to-playlist` / `create-playlist` | 加入 / 新建 Navidrome 歌单 | 可选，需要歌单选择器 | `mutations.addToPlaylist` / `createPlaylist` |
| `open-album` / `open-artist` | 打开曲目上的专辑 / 歌手（嵌套压栈） | 推荐 | `resolveTrackAlbumLink` / `resolveTrackArtistLinks`（`core/shared/trackLinks`，在线曲目注入 `canResolveSongCatalogRef`）→ `onOpenAlbum` / `onOpenArtist` |

此外建議：

- 顯示載入中、錯誤（`snapshot.error`，不要和「歌單本來就是空的」混在一起）、後臺補頁進度與中斷。
- 動作結果是判別式（`ok`，或 `busy` / `stale` / `limit-reached` / `failed` …），文案由 UI 自己翻譯。重複提交時控制器會返回 `busy`，UI 不需要自己防抖。
- 開啟巢狀的專輯 / 歌手之前，把焦點寫回瀏覽會話（`setFocusedEntry`）；離開（解除安裝、換 suite 的沖刷）時也寫，但只在使用者在這裡動過焦點時寫——沒動過就寫，會把會話裡別處記下的焦點蓋成第一行。返回時按會話裡的條目鍵恢復焦點。
- 麵包屑（可選）：用導航快照的 `trail` 顯示中間層，點選經 `onPopTo(depth)` 跳層（見「導航棧」）。

### 首頁與目錄（`home`）

推薦實現：讓這套 UI 從首頁就能開始瀏覽。不實現時首頁由網格渲染，使用者從網格點開集合後照樣進入您的集合頁。

頁面本身（不是動作）要做的：來源與分割槽頁籤、條目列表、開啟條目（`homeResources.actions.openOnlineCard` / `openLocalGroup` / `openNavidromeCard`）。core 的 hooks 是 `useLibraryHomeSources`、`useLibraryHomeOnline`、`useLibraryHomeLocal`、`useLibraryHomeNavidrome`、`useLibraryHomeDirectory`。

首頁的**特殊集合**（我喜歡的音樂、雲盤、私人 FM、每日推薦、本地的全部歌曲與「我喜歡」、Navidrome 的隨機 / 收藏）由 core 的純函式 `resolveLibraryHomeSpecial(card, source)`（`core/home/homeSpecialCards`，先后在 `LIBRARY_HOME_SPECIAL_ORDER`）判定：只看卡片的身份字段（id、type、`isVirtual`、來源物件上 provider 給的 `isLiked`），不看顯示名；`source`（`online` / `local` / `navidrome`）決定同樣的欄位怎麼解釋。全部歌曲的 id 是 `LOCAL_ALL_SONGS_ID`（`localHomeModel`）。想給它們特別標識或直達入口的 suite 用它，不要在元件裡按名字判斷；grid / TUI 目前不用。`useLibraryHomeNavidrome()` 另給 `cardsBySection`（五個 section 各自的卡片，不限當前 section）。

| 動作 | 是什麼 | 分級 | 用到的 core |
| --- | --- | --- | --- |
| `directory-filter` | 篩選目錄條目 | 基礎 | `useLibraryDirectoryQuery` |
| `directory-select` | 批次選擇（全選 / 清空 / 逐個） | 推荐 | `useLibraryDirectorySelection` |
| `directory-play-selection` / `directory-enqueue-selection` | 播放 / 入隊選中的 | 推荐 | `useLibraryDirectoryActions`、`runDirectoryBatchAction` |
| `directory-manage-hidden` / `directory-toggle-hidden` | 管理隱藏的歌單 | 推荐 | `useLibraryDirectoryVisibility`、`useHiddenCollections` |
| `directory-create-playlist` | 用選中的歌新建本地歌單 | 可選，需要輸入框 | 同上 |
| `directory-remove-selection` | 從曲庫刪除選中的 | 可選，需要確認 | 同上 |
| `directory-rescan-root` / `directory-remove-root` / `directory-clear-ignore` | 匯入根的重掃、移除，恢復被忽略的資料夾 | 可選 | 同上 |
| `home-import-folder` / `home-refresh-folders` / `home-import-playlist` | 匯入資料夾、重新整理、匯入歌單檔案 | 可選 | `useLibraryHomeActions` |
| `home-refresh-navidrome` | 刷新 Navidrome 概覽 | 可選 | `useLibraryHomeNavidrome().refresh` |
| `explore-collect` / `explore-save-to-playlist` | 探索頁歌曲卡片上的加入速記簿、收藏到歌單 | 可選 | 首頁 props 的 `playback`（`collectTracks`、`pickPlaylistFor` / `canPickPlaylistFor`） |

隱藏項的規則由 core 統一：只有「歌單類」條目能隱藏；隱藏按來源分作用域；隱藏的條目不出現在瀏覽、篩選和任何批次範圍裡，只在「管理隱藏」視圖裡能看到。UI 只負責顯示和切換。

線上賬戶的入口（選平臺、登出）也在首頁上，但它的動作宣告在 account surface 裡，見下面「賬戶」一節。

### 歌手頁（`artist`）

可選：不實現時自動由網格渲染。

| 動作 | 是什麼 | 分級 | 用到的 core |
| --- | --- | --- | --- |
| `play` / `enqueue` | 播放 / 入隊某首熱門歌曲 | 基礎 | `playback` 埠；歌手資源的 `topSongs` |
| `open-album` | 開啟歌手的某張專輯 | 基礎 | `artistAlbumLink(album, collection)` → `onOpenAlbum` |
| `filter` | 按名字篩選專輯 | 推荐 | `useLibrarySessionQuery` |
| `play-scope` / `enqueue-scope` | 播放全部熱門歌曲 / 整批加入佇列 | 推荐 | `playback.enqueueAll(tracks, { suppressToast: true })` 返回實際收下的條數 |
| `shuffle-scope` | 隨機播放熱門歌曲（打亂後成為佇列） | 推荐 | `useArtistView().actions.shuffleScope`（端口 `playAll(tracks, { shuffle: true })`）；能力與 `play-scope` 相同；命令面板的 `shuffle-top-songs` |
| `open-artist` | 開啟歌曲上的其他歌手 | 推荐 | `onOpenArtist` |
| `reload` / `resume-sync` | 載入失敗時重試、專輯分頁中斷時續頁 | 推荐 | `resource.reload()` / `resource.retryAlbums()` |
| `edit-entity` | 編輯本地歌手實體 | 可選 | `onEditEntity`（對話方塊由宿主提供） |
| `open-all-songs` | 開啟線上歌手的「全部歌曲」（熱門之外還有歌時；#918） | 可選 | `useArtistView` 的 `actions.openAllSongs()`：用 `artistSongsCollection` 拼出一層線上集合（type `artist_songs`）交給宿主的 `onOpenCollection`，由集合頁渲染 |

歌手資源的狀態：`idle` / `loading` 顯示載入中；`ready` 但沒有 `detail` 是空態；`error` 顯示載入失敗。

## 賬戶：登入、選擇與切換確認

線上賬戶的全部流程在 core 的賬戶 controller 里（`core/account/providerAccountController.service.ts`，契約 `core/account/account.contract.ts`，純規則 `core/account/accountRules.ts`）：登入會話（掃碼，或在系統瀏覽器裡確認）、選平臺規則、待確認切換、登出。

登入只有一個視窗：`src/components/login/LoginHost.tsx`，在 `src/App.tsx` 裡掛一次，換 suite、離開首頁都不解除安裝。任何介面要登入都調 `openLoginWindow(providerId | null, pressedElement)`（`src/components/login/loginWindowStore.ts`；`null` 是不替使用者選平臺；給了按下去的元素，視窗就從它那一邊出來），關窗只有 `closeLoginWindow`。換平臺、登入、選登入方式、失敗說明與診斷、重啟本地服務、登出都在這個窗口裡，經同一個 controller。suite 只畫開啟視窗的入口和切換確認：

| 入口 | 位置 |
| --- | --- |
| grid 首頁沒人登入時的登入面板 | `components/login/HomeLoginPanel.tsx` |
| grid 首頁右下角的切換器 | `components/login/SwitcherPill.tsx` |
| bravais 首頁線上頁籤窄縫的賬戶入口 | `suites/bravais/BravaisSeamAccountSwitcher.tsx`（`useBravaisHomeAccount.ts`） |
| TUI 線上頁籤的平臺列表 | `suites/tui/LibraryTuiAccountList.tsx`：調 `selectProvider`，要登入時開啟視窗 |
| 播放器面板的賬戶頁 | `components/panelTab/AccountTab.tsx` |

登出先問一句再退。問話框和退出後的提示屬於 App（`components/app/dialogs/useProviderSignOut.ts`，經 `useLibraryAccountController` 的 `confirmLogout` / `logout` 埠接進 controller），所以在播放器面板裡也能彈出。

### controller 的快照與動作

App 建立一個 controller（`app/useLibraryAccountController.ts`，App 解除安裝時 `dispose`），交給登入視窗，經首頁 props 的 `account` 交給 home surface，經 account surface 的 `account` 交給確認介面，也交給播放器面板的 AccountTab。suite 只訂閱、調動作，不建立也不銷燬。

快照（`getSnapshot` / `subscribe`，沒有變化時保持身份）：

| 字段 | 內容 |
| --- | --- |
| `providers` / `activeProviderId` | provider 列表 × 賬戶 store；當前平臺已回落（存的平臺不在列表裡時是預設平臺，`resolveActiveProviderId`） |
| `login` | 當前登入會話，同一時間最多一個：`phase`（`resolving-methods` / `choosing-method` / `ready` / `form` / `loading`，以及 provider 輪詢回的狀態）、`methods` 與 `selectedMethodId`、`inBrowser`（在瀏覽器裡確認，沒有二維碼）與 `codeImage`、`canReopenLoginPage`、`failure`（分好類的失敗，見下）、`selfCheck`、`localService`（登入要靠的本地服務：可不可用、沒起來、正在重啟）、`texts`（平臺自己的登入標題與說明） |
| `pendingSwitch` | 待確認切換 `{ id, from, to, reason }`，`reason` 是 `switch` 或 `activate-after-login`。切換不再先問（佇列可以混著幾個平臺的歌，切換不拿走它們），眼下恆為 `null` |
| `logout` | 登出進度，同一時間最多一個在途（含問使用者的那一會兒） |
| `lastLoginCompletion` | 最近一次登入確認的結局（`completed` / `refresh-failed` / `activation-declined`），登入視窗據它放登入成功的動畫 |

動作全部返回判別式結果，文案由 UI 翻譯（繫結 `core/account/useLibraryAccount.ts`：`useLibraryAccountLogin` 給登入會話，`useLibraryAccountPendingSwitch` 給翻譯好的切換確認，`useLibraryAccountProviders` 給平臺列表）：

| 動作 | 語義 | 結果 |
| --- | --- | --- |
| `selectProvider(id)` | 選平臺：未配置或不在列表 → 不可用；能直接切（已登入 / 無需登入）→ `requestSwitch`；否則 `startLogin` | `unavailable` / `switch` / `login`，後兩支帶各自的結果 |
| `requestSwitch(id)` | 同平台直接 `switched`（`changed: false`）；否則不問，直接切 | `switched` / `declined`（`disposed`）/ `unavailable` |
| `confirmSwitch(requestId)` / `cancelSwitch(requestId)` | 沒有待確認的切換 | 一律 `stale` |
| `startLogin(id)` | 先停掉舊會話；解析登入方式（帶競態代次），多方式停在 `choosing-method`，標了 `preferred` 的掃碼登入當場用那一種開始 | `started`（`step` 為 `choosing-method` / `ready` / `form` / `started`）/ `superseded` / `unavailable` |
| `selectLoginMethod(methodId)` / `retryLogin()` | 在當前會話裡重新開始，舊會話的 key 單獨取消；重試保留已選的方式。選中自帶表單的方式（`LoginMethod.form`）時只停下舊會話、停在 `form`，由表單提交（`submitFormLogin` 帶上方式的 id） | `requested` / `no-session` / `rejected`（`unknown-method` / `method-required` / `cooling-down` / `not-retryable`） |
| `openLoginPage()` | 瀏覽器登入時再開啟一次登入頁 | `opened` / `failed` / `no-session` / `rejected`（`not-reopenable`） |
| `closeLogin()` | 停輪詢、取消會話、清快照（同步） | `closed` / `no-session` |
| `restartLocalService()` | 只在本地服務可重啟時（`canRestartLocalService`）；恢復執行且登入沒有自己走下去時重新開始 | `resumed` / `still-down` / `no-session` / `rejected`（`not-restartable`） |
| `buildLoginDiagnosticReport()` | 診斷報告文本 | `ok` / `no-session` |
| `logout(id)` | 只對已登入的平臺（`resolveLogoutEligibility`）；先經宿主埠問使用者（播放器裡有這個平臺的歌時說一句它們會被移出），答應後宿主埠 `dropSongsOf(id)` 把這個平臺的歌移出播放器（正在放的是它的就停下，別的歌留著），再走 per-provider logout | `logged-out` / `cancelled` / `rejected`（`unknown-provider` / `not-authenticated`）/ `busy` / `failed` |

切換的順序：宿主埠 `leaveProvider(previous, next)`（退出私人 FM，已經排進佇列的歌留著當普通佇列；收起集合導航；佇列、正在放的歌、搜尋都不動；拋錯只記日誌，照樣切換）→ 作廢上一個平臺的在途請求（預設裝配是 `omni.invalidateActiveRequests()`）→ 寫當前平臺 → `reason` 為 `switch` 時重新整理新賬戶。`requestSwitch` 的 Promise 在刷新之后才 resolve。

登入確認後的鏈路：會話的確認回撥只重新整理賬戶。重新整理返回 `false` 或拋錯 → 會話回到 `error`，介面重新顯示失敗；成功且登入的不是當前平臺 → 回撥結束後以 `reason: 'activate-after-login'` 直接切過去（不再重新整理）。重新整理期間登入被關掉或換了，不再切換。

單一在途登入：新的 `startLogin` 先停掉舊會話再解析方式，舊會話不會在後臺替舊平臺確認登入；解析方式期間又來一次 `startLogin`，前一次返回 `superseded`。

開始請求序列：上一輪的開始請求還沒回來時，新一輪先等它結算再發，等待期間又被取代就不發。後端同一時間只允許一個碼在建會話，併發的第二個會被拒（409）。

失敗分類：登入沒成功時，會話把知道的事實交給 `services/onlineMusic/login/loginFailureCase.ts`，分成一種有名字的情況（`LoginCaseId`，例如 `code-expired`、`retry-later`、`device-limit`、`local-service-stopped`、`browser-not-opened`、`unknown`），登入視窗按情況給標題和操作（重新整理二維碼、重新登入、等一會再試、重啟本地服務、重新開啟瀏覽器）。平臺自己的狀態碼是什麼意思，由那個平臺的 adapter 說，這個檔案不認識任何平臺。平臺要求等多久（`retryAfterMs`）時，重來要等到那時：`canRetryLogin` 為 false，`retryLogin` 返回 `rejected`（`cooling-down`）。播放與集合讀取的失敗用另一套同樣的分法（`services/onlineMusic/failure/onlineFailureCase.ts`，`OnlineFailureCaseId`）。

日誌：會話與 controller 裡的錯誤（開始、輪詢、取消、方式解析、確認後與切換後的重新整理、本地服務重啟、登出）經 `accountRules` 的 `describeLoginError` 描述，不分 provider。輪詢遇到網路層瞬時失敗（`transient`）時，會話連續容忍 `PROVIDER_LOGIN_TRANSIENT_POLL_LIMIT` 次再算失敗，每次記一條 `poll:retry`。

自檢：會話進入失敗後，provider 有自檢能力（`canRunLoginSelfCheck`）就自動跑一次 `runLoginSelfCheck`，快照的 `selfCheck` 先是 running，結果回來後帶上結構化結果與結論（`core/account/loginSelfCheckRules` 的 `resolveLoginSelfCheckVerdict`）；新一輪開始時晚到的結果作廢。

壽命：controller 與登入視窗都屬於 App，換 suite 不重建，登入會話在 controller 裡，所以登入進行中切換 suite，視窗照常開著。account surface 的宿主 `app/LibraryAccountHost.tsx` 掛在首頁外殼 `components/app/Home.tsx` 裡，首頁整個解除安裝時關閉登入會話。啟動恢復會話不改當前平臺：恢復的那首歌按它自己的平臺播放。

### account surface

登入不在 account surface 裡：七個賬戶動作裡的登入、選方式、診斷、重啟本地服務都由登入視窗答覆，與當前 suite 無關。account surface 要答覆的只剩切換確認（眼下切換不再確認，它不會出現；surface 與動作留給以後需要先問一句的切換）。確認會阻塞流程，必須有人答覆，所以 account surface **整體回退**：當前 suite 沒有 `account` surface 就由 grid 的 `GridAccountSurface` 答覆（bravais 就是）；聲明瞭 `account` surface 就必須列全三個基礎動作，缺一個時建 suite 索引直接拋錯（`core/suite/librarySuites.ts` 的 `LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS`）。

| 動作 | 是什麼 | 分級 | 誰畫 |
| --- | --- | --- | --- |
| `account-login` | 登入會話的狀態、重試、關閉 | 基礎 | 登入視窗 |
| `account-login-method` | 多方式 provider 先選方式再開始 | 基礎（有多方式的 provider 才用到） | 登入視窗 |
| `account-switch-confirm` | 確認 / 取消待確認切換 | 基礎 | account surface（`useLibraryAccountPendingSwitch`；`confirmSwitch` / `cancelSwitch`） |
| `account-select` | 首頁上的平臺入口，選平臺 | 推荐 | 首頁入口與登入視窗（`useLibraryAccountProviders`；`selectProvider`） |
| `account-logout` | 登出 | 推荐 | 登入視窗、TUI 平台列表、AccountTab（`canLogoutProvider`；`logout`） |
| `account-login-diagnostics` | 失敗後的說明、自檢結論、診斷報告 | 可選 | 登入視窗（`buildLoginDiagnosticReport`） |
| `account-backend-restart` | 本地服務沒起來時重啟 | 可選 | 登入視窗（`restartLocalService`） |

`account-select` / `account-logout` 畫在首頁上，但和其餘賬戶動作一起宣告在 entry 的 `surfaces.account` 里。

account surface 只在 `pendingSwitch` 非空時渲染內容。它不是一頁，疊在首頁之上：

- grid：`GridAccountSurface` 是通用確認框，portal 到 `body`（fixed，z-200，蓋住首頁與切換器）。
- TUI：自己渲染一個 fixed 全屏層（z-200）裡的確認方框。

寫首頁上的賬戶入口與 account surface 時：

- 不要調 Omni 的登入 / 登出介面，也不要讀 `useOnlineProviderAccountStore`，資料和動作都來自 controller；要登入就調 `openLoginWindow`，不要自己畫登入介面。
- 確認框按下確認後立即收起：`confirmSwitch` 同步清掉 `pendingSwitch`，不要 `await confirmSwitch` 再關框（它要等清理與重新整理走完）。
- 登出入口的可用性用 `core/account/accountRules` 的 `canLogoutProvider`，且 `logout.status` 不是 `pending`；與 controller 的判定、登入視窗、AccountTab 一致。
- 鍵盤只在 `isInteractive` 為真且確認框顯示著時接。`isInteractive` 是首頁外殼層的值，集合層開啟時可能仍為真；確認框在最上層時，掛 `data-folia-keyboard-window` 讓底下的頁面按鍵與全域性熱鍵讓路。獨佔不帶修飾鍵的按鍵可以複用 `src/hooks/useExclusiveKeyLayer`。

## 寫一套新 suite 的步驟

1. 新建 `src/library/suites/<id>/entry.ts`，預設匯出一個 `LibrarySuiteManifest`：`id`、顯示名（`labelKey`）、`surfaces`（每個頁面的元件 + 宣告的動作），可選的 `transitions`（轉場鉤子與背景板訂閱）、`layout`（「完成」時忘掉佈局記錄）、`stage`（橫跨首頁與集合層的常駐舞臺，見「常駐舞臺」一節）、`stageWallHandoff`（stage 參與與 Lattice 的翻牌交接）與 `chromeActions`（只出現在命令面板裡的外觀動作，見「外觀動作」一節）。元件與 stage 必須用 `React.lazy` 引入（只有預設 suite 例外）。registry 會自動發現它，不需要在別處登記。
2. 先實現 `collection`。用 core 的 hooks 拿資料和動作：`useCollectionResourceState`（訂閱資源）、`useCollectionView`（篩選與範圍）、`useCollectionActions`（播放、入隊、重拉）、`useCollectionMutationSnapshot`（變更能力與狀態）、`useLibrarySessionQuery`（篩選詞）。
3. 向命令面板註冊：集合頁用 `useGridSurfaceRegistration` + `buildCoreSurfaceParams`（它會按您的宣告過濾）；目錄用 `useLibraryDirectorySurfaceRegistration`；歌手頁用 `useLibraryArtistSurfaceRegistration`；suite 自己的外觀動作用 `useLibrarySuiteChromeRegistration`。只在 `isInteractive` 為真時註冊。
4. 鍵盤：可列印字元留給命令面板分發（它先留下自己的 `:` 執行模式與可選的 `s`），空格是全局的播放 / 暫停。您的頁面只用方向鍵、Enter（可帶修飾鍵）、Delete、Insert、Esc、功能鍵這類不可列印的鍵。篩選框預設是命令面板的內聯框（`useGridCommandFilter`）；要用自己畫的輸入框（bravais 的縫），直接 `registerCommandFilter` 並給 `ownInput: { takeKey, open }`（`CommandFilterAnchor`，`src/stores/useAppViewStore.ts`）：命令面板把牆上的打字交給 `takeKey`、把「開啟篩選框」的請求交給 `open`，`filter-view` 命令（列表裡選、Ctrl/Cmd+F）照常開啟它自己的框（沒有錨點時是浮層），讀寫同一個 query。
5. 在 `entry.ts` 裡如實宣告您做了哪些動作。沒把握的先別宣告：它會自動在命令面板裡消失，使用者切回網格就能做。
6. 賬戶：登入一律調 `openLoginWindow` 開啟共用的登入視窗。不做 `account` surface 時切換確認由網格答覆；要做就列全三個基礎動作，按上面「賬戶」一節的規則寫。
7. 測試：`test/component/libraryBehavior.spec.ts`、`homeBehavior.spec.ts`、`artistBehavior.spec.ts`、`accountBehavior.spec.ts` 裡的語義用例按 suite 引數化。把您的 suite 加進去，同一批場景會對它再跑一遍；e2e 的 `test/ui/libraryNavigation.spec.ts` 與 `libraryRendererSwitch.spec.ts` 覆蓋真實應用裡的導航與切換。

## 規則（寫 suite 時不要做的事）

- 不要在 suite 裡呼叫 Omni、本地曲庫服務、Navidrome 服務或 core 的 service（`*.service.ts`）。資料和動作都由宿主經 props 交給您。
- 不要 import 別的 suite（包括網格的卡片、六邊形視口、轉場）。需要共享的東西應放進 core，或者（與資料庫無關的畫面引擎）放進 `src/components/` 下的共享目錄，例如 `src/components/wall/`。
- 不要自己實現刪歌、訂閱、批次範圍這類規則，用 core 的。否則兩套 UI 會對同一個動作給出不同的結果。
- 不要把篩選詞、選中項、焦點存在元件 state 裡。它們在會話 store 裡，切換 suite 時才不會丟。
- 佈局相關的東西（滾動位置、座標、展開狀態）屬於 suite 自己，不要放進 core；但要在 `layout.forget` 裡能按會話鍵丟掉它。
- 不要在 suite 的返回按鈕裡自己清會話或佈局記錄：調 `onDone`，由宿主統一做（Escape 調 `onBack`）。

## 現有 suite 的對照

| 頁面 | grid（預設、回退） | bravais（正式新 UI） | tui（開發驗證） |
| --- | --- | --- | --- |
| home | 探索頁卡片上那兩個（`explore-collect` / `explore-save-to-playlist`）之外的 15 個動作；沒人登入時的登入面板與右下角的切換器（都開啟登入視窗） | 全部 17 個動作；六個頁籤各是一面牆（F6 整牆出場 / 入場），探索頁籤的條目照網格的探索拼貼的排法鋪在牆上（`BravaisHomeExplore.tsx`，牆形 `bravaisWallShape.ts`），歌曲卡片懸浮加入速記簿 / 收藏到歌單，本地四行與 Navidrome 分割槽是縫裡的二級切換；每個頁籤都有當前頁過濾（牆上打字進窄縫裡的輸入位，目錄會話的 query）；目錄樹面板（= 批次模式）、管理隱藏檢視、匯入 / 重新整理與 app 入口在首頁窄縫裡 | 探索頁卡片那兩個之外的全部；線上頁籤是可操作的平臺列表（未登入時即頁籤內容，已登入時 F2 開啟） |
| collection | 全部 23 個，另有資訊面板、曲目側欄、編輯模式三個區域性動作 | 全部 23 個；三個區域性動作改為外觀動作（縫等級、`list`）與改名錶單態 | 除 `add-to-playlist` / `create-playlist` 外全部（行上的歌手 / 專輯可開啟，Alt+Enter / Alt+Shift+Enter） |
| artist | 全部 10 個 | 全部 10 個；熱門歌曲與專輯混排在一面牆上，資訊在縫裡 | 全部 |
| account | 全部 7 個動作：通用確認框（portal 到 body）；登入在共用的登入窗口裡 | 不宣告：確認回退到 grid 的確認框；首頁線上頁籤窄縫的賬戶入口開啟登入視窗 | 全部 7 個動作：fixed 全屏層裡的確認方框；線上頁籤的平臺列表要登入時開啟登入視窗 |
| stage | — | `BravaisStage`（牆、相機、縫、翻牌、聚焦卡、鍵盤、面板） | — |
| transitions | `beforePush` / `beforeBack` / `Overlay`（移形換影）/ `backdrop` | 只有 `beforePush` / `reset` | 無 |
| 外觀動作 | — | 10 條（見下） | — |
| 佈局記錄 | `folia_gridview_state:v2:` / `folia_artist_grid_state:v2:` | sessionStorage `folia_bravais_layout:v1:<會話鍵>` | 無（焦點寫回會話） |

### bravais：一面牆與一道縫

設計與理由在 bravais 的設計稿裡（下稱設計稿，不隨儲存庫分發）；這裡只寫它與 core / 宿主的介面。程式碼在 `src/library/suites/bravais/`，與內容無關的牆面幾何在共享的 wall 引擎 `src/components/wall/`（Lattice 也用它；wall 不依賴 `components/app/**` 與 `src/library/**`）。

**stage 與 surface 的分工**

- `BravaisStage`（manifest 的 `stage`）擁有畫面：牆（虛擬化的磁貼，最多約 400 張）、相機、縫（資訊條 / 書脊 / 摺疊三級開口，只開在 12×8 塊的邊界上；設定「資訊條方向」為橫向、自動且螢幕豎著、或自動（反向）且螢幕橫著時開在塊行之間）、翻牌、聚焦卡、鍵盤焦點、列表 / 目錄樹面板、表單態，以及外觀動作的註冊。
- `BravaisHome` / `BravaisCollection` / `BravaisArtist` 訂閱 core 的 binding，把資料投影成**層描述**（`BravaisLayer`：已投影的展示資料 + 身份穩定的回撥，不放資源物件），經 `useBravaisLayerRegistration` 推進 suite 內的 `bravaisStageStore`（首頁一個位、頂層一個位）；照常註冊命令面板；自己只渲染不接指標的錨點（`data-ponder-page-scope="bravais-wall"`）。
- bravais 不宣告 account surface：切換確認回退到 grid 的確認框，登入在共用的登入窗口裡。首頁線上頁籤窄縫的賬戶入口（`BravaisSeamAccountSwitcher`）是一個按鈕，點了開啟登入視窗（已登入時開在當前平臺上）。
- stage 按導航快照的 `depth` 與上次顯示時記下的深度決定換層種類：變深 = push（被點的磁貼成為起點，排序從它向外展開）、變淺 = back（按佈局記憶恢復相機、縫的錨點、起點與焦點）、同深度換層 = replace（首頁換頁籤，整牆出場 / 入場）、`origin` 為 search / player 時 0 ↔ ≥1 是整牆 enter / exit。棧裡有重複的集合時，「同鍵不同深度且正是棧頂」也算換層。stage 根節點的 `data-bravais-shift` / `-seq` 記下每次換層。

**導航**

- transitions 只宣告 `beforePush`（牆上點磁貼、聚焦卡的連結已記下起點；命令面板對焦點那一項的開啟用鍵盤焦點所在的 slot）與 `reset`（丟掉沒用掉的起點與移除的翻牌起點）；鉤子經 entry 的 `installBravaisTransitionHook` 由 stage 的 chunk 裝上。
- 集合頁的描述（歌單簡介、專輯介紹）在完整資訊條的標題下方，取自 core 的 `resolveCollectionDescription`（與網格資訊面板同一條合併規則：詳情蓋在集合描述上）；與歌手頁的「關於藝術家」共用 `BravaisSeamAbout`（書勒口式的簡介：不加小節標題；正文 4 行截斷、點開封頂後塊內滾動、純文本保留換行；歌手頁另有頭像 + 名字的署名與「N 首歌 · M 張專輯」附註），書脊上沒有。見設計稿 §10.2「描述」。
- 麵包屑在縫裡（`BravaisSeamCrumbs`，規則 `bravaisCrumbs`）：根是書庫 / 搜索 / 播放頁（按 `origin`），中間層名字來自 `trail`，多於一層時折成可展開的「…」；點選調層描述上的 `onPopTo`（集合與歌手 surface 把宿主的 `onPopTo` 包成穩定回撥交給 stage）。面板開著時當前層名 = 關面板。
- 面板 history：列表面板與目錄樹面板是導航狀態，`bravaisPanelHistory` 按「suite 自己的 history 記錄」的規則 `pushState`（標記 `bravaisPanel`）；應用內返回先關面板，摺疊往返與跳層越過它。
- 「降低動態效果」：stage 自己解析（`bravaisMotion`：「佇列拼貼」或「歌單展開轉場」任一降級）——翻牌換成 0.18 秒淡出淡入、整牆波次換成淡入淡出；相機、縫與懸停的補間只看 `lattice` 動效面。
- 與 Lattice 的翻牌交接（`stageWallHandoff: true`，`useBravaisWallHandoff`）：進 Lattice 時縫合上、窗關上，從聚焦卡 / 鍵盤焦點 / 視口中心向外一波半圈翻牌，每塊翻過去就成了 Lattice 的海報；回來時反過來，翻完縫張開、窗開啟，fb3 的展開在這之後。右下角工具按鈕是 App 的 `WallToolsDock` 裡兩面牆共用的一顆。細節見設計稿 §7「進 / 出 Lattice」。
- 唯一的離牆路徑：首頁縫裡的全域性搜尋提交走 `onSearchCommitted`，去 `SearchWorkspace`（core 的 search surface 落地後再進牆）。從搜尋頁 / 播放頁開啟集合時整牆入場，回到來源時整牆出場。
- 特殊集合（core 的 `resolveLibraryHomeSpecial`）：牆上那張卡的型別標籤是強調色底 + 小圖示（`is-special`、`data-bravais-special`）；首頁窄縫中段二級切換下面隔一道分隔線是它們的直達入口（只顯示圖示，`data-bravais-shortcut`），只在那張集合此刻真有、沒被隱藏時出現，線上看當前頁籤的卡，本地 / Navidrome 不限當前行。點入口與點那張卡同一條開啟路徑（stage 的 `openShortcut`：牆上屏內找得到就以它為起點磁貼、走 `onOpenItem`；找不到就經同一個 `homeResources.actions.open*` 開啟，以縫為中心）。放不下時入口先於二級切換讓位，挪進「⋯」選單。見設計稿 §10.5「特殊集合」、§7.5。
- 磁貼按種類換樣子（設計稿 §7.7）：集合（專輯 / 歌單 / 資料夾 / 每日推薦）右下邊緣露出兩層錯開的疊頁邊（內容層自己的 box-shadow，落在磁貼間距裡；設定可關，stage 根節點 `has-stack-edges`），曲目數並進型別標籤（「歌單 · 124」，`formatCollectionBadge`，投影時從 `trackCount` 來，未知只寫種類；可訪問名裡是條目的 `trackCountLabel`），歌手是雙色調人像（亮端取自頭像，`bravaisArtistTone` 複用 `utils/colorExtractor`，取不到回退強調色），歌曲與私人 FM 不變。判定只看條目的 `kind` / `direct`（`bravaisTileForm`）。歌手頁專輯的曲目數來自 core `LibraryArtistAlbum.trackCount`（可選，grid / TUI 不用）。

**當前頁過濾**（設計稿 §7.6，2026-10-08 起取代「palette 內聯框 + 首頁不註冊過濾」）

- 每一面牆都有：首頁各頁籤（歌單 / 電臺 / 專輯 / 本地四行 / Navidrome 各 section）、集合頁、歌手頁、目錄面板。過濾詞在 core 的會話裡、與 grid / TUI 同一個 port：集合 / 歌手頁是瀏覽會話（`useLibrarySessionQuery`），首頁各頁籤是目錄會話（`useLibraryDirectoryQuery(directoryKey)`，`directoryKey` 來自 `useLibraryHomeDirectory`；壽命沿用目錄的開關規則：換頁籤 / section 換目錄，離開首頁關掉；關目錄樹面板只丟選擇、過濾詞留著）。
- 註冊：`useBravaisSeamFilter` 向命令面板註冊同一個 query（`registerCommandFilter`，`getAnchor` 為 null）並給 `ownInput`。牆上的可列印字元由命令面板分發：先留下 `:`（與打開了互動設定時的 `s`），其餘交給 `ownInput.takeKey`——縫裡的輸入位掛著就把焦點挪進去、這一下按鍵落進輸入框；沒掛（書脊、摺疊、翻牌途中、首頁窄縫裡還沒出現）就讓縫臨時展開、字元先追加進 query。Space 不算；首頁非批次模式時 `/` 是保留鍵（搜尋線上平臺）。所以 bravais 上 `s` 只是過濾字元，Ctrl/Cmd+K 照常開啟命令面板。
- 輸入位是縫自己的（`BravaisSeamFilterField`：漏斗 + 下劃線 +「過濾當前頁」+ 匹配數 / 清除）：完整資訊條、列表 / 目錄面板裡一直在；首頁窄縫裡只在正在輸入或有過濾詞時出現；書脊上過濾中只有一個過濾圖示。Esc 先清空再結束輸入，↓ / Enter 把鍵盤焦點交給牆上 rank 0（過濾詞保留），組詞期間不處理也不過濾（輸入位報告組詞，牆用的過濾詞停在組詞開始前）。「正在輸入」（`bravaisUiStore.filterEditing`）決定書脊 / 摺疊的臨時展開（`bravaisSeamTarget` 的 `filterOpen`），結束輸入後縮回原等級。過濾時牆退化為有限拼貼。
- 命令面板路徑保留：`filter-view`（列表裡選、Ctrl/Cmd+F）在 bravais 上是命令面板自己的浮層，讀寫同一個 query；`--play` / `--add` 只在那裡（縫裡的輸入位不解析 `--` 引數）。
- 與搜尋明確區分：搜尋線上平臺只經首頁工具格的 ⌕ 與 `/` 進入，整條縫換成搜尋態（放大鏡、帶框的輸入框、「搜尋線上平臺」、一行說明、「搜尋」按鈕），提交才發 provider 請求、切到搜尋結果；過濾不發請求，只收窄當前牆。搜尋結果還在 `SearchWorkspace`（不在牆上），牆內的搜尋層落地後同樣註冊當前頁過濾。

**外觀動作**（命令 id `bravais-<id>`）

| id | 做什麼 | 執行鍵 | 可用 |
| --- | --- | --- | --- |
| `seam-full` / `seam-spine` / `seam-hide` | 縫的開口：完整資訊條 / 書脊 / 摺疊到螢幕側邊 | — | 當前等級不是它 |
| `seam-here` | 縫隨牆滑出屏後在當前視野裡重新裂開 | — | 縫收在螢幕邊緣（沒有摺疊） |
| `list` | 開啟列表面板（grid 曲目側欄的對應） | —（`l` 被全域性迴圈播放佔用） | 非首頁層、面板沒開 |
| `directory` | 開啟目錄樹面板（批次模式） | — | 首頁本地有批次的那幾行、面板沒開 |
| `locate-playing` | 集合層與網格的集合頁一樣問定位器（`locatePlayingSongOnPage`）：歌在牆上就把離縫最近的那一份移到螢幕中間、展開它的聚焦卡（`useBravaisLocate.ts`，stage 的 `showSlot`），不在就由定位器在狀態行說；其它層直接展開牆上那一份。按鈕在牆的工具按鈕正上方，與網格、Lattice 的定位按鈕同一顆 | `c` | 集合層：有歌在放；其它層：牆上有正在播放的條目 |
| `wall-look` | 迴圈透光三檔 | `p` | 有當前層即可 |
| `more-windows` / `fewer-windows` | 部分透明時每塊多開 / 少開一個窗 | — | 部分透明且沒到 1 / 6 的邊界 |

**透光與遮擋播放頁**

- 三檔：實色（預設；2026-10-08 起，此前預設部分透明，已存的選擇不遷移）/ 部分透明（每塊 12 個 slot 里固定 k 個是透明的「窗」，k = 1–6，預設 3）/ 全透明（牆上的磁貼只畫標題，聚焦卡照常畫封面）。窗是 wall 引擎的保留位（`blockReservedSlots`），rank→slot 跳過它們，不可聚焦、不可點。
- 偏好是 app 層的 `src/stores/useLibraryWallLookStore.ts`（`look`、`windowsPerBlock`，localStorage `library_wall_look` / `library_wall_windows_per_block`）——設定 UI 不能 import suite，所以不放在 suite 裡。設定在介面設定「Bravais 牆面」分組（`BravaisSettingsSection`，緊跟「資料庫介面」，只在生效 suite 是 bravais 時顯示；bravais 獨有的設定都放這裡）裡的 `LibraryWallLookSettings`，命令面板有 `library-wall-look-picker` 與 `library-wall-windows-picker`（窗數只在部分透明時可用），外觀動作 `wall-look` / `more-windows` / `fewer-windows` 寫同一個 store。**不進外觀配置的匯入匯出**（使用者決定，是 `skills/settings-feature-integration` 視覺設定規則的明確例外，store 的 `@note` 寫明）。同一 store 的集合疊頁邊開關 `collectionStackEdges`（`library_wall_stack_edges`）沒有這個例外，進匯入匯出（`libraryWallStackEdges` / 短碼 `lwse`）；命令 `library-wall-stack-edges-toggle`，分組錨點命令 `settings-bravais`。資訊條的材質與牆後的畫面（2026-10-09）同樣沒有例外、同樣進匯入匯出：`seamClear`（資訊條始終透明，`library_wall_seam_clear`，`libraryWallSeamClear` / `lwsc`）、`seamStyle`（實色模式的 8 個預設，`library_wall_seam_style`，`libraryWallSeamStyle` / `lwss`，材質定義在 `utils/libraryWallSeamStyle.ts`）、`backdropLyrics` / `backdropBlur`（`library_wall_backdrop_lyrics` / `_blur`，`lwbl` / `lwbb`）；命令 `library-wall-seam-clear-toggle`、`library-wall-seam-style-picker`（透明開著時不可用）、`library-wall-backdrop-lyrics-toggle`、`library-wall-backdrop-blur-toggle`。資訊條方向 `seamDirection`（自動 / 自動（反向）/ 豎向 / 橫向，預設自動；`library_wall_seam_direction`，`libraryWallSeamDirection` / `lwsd`，命令 `library-wall-seam-direction-picker`，規則在 `utils/libraryWallSeamDirection.ts`）同樣進匯入匯出。自動只看視口形狀：高至少是寬的 1.1 倍時算豎屏、用橫向；自動（反向）同一個判斷、結果反過來（豎屏用豎向，橫屏用橫向）；轉屏時縫合上再換方向張開。橫向時首頁窄縫 / 書脊、集合與歌手頁的資訊條 / 書脊和首頁搜尋框從塊行之間的橫向縫隙裂開（錨點是塊行邊界的世界 y，牆上下分開，`bravaisAnchor`、`BravaisSeamRow` / `BravaisSeamHomeRow`、`bravaisSeamRow.css`）；列表 / 目錄面板、表單與歌手 / 專輯海報仍是豎的，換方向時縫先合上再在另一個方向張開（`useBravaisSeam`）。摺疊標籤仍在左右側邊。
- 疊色與熄燈（`useLatticeSettingsStore`，與 Lattice 共用）也作用到縫與集合的疊頁邊（設計稿 §7.5「縫（資訊條）也受疊色與熄燈影響」、§7.7），樣式在 `bravaisAppearance.css` / `bravaisTileKinds.css`，共享的 `wall.css` 不動。
- 兩個透明檔下，牆面由按塊的實色底板鋪（每個已掛載的 12×8 塊一張內聯 SVG，只在窗位挖洞，隨相機平移；聚焦卡讓位時只逐幀重畫那一塊），詳見設計稿 §11。
- 實色檔、且資訊條不是「始終透明」時 stage `reportPlayerOcclusion(true)`，首頁停穩後 visualizer 解除安裝（與 Lattice 一致）；其餘情況（透光檔，或透明的縫）報 `false`，visualizer 照常在牆下渲染。牆後畫面的歌詞 / 模糊經 `reportPlayerBackdrop` 報給宿主（只在透著時為真）。

**佈局記憶**：每層的相機檢視中心、縫的錨點、無限牆的起點 slot、鍵盤焦點 slot 存在 sessionStorage `folia_bravais_layout:v1:<會話鍵>`（首頁的會話鍵是 `'home'`），`layout.forget` 整條刪除；縫的開口等級是全域性的（`useBravaisSeamStore`，跨層沿用、跨 stage 解除安裝存活），不按層記。

**測試**

- 引數化：`libraryBehavior` / `homeBehavior` / `artistBehavior` / `accountBehavior` 的 suite 列表含 bravais（含 `[switch]`）；另有 `[bravais-only]` 用例。牆是虛擬化的，用例經列表面板或鍵盤焦點定位條目，翻牌期間 stage 根節點掛 `data-bravais-settling`，要等它消失再點。
- bravais 自己的元件用例：`test/component/bravaisWall.spec.ts`、`bravaisLook.spec.ts`、`bravaisHome.spec.ts`、`bravaisSpecialCards.spec.ts`（特殊集合的標籤與直達入口）、`bravaisPerf.spec.ts`（效能護欄：計數為主）。首頁探針的 probe-a 歌單列表裡 public 標成 `isLiked`（`HOME_LIKED_PLAYLIST`），探針另有 `signOut(providerId)` 讓線上頁籤回到未登入。e2e：`test/ui/bravaisCollectionFilter.spec.ts`、`bravaisVisualizerMount.spec.ts`、`bravaisPanelFold.spec.ts`，以及 `libraryNavigation` / `libraryRendererSwitch` 里的 bravais 用例。單測在 `test/unit/library/bravais/`，wall 引擎的在 `test/unit/wall/`。
- 當前頁過濾：元件探針裡沒有命令面板，`libraryBehavior` / `homeBehavior` 探針掛了 `dev/probes/paletteTypingStandIn.ts`（只照搬命令面板把打字交給 `ownInput` 的那一支），元件用例因此能在牆上直接打字（`libraryBehavior` 的 `[bravais-only] collection page`、`artistBehavior` 的 `[bravais-only] artist page wall`、`bravaisHome` 的首頁過濾 / 搜尋與過濾的區分 / 書脊下打字）；真實命令面板的那一支、`filter-view` 浮層與 `--play`、首頁 `s` 與 `/` 在 e2e `bravaisCollectionFilter.spec.ts`。
- 效能探針：`dev-probe.html?probe=bravaisPerf`（`npm run dev:probe`），整套矩陣 `npm run manual:bravais-perf`；用法與換機實測清單在 `dev/probes/bravais-perf/README.md`。
- 探針標記統一用 `data-bravais-*`（磁貼 `data-bravais-slot` / `-kind`、聚焦卡 `data-bravais-focus-card`、縫 `data-bravais-seam` / `-seam-level` / `-seam-action`、面板 `data-bravais-list`、表單 `data-bravais-form` 等）；集合曲目磁貼另有通用的 `data-library-entry`。

### TUI：開發驗證 suite

TUI 的賬戶按鍵：

| 位置 | 按鍵 |
| --- | --- |
| 首頁 | F2 開啟 / 關上線上頁籤的平臺列表（不在線上來源時先切過去）；列表裡 ↑↓ / Home / End 移動，Enter 選平臺（`selectProvider`），Delete 登出當前且已登入的平臺，Esc 或 F2 關掉（未登入時列表就是頁籤內容，不關） |
| 切換確認 | Enter 確認，Esc 取消 |

賬戶層的按鍵在 window 的捕獲階段獨佔：不帶修飾鍵的按鍵一律截住，底下的 TUI 頁面、命令面板的打字即篩選和全域性空格都收不到；帶 Ctrl / Alt / Meta 的組合鍵與 Tab 放過。賬戶層可互動時掛 `data-folia-keyboard-window`，只在層顯示著且首頁外殼 `isInteractive` 為真時裝監聽。

TUI 保留為 Library Core 的又一個消費者和開發驗證 suite。普通開發預設關閉（只有 grid 與 bravais 可用）。要手動驗證，顯式啟用：

```sh
npx cross-env VITE_LIBRARY_TUI=true npm run dev
npx cross-env VITE_LIBRARY_TUI=true npm run dev:probe
```

啟用後，開發浮層和介面設定的「資料庫介面」都可以在三套之間切換；切換不重新請求，篩選、選中、焦點與當前播放佇列都保留。Vitest 的 `test.env` 和 Playwright 的 `webServer.command` 自動顯式啟用該 flag，引數化迴歸覆蓋全部三套；跑 Playwright 前應保持 4173 埠空閒，避免複用沒有開啟 TUI、或沒把初始選擇釘在 grid 的手動伺服器。

entry 用同一個 `import.meta.env.DEV && import.meta.env.VITE_LIBRARY_TUI === 'true'` 條件門控三套 lazy surface 與 `available`。生產建置的 DEV 為 false，即使 flag 誤設為 true 仍不可用；關閉或未知 suite id 經真實 registry 回到同一個 grid 解析結果。啟用/關閉/生產行為矩陣在 `test/unit/library/tuiAvailability.test.ts`，P5 已用顯式 flag=true 的實際 Web 生產建置與瀏覽器預覽確認排除，並核對 App / grid 模組作為正對照；以後修改 entry 時仍應核驗實際產物。

## 選哪套：設定項、初始選擇與回退

- **回退 suite**（`DEFAULT_LIBRARY_SUITE_ID = 'grid'`）：實現全部 surface，未知 id、缺 surface 時都由它渲染。
- **初始選擇**（`LIBRARY_SUITE_INITIAL_CHOICE`，`core/suite/librarySuites.ts`）：使用者從沒選過時 `useLibrarySuiteStore` 的初值。為 `bravais`（下一版起的正式預設，2026-10-10 使用者定），建置變數 `VITE_LIBRARY_INITIAL_SUITE` 可覆蓋；Vitest 的 `test.env` 與 Playwright 的 `webServer.command` 把它釘在 `grid`，所以現有截圖基線與網格用例不受影響，bravais 的覆蓋走引數化用例與它自己的用例。
- **持久化**：store 只在使用者選擇時寫 localStorage `library_suite`，沒有記錄就用初始選擇，所以改初始選擇會帶走所有沒選過的人。store 不校驗 id（state 不 import registry），值可能是這個建置裡沒有的 suite，渲染照常回退。
- **展示「當前」用生效的 suite**：`registry.resolveActiveLibrarySuiteId(store.suite)`（React 里用 `app/librarySuiteChoice` 的 `useActiveLibrarySuiteId`；只關心「是不是 bravais」時用 `app/bravaisLibraryActive`）。設定項、命令面板 picker、開發浮層都這樣顯示；`switchLibrarySuite` 比較的也是生效的 suite，選中已經生效的那套不算一次選擇，不寫儲存。
- **入口**：介面設定的 `LibrarySuiteSection`（「播放進入檢視」下面）、命令面板的 `settings-library-suite`（錨點）與 `library-suite-picker`，都經 `chooseLibrarySuite` → `switchLibrarySuite(resolveCurrentLibrarySessionKey(), id)`。只有一套可用時（`hasLibrarySuiteChoice()` 為假）設定節、側欄目錄項與兩條命令都不出現；grid 與 bravais 都在 registry 裡，所以正式建置裡它們總會出現。開發浮層 `DevLibraryRendererSwitch` 只在開發建置裡掛。不進外觀配置的匯入匯出（suite 選擇是介面偏好，不是視覺調參）。
- **首啟引導**（2026-10-10）：發版說明之後的那個提問（`PlaybackEntryViewPrompt`）分兩頁，第 1 頁選資料庫介面，第 2 頁是原來的「播放後進入的檢視」，可前進 / 后退。第 1 頁只列 grid（經典）與 bravais（無限）（`ONBOARDING_LIBRARY_SUITE_IDS`，TUI 不出現），兩套都可用時才有這一頁（`hasOnboardingLibrarySuiteChoice()`）；卡片點下即經 `chooseLibrarySuite` 寫入，與設定項同一條路；關掉提問時（確認、點背景都算）把此刻生效的那套記成選擇（`confirmOnboardingLibrarySuite`），之後改初始選擇不會把人帶走。兩頁各有自己的「問過」標記，提問開啟時只帶上還沒問的頁（`requestPlaybackEntryViewPrompt({ withLibrarySuite })` 決定 `promptPages`）：第 2 頁看 `playback_entry_view_chosen`，隨這一版的啟動順序走；第 1 頁看 `library_suite_prompt_seen`，**每個安裝問一次、不看版本**（2026-10-10 使用者：給所有人都彈一次；發版說明按建置的完整版本匹配，不能拿來門控它）——回答過舊版單頁提問的安裝只看到這一頁。測試的基礎狀態把它種成問過。
- **按需載入**：選 grid 的使用者不載入 bravais 的任何 chunk——bravais 的 entry 只靜態 import react，stage 與三個 surface 都是 `React.lazy`；manifest 本身（含佈局鍵字首與外觀動作宣告）隨 registry 進 bootstrap。

## 相關檔案

- 能力契約：`src/library/core/suite/suite.contract.ts`
- suite 發現與回退：`src/library/registry.ts`、`src/library/core/suite/librarySuites.ts`
- 三套 suite 的宣告：`src/library/suites/grid/entry.ts`、`src/library/suites/bravais/entry.ts`、`src/library/suites/tui/entry.ts`
- 宿主：`src/library/app/GridViewOverlayHost.tsx`（集合與歌手頁、stage 掛載位）、`src/components/app/Home.tsx`（首頁）
- 導航棧：`src/stores/useCollectionNavigationStore.ts`（`notifyCollectionPop` / `subscribeCollectionPop`，`push` 返回 `resolveCollectionPush` 的決定）、`src/library/core/collection/collectionNavigation.ts`（`resolveCollectionPush`、`resolveCollectionPopTo`、`projectNavigationTrail`）、`src/hooks/useAppNavigation.ts`（popstate、`popCollectionLayer`、`popCollectionTo`）、`src/hooks/navigationHistoryJournal.ts`（歷史日誌、`findLayerBaseIndex`）；單測 `test/unit/navigation/navigationHistoryJournal.test.ts`、`test/unit/library/bravais/bravaisPanelNavigation.test.ts`
- 賬戶：契約 `src/library/core/account/account.contract.ts`；規則 `core/account/accountRules.ts`；服務 `core/account/providerAccountController.service.ts`、`providerLoginSession.service.ts`、`providerAccountDeps.service.ts`；繫結 `core/account/useLibraryAccount.ts`；宿主 `src/library/app/useLibraryAccountController.ts`、`createLibraryAccountPort.ts`、`LibraryAccountHost.tsx`；登入視窗 `src/components/login/`（`LoginHost.tsx`、`loginWindowStore.ts`、`loginHostState.ts`、`window/`）；登出問話 `src/components/app/dialogs/useProviderSignOut.ts`；失敗分類 `src/services/onlineMusic/login/loginFailureCase.ts`；grid `suites/grid/account/`；TUI `suites/tui/LibraryTuiAccount*.tsx`、`useLibraryTuiAccountKeys.ts`；bravais `suites/bravais/BravaisSeamAccountSwitcher.tsx`、`useBravaisHomeAccount.ts`
- 賬戶迴歸：探針 `dev/probes/accountBehavior*` + `test/component/accountBehavior.spec.ts`（`window.__accountProbe`，按 suite 引數化，另有 `[grid-only]`、`[switch]` 與 AccountTab 用例）；單測 `test/unit/library/core/accountRules.test.ts`、`providerLoginSession.test.ts`、`providerAccountController.test.ts`、`useLibraryAccount.test.ts`，`test/unit/library/app/useLibraryAccountController.test.ts`、`libraryAccountPort.test.ts`，登入視窗 `test/unit/login/`；account surface 的回退與基礎動作校驗在 `test/unit/library/core/librarySuites.test.ts`、`test/unit/library/registry.test.ts`
- 背景板訂閱與網格設定解析：`src/library/app/useLibraryBackdrop.ts`、`src/library/suites/grid/transitions/gridBackdrop.ts`
- 常駐舞臺：契約 `LibrarySuiteStageProps`（`core/suite/suite.contract.ts`）；解析 `registry.resolveLibraryStage`；掛載位 `src/library/app/LibrarySuiteStageSlot.tsx`；背景板 / 首頁隱藏規則 `core/suite/libraryStage.ts`；單測 `test/unit/library/app/librarySuiteStageSlot.test.ts`（假 suite 的掛載、解除安裝與 lazy）、`test/unit/library/core/libraryStage.test.ts`
- 遮擋播放頁：store `src/stores/useLibraryPlayerOcclusionStore.ts`、接線 `src/library/app/useLibraryPlayerOcclusionReporter.ts`、掛載條件 `src/components/app/presentation/playerVisualizerMount.ts`、時序 `src/hooks/useLibraryOcclusionSettled.ts`，單測 `test/unit/library/app/libraryPlayerOcclusion.test.ts`（假 suite）、`test/unit/navigation/playerVisualizerMount.test.ts`、`test/unit/hooks/useLibraryOcclusionSettled.test.ts`
- 自帶輸入框的篩選（bravais 的當前頁過濾）：契約 `CommandFilterAnchor.ownInput`（`src/stores/useAppViewStore.ts`）；分發 `src/components/command-palette/useCommandPalette.ts`；bravais `suites/bravais/useBravaisSeamFilter.ts`、`BravaisSeamFilterField.tsx`、`useBravaisCollectionFilter.ts`；按鍵規則 `bravaisKeyboardModel.resolveBravaisTypingKey`；探針替身 `dev/probes/paletteTypingStandIn.ts`
- 與 Lattice 的翻牌交接：會話 `src/stores/useWallHandoffStore.ts`、director 與宿主的擺法 `src/components/app/presentation/wallHandoffDirector.ts` / `wallHandoffPresentation.ts`、時間表與對齊 `src/components/wall/wallHandoff.ts`、共用的工具按鈕 `src/components/wall/WallToolsDock.tsx`、bravais 一半 `suites/bravais/useBravaisWallHandoff.ts`、Lattice 一半 `components/app/lattice/useLatticeWallHandoff.ts`；單測 `test/unit/stores/wallHandoffStore.test.ts`、`test/unit/wall/wallHandoff.test.ts`，e2e `test/ui/wallHandoff.spec.ts`
- 外觀動作：契約 `src/library/core/suite/suiteChrome.contract.ts`；規則 `core/suite/suiteChrome.ts`；store `core/suite/useLibrarySuiteChromeStore.ts`；繫結 `core/suite/useLibrarySuiteChromeRegistration.ts`；命令 `src/components/command-palette/commands/suiteChromeCommands.ts`、`commandFactories.createSuiteChromeCommand`、`commandRegistry.setSuiteChromeCommands`；裝入 `src/library/app/installLibrarySuiteChromeCommands.ts`（bootstrap 呼叫）；單測 `test/unit/command-palette/suiteChromeCommands.test.ts`、`test/unit/library/core/useLibrarySuiteChromeRegistration.test.ts`、`suiteChrome.test.ts`
- suite 選項與透光偏好：`src/library/app/librarySuiteChoice.ts`、`bravaisLibraryActive.ts`、`switchLibrarySuite.ts`；設定在「主頁與歌單」頁 `src/components/modal/settings/pages/HomePage.tsx`（`librarySuite` 組）和 `pages/BravaisWallGroup.tsx`（Bravais 牆面一組）；store `src/library/core/suite/useLibrarySuiteStore.ts`、`src/stores/useLibraryWallLookStore.ts`（取值規則 `src/utils/libraryWallLook.ts`）；命令 `settingsCommands.ts`（`settings-library-suite` / `library-suite-picker`）、`libraryWallLookCommands.ts`
- bravais 首頁的探索頁籤：`suites/bravais/BravaisHomeExplore.tsx`（資料經 `src/components/app/lattice/useExploreWall.ts`，與 Lattice 的探索牆同一份）、牆形 `suites/bravais/bravaisWallShape.ts`；單測 `test/unit/library/bravais/bravaisWallShape.test.ts`
- 定位正在播放：定位器 `src/components/app/playing-song-locator/`（`playingSongLocator.ts` 的 `locatePlayingSongOnPage`、規則 `resolveLocateStep.ts`、頁鍵 `useNavigationPageKey.ts`）；bravais `suites/bravais/useBravaisLocate.ts`；單測 `test/unit/playing-song-locator/resolveLocateStep.test.ts`
- 共享 wall 引擎：`src/components/wall/`（幾何、相機、標題、海報樣式 `wall.css`）；邊界由 Dedicatus 查（`dev/dedicatus/importPins.mjs`）
- 頁面教程解析與迴歸：`src/services/ponder/pagePonderTarget.ts`、`test/component/pagePonder.spec.ts`
- 分層規則：D201–D211（`dev/dedicatus/rules.mjs`、`dev/dedicatus/importPins.mjs`），suite 入口的 lazy 是 D309；檢查之外的判斷見 `skills/codebase-navigation/SKILL.md` 的 Boundaries 段

## 驗收入口

P5 的六項結構與行為條件可由以下入口複查。行為用例同時驅動 grid、bravais 與顯式啟用的 TUI；支援範圍以各 suite 宣告為準，不要求開發驗證 UI 補齊產品介面。

| 條件 | 驗證入口 |
| --- | --- |
| 第二 UI 獨立於 grid / hex / morph 完成瀏覽與支援的動作 | Dedicatus D201–D211；`libraryBehavior` / `homeBehavior` / `artistBehavior` 元件用例 |
| 業務契約、純規則、controller 無展示依賴，環境依賴明確 | 分層檢查（D201–D211）與本頁「環境與依賴注入」；React 訂閱在 bindings |
| 按鈕、命令與 suite 能力 / 範圍一致 | `collectionMutationCapabilities`、`collectionSurface`、`directorySurface`、`artistSurface` 單測與引數化行為用例 |
| 切 suite 保持會話與佇列，佈局隔離 | 三組行為探針；真實應用 `libraryRendererSwitch.spec.ts` 的播放引用身份迴歸；`registry.test.ts` 的布局清理 |
| Grid 視覺、500 / 5000 首效能與有界資源壽命 | `app.screenshot.spec.ts`；`gridEntrancePerf.spec.ts`；`npm run test:render`；資源 registry 與 suite resolver 單測 |
| 同業務新 UI 只新增檢視、展示適配與註冊 | TUI 與 bravais 的 surface 與 entry；本頁新增 suite 步驟；生產建置的 manifest / retained modules 檢查 |

賬戶流程進入 core 的驗收入口：

| 條件 | 驗證入口 |
| --- | --- |
| suite 不直接調掃碼 / 登出介面、不讀賬戶與網易後端 store | `src/library/suites/` 下 rg 無 Omni 掃碼 / 登出呼叫與這兩個 store 的引用；D206、D211 查 suite 不用 core 的 service、賬戶服務只經埠 |
| 切換確認由 controller 持有，確認後的清理是宿主埠 | `providerAccountController.test.ts`；`libraryAccountPort.test.ts`；`accountBehavior` 的切換用例 |
| 各套 suite 經登入視窗完成掃碼登入（含 QQ 兩步）、切換（含確認）、登出 | `accountBehavior.spec.ts` 的引數化用例 |
| 登入進行中切 suite，會話與待確認切換保持 | `accountBehavior` 的 `[switch]` 用例 |
| account surface 整體回退、基礎動作缺失時報錯 | `test/unit/library/core/librarySuites.test.ts`、`registry.test.ts` |
| 掃碼狀態機、競態與選平臺規則 | `providerLoginSession.test.ts`、`providerAccountController.test.ts`、`accountRules.test.ts` |
| 登入視窗、網格的切換器、確認框不變 | `accountBehavior` grid 用例；`test/unit/login/` 單測；`app.screenshot.spec.ts` 三張首頁基線 |

bravais 的驗收入口：

| 條件 | 驗證入口 |
| --- | --- |
| home / collection / artist 三個 surface、動作集與 grid 相同（15 / 23 / 10），account 回退到 grid，外觀動作文案齊全 | `suites/bravais/entry.ts`；`registry.test.ts`；`commandRegistryContract.test.ts` 與 `suiteChromeCommands.test.ts` |
| 引數化行為用例與切換 suite | 四組 `*Behavior.spec.ts` 的 [bravais] 與 `[switch]`；`libraryRendererSwitch.spec.ts` |
| 每一種返回只翻一次（應用內返回、瀏覽器後退、摺疊往返、跳層） | `libraryNavigation.spec.ts` 的 bravais 用例（`data-bravais-shift` 序列）；`bravaisPanelFold.spec.ts` |
| 選 grid 時不載入 bravais 的 chunk | entry 只靜態 import react（D309）；生產建置產物檢查 |
| 實色檔解除安裝 visualizer，grid / TUI / Lattice 不變 | `bravaisVisualizerMount.spec.ts`；`playerVisualizerMount.test.ts`；`lattice*` 元件用例 |
| 設定彈窗蓋著首頁時資料庫原地留著（grid 與 bravais：同一節點、不重新請求、不重新入場，實色牆下 visualizer 不重挂） | `settingsKeepsLibrary.spec.ts`；`homeSurfacePresentation.test.ts`；`playerVisualizerMount.test.ts` |
| 拖動 / 翻牌 / 聚焦讓位的渲染開銷有界 | `bravaisPerf.spec.ts`；`npm run test:render` |

開發行為與截圖分別驗證。正式三張首頁截圖基線屬於 Linux；Windows 上的同機截圖比較不能替代 Linux / CI 基線。生產門控應以實際 Web 建置確認，而不是僅依賴 entry 註釋：即使建置環境設定 `VITE_LIBRARY_TUI=true`，產物仍不得包含 TUI 元件（含賬戶層 `LibraryTuiAccount*`）、其鍵盤 / 焦點實現（含 `useLibraryTuiAccountKeys`）或 `DevLibraryRendererSwitch`；grid 的 `GridAccountSurface` 應在產物裡。通用 locale 中保留 TUI 文案不表示其 UI 被載入。
