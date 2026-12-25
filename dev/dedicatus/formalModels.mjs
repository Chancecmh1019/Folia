// dev/dedicatus/formalModels.mjs
// D702 的登記表：必須有有界窮舉模型的模組，和各自的模型檔案（test/formal/*.model.test.ts，檢查器是 test/formal/explorer.ts）。
// 什麼樣的模組要登記：有兩個以上階段的狀態機、自己排隊或排程的模組、靠計數或令牌判斷“還是不是剛才那一次”的非同步模組，
// 也就是“動作的先後順序會改變結果”的程式碼。這類程式碼的毛病出在作者沒想到的交錯上，單測只走想到的幾條順序。
// 新寫或大改這樣的模組時，在同一個 PR 里加模型並登記在這裡；`invariants` 寫模型保證了什麼，審查時對著看夠不夠。
// 日常改動跑 `npm run test:formal:changed`（`module` 改了對應模型一定跑，補上 vi.mock、createRequire 這類模組圖看不到的依賴），
// 提交 PR 前或改了共用部分跑全量 `npm run test:formal`；CI 跑全量。

/** @typedef {{ module: string, model: string, invariants: string }} FormalModelEntry */

/** @type {FormalModelEntry[]} */
export const FORMAL_MODELS = [
    {
        module: 'src/stores/useWallHandoffStore.ts',
        model: 'test/formal/wallHandoffStore.model.test.ts',
        invariants: '會話在就有計時器推著走、不在就沒有；過期會話的回報不改狀態；階段只往前；開翻後起點不變；放著不管一定結束',
    },
    {
        module: 'electron/windowPlaybackHandoff.cjs',
        model: 'test/formal/windowPlaybackHandoff.model.test.ts',
        invariants: '過期的交接讀不到也救不活；一次授予最多交出一次；新的 save 之後舊的不再出現；carryForward 只給最近讀到它的視窗；活著的交接過得了重啟；peek 不改變後面的結果',
    },
    {
        module: 'src/mods/runtime/queue/queueVersion.ts',
        model: 'test/formal/foliumQueueVersion.model.test.ts',
        invariants: '歌和種類沒變版本就不變、變了一定換；版本號不復用；事件只給內容沒被換掉的那次 replace 點名，且最多點一次；記號丟掉後不再點名',
    },
    {
        module: 'src/services/sync/syncCoordinator.ts',
        model: 'test/formal/syncCoordinator.model.test.ts',
        invariants: '同一時刻最多一次同步；進行中的標記成功失敗都會放開；狀態只按 syncing → success | error 走，不停在 syncing；失敗之後不再發請求、不報成功',
    },
    {
        module: 'src/components/app/playback/currentSong.ts',
        model: 'test/formal/currentSong.model.test.ts',
        invariants: '只有最新的、沒被作廢的播放答 yes；onceShown 在更新的播放都放棄後回到 yes；key 是最近那次還站著的詢問的歌，沒有就是亮著的歌；撤回詢問和 replaceShownSong 不動更新的詢問（同一首歌再播一次也算）；恢復被任何新詢問或作廢頂掉',
    },
    {
        module: 'src/hooks/useElectronVideoExportController.ts',
        model: 'test/formal/videoExportRetry.model.test.ts',
        invariants: '已有有效資料後不重試、停止或取消後不再開錄、曲目更換不影響新曲、錄到歌曲結尾後佇列換歌不作廢這次錄製、檔案與音影片資源最終釋放',
    },
    {
        module: 'src/services/analysis/scheduler.ts',
        model: 'test/formal/analysisScheduler.model.test.ts',
        invariants: '同一時刻最多一個單元在跑；每個單元只回答一次；暫停的留著、不要的答 null；按期限余量、緊急度、先後的順序交出；讓幀檔位只在 0、1、2、4、8 之間走，等過才交；出錯或丟棄後不會一直佔著',
    },
    {
        module: 'src/components/external-sources/externalSourcesNotice.ts',
        model: 'test/formal/externalSourcesNotice.model.test.ts',
        invariants: '安裝中與移除中互斥：移除中別的回答不起作用也關不掉，安裝中（不論誰發起的）不能移除、也不在裝著時清除它；每個音源的回答最多記一次，失敗、社群模組沒答應、清除被拒都不記，之後關掉也不記；提示發起的安裝裝上了就記 installed，中途關掉也照常記並用提示條說結果；清除成功或部分成功記 removed 並輪到下一個；佇列與 status 一致；下載和清除都了結後不停在安裝中、移除中',
    },
    {
        module: 'src/components/external-sources/externalSourceInstall.ts',
        model: 'test/formal/externalSourcesNotice.model.test.ts',
        invariants: '同一音源同時最多一次下載，後來的請求並進正在進行的那次；running 就是在路上的下載，結束（成敗）都會放開',
    },
    {
        module: 'src/services/fontStrokes/fontStrokesPlanner.ts',
        model: 'test/formal/fontStrokesPlanner.model.test.ts',
        invariants: '没有使用方时不查盘、不推理，也不留退避或字体等待的计时器；同一时刻最多一批在推理；盘上或内存里已有的字不再推理；退避中只有到点的计时器能开新推理，确定用不了以后不再推理、不排重试；「在算」的标记只在正在推理的字上；字体加载好、推理都答上之后停下，有使用方时要的字都进了内存',
    },
    {
        module: 'src/services/localMetadataFillQueue.ts',
        model: 'test/formal/localMetadataFillQueue.model.test.ts',
        invariants: '同一首同時最多一次在跑，同時在跑的不超過併發數，名額空著又有能跑的歌時一定開跑；取消或關掉之後不開跑新的、在跑的都 abort、等著的和重試計時器清空；放棄一首隻 abort、移出那一首；no-match 不自己重試；failed 退避重試、連續三次後不再重試，已重新入隊的不另排重試；abort 的那次結果作廢；連續失敗的不同的歌到閾值就熔斷暫停（同一首再失敗不加長這一串，佇列報的這一串和規格的賬一致），暫停時不開跑，這一串裡和暫停裡沒被放過的歌的失敗撤回（不計次、不排重試、回去排隊、如實告知），每首最多放過一次，這一串只在一輪之內累計，取消和關掉解除暫停；暫停指數退避，成功之前只增不減、不超過上限，熔斷時沒有能撤回的、且撤回後無事可做或上次暫停已到上限，或上限那一檔暫停滿兩次，就結束這一輪（記作音源連不上）；暫停時一定還有事可做，上次熔斷後沒有回答就跑完的一輪也記作連不上；進度 0 ≤ completed ≤ total 且 total − completed 不少於在等加沒 abort 的在跑；放著不管都成功時最終停下，都失敗（暫停照常放行）時這一輪在有限步內結束，每首要麼放棄要麼沒失敗；曲庫無限大（每首了結前當新歌再入隊）都失敗時也在有限步內結束，最多暫停 1000、2000、2000 三次（不插隊的那一遍，本機約 2 分鐘）',
    },
    {
        module: 'src/services/localMetadataFillQueue.ts',
        model: 'test/formal/localMetadataFillQueuePriority.model.test.ts',
        invariants: '插隊那一遍（a、b 入隊，c 插隊、開始播放時撤回插隊、名單為空時回到普通位置，約 16 萬個狀態，本機單獨跑約 2.5 分鐘）：插隊的歌排在等著的最前面，還能跑卻在等時沒插隊的不開跑（插隊的歌不會餓著），插隊只挪位置（失敗次數和放過一次不從頭算），正在跑的（沒 abort）、等重試的、關著時、和空閒時上一輪停下或連不上都不動；撤回插隊和空名單隻把還在等的插隊歌排到最後；開跑時是插隊的那首被熔斷撤回失敗或在暫停裡失敗、回去排隊時回到最前面（開始播放後、或不在插隊名單裡了就不算）；不插隊那一遍的各條在這一遍裡照樣成立（幾首插隊之間後插的在前、名單換了之後舊的插隊回到普通位置由單測查）',
    },
    {
        module: 'src/services/lyricPrematch.ts',
        model: 'test/formal/lyricPrematch.model.test.ts',
        invariants: '播放來取時，同一組輸入的預匹配在跑或新鮮就不另發請求，否則只發自己的一個；預匹配在同一組輸入在跑或新鮮、或播放佔著這首時不另發；播放拿到的結果總是同一組輸入的，預匹配沒找到的不交給播放，只在它自己那次請求失敗時報錯（預匹配失敗或沒找到就改問自己的）；放掉之后只剩播放占着的，留著這首時什麼都不動；在等的播放總有一個在跑的請求；放着不管（請求都命中、都沒找到或都失敗）時每次播放都有了結果',
    },
    {
        module: 'src/services/localMetadataFill.ts',
        model: 'test/formal/localMetadataFillWrites.model.test.ts',
        invariants: '還原、取消、全關之後，之前開始的那次不再寫庫、它的封面不再開始下載、不再寫封面快取（在跑的都已 abort，寫庫在事務裡看 signal，封面那一路一起放棄）；還原忘掉存著的自動匹配並記成 restored，還原前開始的那次寫不進匹配；還原過的歌在讀庫晚於還原的帶 force 入隊或檔案變化之前補缺不再碰它，入隊（帶不帶 force 都一樣）讀在還原前、排進在還原後也一樣；每次寫庫和下載都帶著 signal；全關時不發搜尋和封面下載；封面快取裡有的線上封面，庫裡這首一定還顯示著，同一首先後兩張封面只留後一張；決定寫快取的那一刻庫裡顯示著這張；庫裡不再顯示的封面（還原、取消、全關、只關封面開關、檔案變了），還在下的、還在寫快取的都已 abort',
    },
    {
        module: 'src/services/localMetadataCoverLane.ts',
        model: 'test/formal/localMetadataCoverLane.model.test.ts',
        invariants: '同一首同時最多一個在下，同時在下的不超過併發數，名額空著又有能下的歌時一定開下、加急的先開；同一首最多一張在等且是最後要的那張，不是最後要的那張還在下的都已 abort；放棄一首隻 abort、作廢那一首，指定了誰就只動那人要的；取消（指定了誰就只取消那人的）之後沒有那些在等的、在下的都 abort、不開下那些新的，別人的不受影響；按人報的進度和狀態對得上；每次要的封面恰好結束一次且結果對（abort 過的一律 dropped）；放著不管最終停下',
    },
    {
        module: 'src/services/onlineMusic/sourceReadiness.ts',
        model: 'test/formal/sourcesSettled.model.test.ts',
        invariants: 'sourcesSettledNow 為真當且僅當最新的主等待和全部附加等待都已了結，被替掉的舊主等待晚到不算數；此刻呼叫 builtinSourcesSettled 微任務跑完即 resolve 當且僅當 sourcesSettledNow 為真；訂閱者聽到的最後一個值是現值、每次都是變化；等待都了結後已穩定',
    },
    {
        module: 'src/services/lyricFallback/gate.ts',
        model: 'test/formal/lyricFallbackGate.model.test.ts',
        invariants: '同一平臺同時在跑的不超過併發數，在跑的就是沒了結的請求；開始的間隔和視窗內次數不超限；熔斷開著時不開始、沒有排著的，半開時只在空著時放一個試探，只有回答能關上它、試探的其他失敗不動它；先開始最急的（前台、預取、后台）；算數的限流失敗開啟熔斷；留著的回答直接給、不發請求；每個呼叫只回答一次，前臺和預取呼叫到時限就有回答；放着不管都有回答、最終靜止（熔斷關著或半開等下一次）；模組連續兩次算數的失敗才暫停，暫停只在到期時結束、到期就回模組',
    },
    {
        module: 'src/components/app/playback/start/refreshShownLocalSong.ts',
        model: 'test/formal/shownLocalSongRefresh.model.test.ts',
        invariants: '都回來後若還在放這首，顯示的封面是最新記錄要的那張、當前歌由最新記錄建出；換歌后不再寫歌、佇列和封面；取來沒顯示的圖都已 revoke；記下的封面來源就是顯示的那張的；放著不管不留沒回來的讀和取圖',
    },
    {
        module: 'src/components/app/local-song-edit/localSongEdit.ts',
        model: 'test/formal/shownLocalSongRefresh.model.test.ts',
        invariants: '可還原的答案總記在正在放的歌名下；有答案時它來自回來時仍是最後一次的讀，舊讀晚回來不覆蓋；讀都回來後答案就是最後一次讀的',
    },
    {
        module: 'src/stores/useStatusMessageStore.ts',
        model: 'test/formal/statusMessageStore.model.test.ts',
        invariants: 'key 不重複，最多 5 張，每個頻道最多一張；了結過的載入器不以 loading 留在棧裡、也不晚些冒出來；取消只拿掉自己那張；完成、失敗把自己那張原地變成結果、key 不變，不論它壓在第幾層；都了結、計時器放完後沒有常駐的 loading 卡；只看棧頂、頻道不去重這兩種回退模型都抓得到',
    },
    {
        module: 'src/services/localLyricSearchStop.ts',
        model: 'test/formal/localLyricSearchStop.model.test.ts',
        invariants: '沒聯絡上或拋錯的搜尋不計數也不清零；每一步計數最多加一；沒有播放在等的預匹配不寫庫；有播放在等（自己發的、加入預匹配的、或從記憶體取走預匹配的）的乾淨沒搜到按規則計數：同一組輸入且來源沒多出來時接著計，離上次計數不到 30 分鐘不計也不清零，否則從一開始；計數到上限且來源沒多出來時播放和預匹配都不再發搜尋，來源多出來就又會搜；沒停又沒有可取的預匹配時播放發一個搜尋；沒聯絡上或拋錯的預匹配不留給播放；解除之後計數為零，解除前開始的搜尋在解除後不計數，播放拿到解除前的預匹配的沒搜到時自己再問；命中後不留計數；放着不管（都沒搜到或都沒聯絡上）時每次播放都了結；分兩個模型走盡（解除和改名、來源增減），時間用離散的「過 30 分鐘」動作推進；變異（沒聯絡上也計數、去掉停止判斷、去掉解除代數、預匹配留下沒聯絡上的、預匹配不留乾淨沒搜到的、命中不清計數、去掉 30 分鐘間隔、不看來源集合、少了來源也重計、解除前的預匹配照樣算數、來源按準備時而不是開搜時記）都抓得到；去掉同一次搜索去重抓不到，因為兩次計數同一時刻發生，被 30 分鐘間隔擋住',
    },
    {
        module: 'src/services/localLyricsMatch.ts',
        model: 'test/formal/localLyricSearchStop.model.test.ts',
        invariants: '同上：播放匹配和預匹配按解除代數、問了哪些來源和已記過的搜尋判斷這次沒搜到算不算數',
    },
    {
        module: 'src/components/visualizer/tune/mood.ts',
        model: 'test/formal/tuneMood.model.test.ts',
        invariants: '調諧小角色的姿勢：離地高度一幀最多變 2、蹲坐一幀最多變一級，坐着手放下，跳起不超過 0.45 s；有節拍表時點頭落在節拍表時鐘的拍頭上；平緩主題不跳不揮手；沒訊號時不停步、不因響度坐著；停步不超過 12 s 且腳在著地幀；坐下、站起之間至少 1.3 s（拖進度除外）；歌一句接一句地唱著時最終站在地上、不停步',
    },
    {
        module: 'src/library/suites/bravais/bravaisDeleteSession.ts',
        model: 'test/formal/bravaisDeleteSession.model.test.ts',
        invariants: '同一首不會同時在草稿和寫入中的批裡、也不會進兩批；模式關著時沒有草稿；草稿退出前都還在歌單裡（能撤銷）；退出和成功的寫入回來時螢幕上的歌不變（不閃回），失敗的那批重新出現；已藏起的再按 X 不改狀態；寫入都回來、模式關著時什麼都不藏',
    },
    {
        module: 'electron/wallpaper/textInputOverlay.cjs',
        model: 'test/formal/wallpaperTextInputOverlay.model.test.ts',
        invariants: '有会话就恰好一个窗口、没有会话一个都不留（不显示也不残留，任何时候最多一个 alive）；窗口只有 ready 后才显示；每次结束会话都按它自己的 id 回报，过期 id 的 change、close、reposition 不改状态；输入只会在会话开着时写回页面；没 ready 时一定有超时计时器，会话结束后不留计时器；换字段复用同一个窗口',
    },
    {
        module: 'src/components/visualizer/tune/pet.ts',
        model: 'test/formal/tunePet.model.test.ts',
        invariants: '調諧小角色的桌寵小動作：同時最多一個；要的身體這個停留點不允許、平緩主題下不可保留、音樂的動作進行中時都在 0.3 s 的收尾里；音樂的動作進行中不開始新的；不超過自己的長度；閒置的不在冷卻裡、不是最近三個之一（別的都做不了時只避開上一個）；開始時長度放得進停留點剩下的時間；關鍵字道具只在唱著那一行時開始，兩次之間至少 25 s、同一個至少 90 s；靜態模式什麼都沒有；坐着、暫停、拖進度、只剩幾秒的停留點都走過；站著的空停留點上 20 s 內會做點什麼，平緩主題的飛機上 150 s 至少做五個；變異（去掉最近三個、去掉冷卻、忙時照樣開始、忙時不收尾、關鍵字兩種間隔、關鍵字等過了那一行、不看停留點、平緩不篩、長度不裁、只剩最近三個時不放寬、靜態模式不記冷卻）都抓得到',
    },
    {
        module: 'electron/systemMediaControls/smtcIpc.cjs',
        model: 'test/formal/smtcArtwork.model.test.ts',
        invariants: '没在放时会话关着、在放时标题是当前这首；显示的缩略图总是当前这首的（别的歌的封面晚到不写）；同一首放着时不倒退回更早交的封面（晚到的旧下载被 artworkSeq 丢掉，去掉这道检查模型抓得到）；下载都了结后显示这首变成当前之后最后交的那张，下载失败就是没有；交封面至多 3 次的序列状态空间走完（exhausted）',
    },
    {
        module: 'sources/spotify/main/connect.cjs',
        model: 'test/formal/spotifyConnect.model.test.ts',
        invariants: '同一时刻最多一个打开的 dealer WebSocket 和最多一个在飞的 connect-state PUT；ready 状态必有打开的 socket；覆盖连接握手超时、心跳 ping/pong 超时、PUT 401/404 重连与旧 PUT 在新连接上回 404 不误杀新连接；stop/dispose 后旧 epoch 的异步回调不改状态、不建新资源；dispose 后进入 stopped 且无残留 socket 和定时器；放着不管最终停在稳定态',
    },
];

/** 模型檔案放在這裡，檔名以這個結尾。 */
export const FORMAL_MODEL_DIR = 'test/formal/';
export const FORMAL_MODEL_SUFFIX = '.model.test.ts';
