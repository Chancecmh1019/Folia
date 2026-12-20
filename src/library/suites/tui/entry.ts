import React from 'react';
import type { LibraryAccountActionId } from '../../core/account/account.contract';
import type { LibrarySuiteManifest } from '../../core/suite/suite.contract';

// src/library/suites/tui/entry.ts
// 終端風格的列表 suite（開發驗證專用，預設關閉）。顯式設定 VITE_LIBRARY_TUI=true 才在開發版啟用；
// 實現首頁、集合、歌手頁與賬戶四個 surface（P4.3 起歌手頁不再回退網格，A6 起賬戶不再回退網格）。
// 生產建置裡 import.meta.env.DEV 是常量 false：元件那一行連同動態 import 一起被搖掉，不會產出 TUI 的 chunk，
// registry 也因為 available: false 把它當作不存在（浮層不出現、選不到）。
// A6 起有自己的 account surface（LibraryTuiAccount）：掃碼登入框與切換確認不再回退網格的 GridAccountSurface。

const ENABLE_TUI = import.meta.env.DEV && import.meta.env.VITE_LIBRARY_TUI === 'true';
const LibraryTuiView = ENABLE_TUI ? React.lazy(() => import('./LibraryTuiView')) : null;
const LibraryTuiHome = ENABLE_TUI ? React.lazy(() => import('./LibraryTuiHome')) : null;
const LibraryTuiArtist = ENABLE_TUI ? React.lazy(() => import('./LibraryTuiArtist')) : null;
const LibraryTuiAccount = ENABLE_TUI ? React.lazy(() => import('./LibraryTuiAccount')) : null;

// 賬戶（LibraryTuiAccount 與首頁線上頁籤的平臺列表）：全部 7 個動作都實現。
// - account-switch-confirm：方框裡的切換確認，Enter / Esc（LibraryTuiAccount）。
// - account-select / account-logout：首頁線上頁籤的平臺列表（未登入時就是頁籤內容，已登入時 F2 開啟），Enter 選平臺、
//   Delete 登出當前且已登入的平臺。
// - account-login / account-login-method / account-login-diagnostics / account-backend-restart：選未登入的平臺開啟共用的
//   登入視窗（src/components/login），選方式、失敗詳情與診斷、本地服務重啟都在窗口裡。
const TUI_ACCOUNT_ACTIONS: readonly LibraryAccountActionId[] = [
    'account-login',
    'account-login-method',
    'account-switch-confirm',
    'account-select',
    'account-logout',
    'account-login-diagnostics',
    'account-backend-restart',
];

const tui: LibrarySuiteManifest = {
    id: 'tui',
    labelKey: 'libraryTui.rendererTui',
    available: ENABLE_TUI,
    surfaces: LibraryTuiView && LibraryTuiHome && LibraryTuiArtist && LibraryTuiAccount
        ? {
            home: {
                component: LibraryTuiHome,
                // 首頁（LibraryTuiHome）：命令面板篩選目錄、Insert / Ctrl+A 批選、Ctrl+Enter 播放 / 入隊選中的，
                // 新建歌單（命令面板或行內輸入）、從曲庫刪除選中的（行內確認），焦點在匯入根 / 被忽略的資料夾上時
                // 重掃根、移除根（行內確認）、恢復忽略目錄，「管理隱藏」檢視與焦點歌單的隱藏 / 取消隱藏；
                // 本地的匯入資料夾、重新整理、匯入歌單檔案（隱藏的檔案選擇框）與 Navidrome 的重新整理。
                // 線上賬戶的平臺列表（選平臺、登出）也在首頁上，但它的動作宣告在 account surface 裡（見 TUI_ACCOUNT_ACTIONS）。
                actions: [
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
                ],
            },
            collection: {
                component: LibraryTuiView,
                // 與 LibraryTuiView 現在做得到的一致：播放 / 入隊焦點行與範圍、篩選、本地排序、重新拉取、續傳；
                // 變更動作：Delete 刪焦點條目（每日推薦是不喜歡）、狀態列的訂閱星標 / 改名 / 刪除集合 / 每日推薦日期、
                // 行上的手動匹配，來源維護（重掃、匯出、編輯實體、整理）經命令面板。行上的歌手 / 專輯名在能解析出目錄引用時
                // 是按鈕（P4.4），Alt+Enter / Alt+Shift+Enter 開啟焦點行的專輯 / 歌手（巢狀壓棧，返回時焦點回到這一行）。
                // 不宣告 add-to-playlist / create-playlist：Navidrome 加入歌單要一個歌單選擇器，TUI 還沒有，
                // 這兩個動作只在網格里出現。
                actions: [
                    'play',
                    'enqueue',
                    'play-scope',
                    'enqueue-scope',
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
                    'export-playlist',
                    'edit-entity',
                    'organize-song-info',
                    'match-song',
                    'daily-date',
                    'open-album',
                    'open-artist',
                ],
            },
            artist: {
                component: LibraryTuiArtist,
                // 歌手頁（LibraryTuiArtist）：Enter 播放焦點熱門歌曲（以可播放的熱門歌曲為佇列）、Shift+Enter 入隊，
                // Ctrl+Enter 播放全部、Ctrl+Shift+Enter 加入熱門歌曲（狀態列也有按鈕，提示報佇列實際收下的條數）；
                // 命令面板篩選專輯；狀態列的重新載入與「重試」（載入失敗從頭、專輯分頁失敗從失敗處續）；本地歌手的編輯
                // （宿主的實體對話方塊）；Enter / 雙擊開啟專輯，歌曲行上的歌手 / 專輯連結開啟巢狀的歌手頁 / 專輯。
                actions: [
                    'play',
                    'enqueue',
                    'play-scope',
                    'enqueue-scope',
                    'filter',
                    'reload',
                    'resume-sync',
                    'edit-entity',
                    'open-album',
                    'open-artist',
                ],
            },
            account: {
                component: LibraryTuiAccount,
                actions: TUI_ACCOUNT_ACTIONS,
            },
        }
        : {},
};

export default tui;
