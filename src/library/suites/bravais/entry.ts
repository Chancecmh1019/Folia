import React from 'react';
import type { LibraryActionId, LibraryArtistActionId, LibraryHomeActionId, LibrarySuiteManifest } from '../../core/suite/suite.contract';
import type { LibraryNavigationContext } from '../../core/suite/suite.contract';

// src/library/suites/bravais/entry.ts
// bravais suite（library v2 的正式新 UI，設計稿不在儲存庫裡）：使用者始終站在一面牆前，導航與篩選都是
// 給牆上的位置翻牌換內容，頁面資訊與操作放在牆面裂開的一道縫裡。畫面全在 stage（BravaisStage）裡，它橫跨首頁與集合層；
// 各 surface 只把 core 的資料投影成層描述交給 suite 內的 stage store（bravaisStageStore），自己不畫畫面。
//
// B6（骨架）只實現首頁（「歌單」頁籤）與集合頁的瀏覽，按「宣告以 entry 為準」只宣告做到了的 surface 與動作：
// 歌手頁與賬戶沒宣告，照常回退 grid；首頁的目錄 / 匯入等動作、集合頁的過濾與變更動作在 B7–B10 補齊。
// B8 起歌手頁也由 bravais 渲染（10 個動作）；B8 當時賬戶仍回退 grid，B10 起賬戶也由 bravais 渲染（見下一行）。
// B9 起首頁五個頁籤都鋪牆，宣告 grid 的全部 15 個首頁動作（見 HOME_ACTIONS）；後來探索頁卡片上的兩個只有 bravais 宣告（共 17 個）。
// B10 起賬戶也由 bravais 渲染（登入與確認在縫裡，見 ACCOUNT_ACTIONS），不再回退 grid 的登入彈窗。
// 本檔案只能靜態 import react（Dedicatus D309）：元件與 stage 一律 React.lazy，
// 沒選 bravais 的人不載入它的任何 chunk。

/**
 * 每一層佈局記憶（相機、縫的錨點、起點 slot）在 sessionStorage 裡的鍵字首，後接會話鍵。
 * 定義在這裡是因為 layout.forget 就在這裡按它刪記錄（entry 不能靜態 import bravaisLayoutMemory）。
 */
export const BRAVAIS_LAYOUT_STORAGE_PREFIX = 'folia_bravais_layout:v1:';

/**
 * B11 轉場鉤子的接線：manifest 的 transitions 宣告在這裡，實現卻在 stage 的 chunk 裡（本檔案只能靜態 import react）。
 * 那邊的模組載入後經 installBravaisTransitionHook 裝上；沒選過 bravais 的人從不載入那個 chunk，鉤子就是空操作——
 * 宿主切 suite 時對每一套都調 reset，不能為它去載入 bravais。
 */
export type BravaisTransitionHooks = {
    beforePush: (context: LibraryNavigationContext) => void;
    reset: () => void;
};

const transitionHooks: { [Name in keyof BravaisTransitionHooks]: BravaisTransitionHooks[Name] | null } = {
    beforePush: null,
    reset: null,
};

/** 裝上一個鉤子，返回卸下的函式（只卸自己裝的那一個）。 */
export const installBravaisTransitionHook = <Name extends keyof BravaisTransitionHooks>(
    name: Name,
    hook: BravaisTransitionHooks[Name],
): (() => void) => {
    transitionHooks[name] = hook;
    return () => {
        if (transitionHooks[name] === hook) transitionHooks[name] = null;
    };
};

const BravaisStage = React.lazy(() => import('./BravaisStage'));
const BravaisHome = React.lazy(() => import('./BravaisHome'));
const BravaisCollection = React.lazy(() => import('./BravaisCollection'));
const BravaisArtist = React.lazy(() => import('./BravaisArtist'));

// 集合頁（B7 齊了 grid 的 23 個，入口見設計稿 §10.2）：聚焦卡主按鈕（播放 / 入隊）、文字連結（專輯 / 歌手）與「⋯」
// （移出 / 不喜歡、手動匹配、加入歌單）；縫裡的播放全部 / 入隊、過濾輸入位（縫自己的，牆上直接打字）、收藏星標、後設資料行的續傳、
// 每日推薦的日期步進、「列表」（面板工具行裡的排序）與「⋯ 更多」（重新拉取、改名、刪除、重掃、匯出、實體資訊、
// 整理歌曲資訊、加入歌單）；改名 / 刪除確認 / 加入歌單選擇與新建是縫的表單態。grid 的三個區域性動作裡兩個不宣告：
// 資訊面板 → 縫等級、曲目側欄 → 列表面板（外觀動作 list）；編輯模式聲明瞭，是 Folia 歌單的刪除模式（「⋯ 更多」裡也有）。
const COLLECTION_ACTIONS: readonly LibraryActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    // 「播放全部」右邊那一格：隨機播放（命令面板的 shuffle-play-filtered）。
    'shuffle-scope',
    'enqueue-scope',
    // 歌曲磁貼與聚焦卡右上角懸浮的「加入速記簿」「收藏到歌單」（應用的歌單選擇器，含「我喜歡」）；縫「⋯ 更多」的
    // 「全部加入速記簿」（命令面板的 collect-filtered）。
    'collect',
    'collect-scope',
    'save-to-playlist',
    'filter',
    'sort',
    'reload',
    'resume-sync',
    'remove-entry',
    'subscribe',
    'rename',
    'delete-collection',
    'resync-folder',
    'resync-all-folders',
    'reorder-playlist',
    'export-playlist',
    'save-to-folia',
    'refresh-from-origin',
    'edit-entity',
    // 「⋯ 更多」裡的「設定封面」：本地資料夾 / 專輯 / 歌單的自定義封面（宿主的封面對話方塊）。
    'set-cover',
    'organize-song-info',
    'match-song',
    'add-to-playlist',
    'create-playlist',
    'daily-date',
    'open-album',
    'open-artist',
];

