import type { LibrarySuiteId } from '../core/suite/suite.contract';
import { getActiveLibrarySuiteId, useActiveLibrarySuiteId } from './librarySuiteChoice';

// src/library/app/bravaisLibraryActive.ts
// 「當前是 bravais」的唯一判斷：bravais 專屬的設定（透光檔位與每塊窗數）在設定分割槽裡顯不顯示、對應命令的 isAvailable，
// 都用這裡。比較的是**生效** suite（store 裡的選擇經 registry 解析後的那套），不是 store 原值——
// 開發階段的初始選擇就是 bravais，但它不在 registry 裡時生效的是 grid，這時不該出現 bravais 的設定。
// 只認 id 字串，不 import suite 本身（suite 之外只有 registry 引用 suite）。

export const BRAVAIS_LIBRARY_SUITE_ID: LibrarySuiteId = 'bravais';

/** 這個生效 suite id 是不是 bravais（純規則）。 */
export const isBravaisLibrarySuite = (activeSuiteId: string): boolean => activeSuiteId === BRAVAIS_LIBRARY_SUITE_ID;

/** 此刻生效的 suite 是不是 bravais（非響應式，命令面板經 context 呼叫）。 */
export const isBravaisLibraryActive = (): boolean => isBravaisLibrarySuite(getActiveLibrarySuiteId());

/** 生效的 suite 是不是 bravais（響應式，設定分割槽用）。 */
export const useIsBravaisLibraryActive = (): boolean => isBravaisLibrarySuite(useActiveLibrarySuiteId());
