import type { LibraryAccountActionId } from '../../core/account/account.contract';
import type { LibraryHomeActionId, LibrarySuiteManifest } from '../../core/suite/suite.contract';
import Grid3D from './home/Grid3D';
import GridCollectionSurface from './collection/GridCollectionSurface';
import GridArtistSurface from './artist/GridArtistSurface';
import GridAccountSurface from './account/GridAccountSurface';
import { CollectionMorphOverlay } from './transitions/CollectionMorphOverlay';
import { gridHostTransitions } from './transitions/gridHostTransitions';
import { gridLayout } from './gridLayout';

// src/library/suites/grid/entry.ts
// 網格 suite（預設 suite）：實現全部 surface（首頁、集合、歌手頁與 A5 起的賬戶），任何別的 suite 沒實現的 surface 都由它渲染。
//
// 這裡的元件是即時 import，不是 React.lazy——這是預設 suite 唯一的例外（別的 entry 必須 lazy，
// Dedicatus D309 檢查，清單在 dev/dedicatus/suiteEntries.mjs）：
// - Grid3D 在首屏。lazy 會讓首頁第一次渲染先掛起、等一個 chunk，React 19 還會為 Suspense 的揭示節流，
//   首屏因此晚出現；
// - 移形換影要在首頁卡片被點的那一刻量到網格集合層的 hero，轉場層也必須從掛載起就在（捕獲首頁卡片的點選）。
//   集合層或轉場層 lazy 的話，第一次開啟集合時它們還沒載入，第一次轉場就會丟；
// - registry 只被首頁外殼（Home）、集合宿主和 suite 切換引用，而它們本來就靜態 import 這些元件，
//   即時 import 不會把網格拉進任何原本不含它的模組。
// - 賬戶 surface（登入彈窗與切換確認框）在 A4 時由首頁外殼裡的賬戶宿主即時 import；改由 registry 解析後仍然即時，
//   登入彈窗第一次出現不必等 chunk。

// 首頁：GridMap 的篩選、批次面板（批選、播放 / 入隊、新建歌單、刪除，目錄樹上的重掃根 / 移除根 / 恢復忽略目錄）、
// 隱藏管理（卡片上的眼睛按鈕），以及本地 / Navidrome 列表右上角的匯入與重新整理。toggle-hidden 與三個根上的動作
// 網格用卡片 / 目錄樹上的按鈕做，不經命令面板（GridMap 沒有焦點那一項，目錄 surface 不釋出它們）。
// 這份宣告經宿主傳到 GridMap：目錄 surface 釋出的命令 = core 判定 ∩ 這裡的宣告（與 TUI 的目錄同一條規則）。
const GRID_HOME_ACTIONS: readonly LibraryHomeActionId[] = [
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
];

// 賬戶：切換確認框（GridAccountSurface）；登入（二維碼或瀏覽器、QQ 兩步選方式、重來、關閉、失敗詳情與診斷、本地服務
// 重啟）在共用的登入窗口裡，首頁的登入按鈕和右下角的藥丸開啟它，選平臺與登出也在窗口裡。全部 7 個動作都實現。
const GRID_ACCOUNT_ACTIONS: readonly LibraryAccountActionId[] = [
    'account-login',
    'account-login-method',
    'account-switch-confirm',
    'account-select',
    'account-logout',
    'account-login-diagnostics',
    'account-backend-restart',
];

const grid: LibrarySuiteManifest = {
    id: 'grid',
    labelKey: 'libraryTui.rendererGrid',
    surfaces: {
        home: { component: Grid3D, actions: GRID_HOME_ACTIONS },
        collection: {
            component: GridCollectionSurface,
            actions: [
                'play',
                'enqueue',
                'play-scope',
                // 資訊面板「播放全部」右邊那一格：隨機播放（命令面板的 shuffle-play-filtered）。
                'shuffle-scope',
                'enqueue-scope',
                // 速記簿：卡片封面右上角懸浮的「加入速記簿」、曲目側欄行上的一顆、資訊面板的「全部加入速記簿」。
                'collect',
                'collect-scope',
                // 卡片封面右上角懸浮的「收藏到歌單」（應用的歌單選擇器，含「我喜歡」）。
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
                'set-cover',
                'organize-song-info',
                'match-song',
                'add-to-playlist',
                'create-playlist',
                'daily-date',
                // 曲目卡片上的專輯名 / 歌手名：開啟巢狀的專輯 / 歌手頁。
                'open-album',
                'open-artist',
            ],
            extraActions: ['toggle-info-panel', 'toggle-track-list', 'toggle-edit-mode'],
        },
        artist: {
            component: GridArtistSurface,
            // 歌手頁：播放 / 入隊單曲（卡片）與熱門歌曲（「加入熱門歌曲」按鈕；播放全部只經命令面板）、篩選專輯、
            // 錯誤態與專輯分頁失敗的「重試」（重新載入 / 續頁）、編輯本地歌手實體（資訊面板），專輯卡與歌曲卡上的
            // 專輯 / 歌手鍊接，以及線上歌手左上角的「全部歌曲」（#918，壓進一層 artist_songs 集合，由上面的集合頁渲染）。
            actions: [
                'play',
                'enqueue',
                'play-scope',
                // 隨機播放熱門歌曲：與播放全部一樣只經命令面板（shuffle-top-songs）。
                'shuffle-scope',
                'enqueue-scope',
                'filter',
                'reload',
                'resume-sync',
                'edit-entity',
                'open-album',
                'open-artist',
                'open-all-songs',
            ],
        },
        account: { component: GridAccountSurface, actions: GRID_ACCOUNT_ACTIONS },
    },
    transitions: {
        Overlay: CollectionMorphOverlay,
        ...gridHostTransitions,
    },
    // 「完成」時宿主讓網格忘掉這一層的集合 / 歌手頁佈局記錄（sessionStorage）。
    layout: gridLayout,
};

export default grid;