// 首頁（B9，設計稿 §10.5）：17 個動作全部宣告。
// - 當前頁過濾（directory-filter，設計稿 §7.6）：每個頁籤的牆上直接打字，進首頁窄縫裡的輸入位；目錄樹面板裡是同一個。
// - 目錄樹面板（本地窄縫的 ▤，面板 = 批次模式）：卡片 / 樹節點的選擇與全選、
//   底部的播放 / 入隊 / 建歌單（表單態）/ 移除所選（確認態）；根節點行懸停的重新掃描、移除根（確認態）、恢復忽略。
// - 管理隱藏：縫裡常駐的「管理隱藏」按鈕進入的檢視（只看隱藏）；歌單類磁貼右上角的眼睛按鈕切換隱藏。
// - 本地窄縫「⋯」的匯入資料夾 / 重新整理 / 匯入歌單檔案；Navidrome 窄縫的重新整理。
// 線上賬戶：首頁線上頁籤窄縫裡只有一個賬戶入口，點了開啟共用的登入視窗（src/components/login）；換平臺、登入、
// 登出、選方式、失敗詳情與本地服務重啟都在窗口裡。bravais 不宣告 account surface：切換確認
// 整體回退到 grid 的確認框（registry 的回退規則）。
// - 探索頁籤的歌曲磁貼與聚焦卡：右上角懸浮的「加入速記簿」「收藏到歌單」（explore-collect / explore-save-to-playlist）。
const HOME_ACTIONS: readonly LibraryHomeActionId[] = [
    'directory-filter',
    'directory-select',
    'directory-play-selection',
    'directory-enqueue-selection',
    'directory-create-playlist',
    'directory-remove-selection',
    'directory-rescan-root',
    'directory-remove-root',
    'directory-clear-ignore',
    'directory-manage-hidden',
    'directory-toggle-hidden',
    'home-import-folder',
    'home-refresh-folders',
    'home-import-playlist',
    'home-refresh-navidrome',
    'explore-collect',
    'explore-save-to-playlist',
];

// 歌手頁（B8，入口見設計稿 §10.4，與 grid 的歌手頁宣告同一組，B8 時 10 個、#918 起 11 個、隨機播放起 12 個）：熱門歌曲磁貼 → 聚焦卡（播放 / 入隊，其他歌手與
// 專輯的連結）；單擊專輯磁貼進入專輯；縫裡的播放熱門 / 加入熱門歌曲、過濾位（只篩專輯名）、錯誤態的「重試」與專輯分頁中斷時
// 後設資料行的「續頁」、「⋯ 更多」裡的重新拉取與本地歌手的實體編輯（宿主對話方塊）；#918 起多一個 open-all-songs：
// 線上歌手傾斜資訊條（海報）上的「全部歌曲」按鈕（進那一層集合，命令面板裡也有）。
const ARTIST_ACTIONS: readonly LibraryArtistActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    // 海報上「播放熱門」右邊那一格：隨機播放（命令面板的 shuffle-top-songs）。
    'shuffle-scope',
    'enqueue-scope',
    'filter',
    'reload',
    'resume-sync',
    'edit-entity',
    'open-album',
    'open-artist',
    'open-all-songs',
];

