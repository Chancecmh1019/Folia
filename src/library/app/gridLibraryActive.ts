import type { LibrarySuiteId } from '../core/suite/suite.contract';
import { getActiveLibrarySuiteId, useActiveLibrarySuiteId } from './librarySuiteChoice';

// src/library/app/gridLibraryActive.ts
// 「當前是網格（經典）」的唯一判斷：只有網格介面讀的設定（首頁卡片樣式、記住首頁卡片位置、網格卡片一組、
// 海報牆按鈕的滑動去向）在設定頁裡顯不顯示、對應命令與思索章節的 isAvailable，都用這裡。與 bravaisLibraryActive
// 同一個口徑：比較的是**生效** suite，不是 store 原值。只認 id 字串，不 import suite 本身。

export const GRID_LIBRARY_SUITE_ID: LibrarySuiteId = 'grid';

/** 這個生效 suite id 是不是網格（純規則）。 */
export const isGridLibrarySuite = (activeSuiteId: string): boolean => activeSuiteId === GRID_LIBRARY_SUITE_ID;

/** 此刻生效的 suite 是不是網格（非響應式，設定搜尋、命令面板與思索用）。 */
export const isGridLibraryActive = (): boolean => isGridLibrarySuite(getActiveLibrarySuiteId());

/** 生效的 suite 是不是網格（響應式，設定頁用）。 */
export const useIsGridLibraryActive = (): boolean => isGridLibrarySuite(useActiveLibrarySuiteId());
