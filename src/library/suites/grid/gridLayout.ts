import type { LibrarySuiteLayout } from '../../core/suite/suite.contract';
import { gridViewStateStorageKey } from './shared/gridViewRestore';
import { artistGridStateStorageKey } from './artist/ArtistGridView';

// src/library/suites/grid/gridLayout.ts
// 網格的佈局記錄：集合網格（folia_gridview_state:v2:<collectionKey>）與歌手頁網格
// （folia_artist_grid_state:v2:<collectionKey>）在 sessionStorage 裡各存一份相機位置與卡片下標。
// 「完成」（任意 suite 的返回按鈕）時宿主經 manifest 的 layout.forget 讓網格丟掉這一層的兩份記錄——
// 原來寫在 GridView / ArtistGridView 的返回按鈕裡，P4.5 收到宿主（見 core/suite/suite.contract 的 LibrarySuiteLayout）。

export const gridLayout: LibrarySuiteLayout = {
    forget: (sessionKey) => {
        if (!sessionKey) return;
        try {
            sessionStorage.removeItem(gridViewStateStorageKey(sessionKey));
            sessionStorage.removeItem(artistGridStateStorageKey(sessionKey));
        } catch {
            // sessionStorage 不可用（隱私模式等）：本來也沒有記錄可忘。
        }
    },
};