// 外觀動作（suite-chrome，只出現在命令面板裡）：縫的三級開口、在這裡裂開縫、定位正在播放。
// 正式文案在三份 locale 的 commandPalette.commands.bravais-<id>；這裡的 title / description 只是缺譯時的英文回退。
// 關鍵詞只寫英文與中文（拼音由建置期外掛從這裡的中文生成）。執行鍵：只有「定位正在播放」給 `c`（與 Lattice 的
// 「聚焦當前歌曲」同鍵，兩者的作用範圍不會同時成立）；`l` 已被全域性「迴圈播放」佔用，B6 沒有「開啟列表」。
const CHROME_ACTIONS: LibrarySuiteManifest['chromeActions'] = [
    {
        id: 'seam-full',
        title: 'Expand the info strip',
        description: 'Open the seam on the library wall to its full info strip',
        keywords: ['seam', 'wall strip', '展開資訊條', '縫'],
    },
    {
        id: 'seam-spine',
        title: 'Collapse the info strip',
        description: 'Narrow the seam on the library wall to a book spine',
        keywords: ['spine', 'narrow seam', '書脊', '收起資訊條'],
    },
    {
        id: 'seam-hide',
        title: 'Fold the info strip',
        description: 'Close the seam and keep only a tab at the screen edge',
        keywords: ['fold seam', 'hide strip', '摺疊資訊條', '隱藏縫'],
    },
    {
        id: 'seam-here',
        title: 'Split the wall here',
        description: 'Open a new seam in the current view after the old one slid off screen',
        keywords: ['reopen seam', 'split', '裂開', '重新裂開縫'],
    },
    // B7：開啟列表面板（grid 的 toggle-track-list 的對應）。不給執行鍵：`l` 被全域性迴圈播放佔用。
    {
        id: 'list',
        title: 'Open the track list',
        description: "Widen the seam on the library wall into this collection's track list",
        keywords: ['track list', 'list panel', '歌曲列表', '開啟列表'],
    },
    // B9：開啟目錄樹（首頁「本地」有批次的那幾行；面板 = 批次模式）。同樣不給執行鍵。
    {
        id: 'directory',
        title: 'Open the directory',
        description: 'Widen the seam on the library home into the local folder tree and select in batches',
        keywords: ['folder tree', 'batch select', '目錄樹', '批次選擇'],
    },
    {
        id: 'locate-playing',
        title: 'Locate the playing song',
        description: 'Move the wall focus to the song that is playing now',
        keywords: ['now playing', 'current song', '定位正在播放', '當前歌曲'],
        executeShortcut: 'c',
    },
    // 透光（B6b③，設計稿 §11）：迴圈三檔（執行鍵 `p`），部分透明時每塊多開 / 少開一個窗（不給執行鍵）。
    // 與設定頁、命令面板裡的兩個 picker 寫同一個 app 層偏好（useLibraryWallLookStore）。
    {
        id: 'wall-look',
        title: 'Cycle wall see-through',
        description: 'Switch the library wall between solid, partly see-through and see-through',
        keywords: ['see-through', 'transparency', 'windows', '透光', '透明', '實色'],
        executeShortcut: 'p',
    },
    {
        id: 'more-windows',
        title: 'Open more wall windows',
        description: 'Add one see-through window to every block of the library wall',
        keywords: ['more windows', 'window count', '多開窗', '窗數'],
    },
    {
        id: 'fewer-windows',
        title: 'Open fewer wall windows',
        description: 'Close one see-through window in every block of the library wall',
        keywords: ['fewer windows', 'window count', '少開窗', '窗數'],
    },
];

const bravais: LibrarySuiteManifest = {
    id: 'bravais',
    labelKey: 'libraryBravais.suiteName',
    stage: BravaisStage,
    // 進 / 出 Lattice 走翻牌交接（設計稿 §7「進入佇列」；stage 裡的 useBravaisWallHandoff）。
    stageWallHandoff: true,
    surfaces: {
        home: { component: BravaisHome, actions: HOME_ACTIONS },
        // 區域性動作只有網格的編輯模式（toggle-edit-mode）：在 bravais 裡是 Folia 歌單的刪除模式（useBravaisDeleteMode）。
        collection: { component: BravaisCollection, actions: COLLECTION_ACTIONS, extraActions: ['toggle-edit-mode'] },
        artist: { component: BravaisArtist, actions: ARTIST_ACTIONS },
    },
    chromeActions: CHROME_ACTIONS,
    // B11（設計稿 §10.8）：換層的翻牌由 stage 觀察導航深度驅動（應用內返回、瀏覽器後退、N1 折回、麵包屑跳層都是一次
    // 深度變化，各翻一次），所以不宣告 beforeBack，也不宣告 Overlay 與 backdrop（「降低動態效果」由 stage 自己解析，
    // 見 bravaisMotion）。beforePush 只在宿主真的壓棧時跑：沒經過牆上磁貼的開啟（命令面板對焦點那一項的 open-album /
    // open-artist）用鍵盤焦點所在的 slot 當起點磁貼；reset 在切 suite 時丟掉還沒用掉的起點。
    transitions: {
        beforePush: context => transitionHooks.beforePush?.(context),
        reset: () => transitionHooks.reset?.(),
    },
    layout: {
        forget: sessionKey => {
            try {
                sessionStorage.removeItem(BRAVAIS_LAYOUT_STORAGE_PREFIX + sessionKey);
            } catch {
                // sessionStorage 不可用：本來也沒有記錄。
            }
        },
    },
};

export default bravais;
