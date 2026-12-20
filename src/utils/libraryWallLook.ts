// src/utils/libraryWallLook.ts
// bravais 海報牆「透光」偏好的取值規則（純函式，葉子層）：三檔 look、部分透明時每塊的窗數（1–6）、
// 窗數對應的百分比標註。store（useLibraryWallLookStore）、設定分割槽與命令面板共用這一份，免得各自再寫一遍鉗制。

/** 三檔透光：實色（與 Lattice 一致）/ 部分透明（每塊 k 個窗）/ 全透明（牆上磁貼都是窗，只顯示標題）。 */
export type LibraryWallLook = 'solid' | 'partial' | 'clear';

/** 設定分割槽與命令面板列出的順序。 */
export const LIBRARY_WALL_LOOKS: readonly LibraryWallLook[] = Object.freeze(['solid', 'partial', 'clear'] as const);

export const DEFAULT_LIBRARY_WALL_LOOK: LibraryWallLook = 'solid';

/** 一個 12×8 塊裡的 slot 數，與 `src/components/wall/blockTemplates.ts` 的 SLOTS_PER_BLOCK 相同（單測釘住）。 */
export const LIBRARY_WALL_SLOTS_PER_BLOCK = 12;

export const MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK = 1;
export const MAX_LIBRARY_WALL_WINDOWS_PER_BLOCK = 6;
export const DEFAULT_LIBRARY_WALL_WINDOWS_PER_BLOCK = 3;

/** 部分透明可選的每塊窗數：1…6。 */
export const LIBRARY_WALL_WINDOW_COUNTS: readonly number[] = Object.freeze(Array.from(
    { length: MAX_LIBRARY_WALL_WINDOWS_PER_BLOCK - MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK + 1 },
    (_, index) => MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK + index,
));

export const isLibraryWallLook = (value: unknown): value is LibraryWallLook => (
    value === 'solid' || value === 'partial' || value === 'clear'
);

/** 儲存或外部傳入的檔位：認識的原樣返回，其餘（缺失、舊值、拼錯）回預設檔。 */
export const normalizeLibraryWallLook = (value: unknown): LibraryWallLook => (
    isLibraryWallLook(value) ? value : DEFAULT_LIBRARY_WALL_LOOK
);

/**
 * 每塊窗數：數字或數字字串取整後鉗到 1–6；非數字、空串、NaN / Infinity 回預設 3。
 * 越界值鉗到邊界而不是回預設：存了 9 的人想要的是「儘量多」，給 6 比給 3 更接近。
 */
export const clampLibraryWallWindowsPerBlock = (value: unknown): number => {
    const numeric = typeof value === 'number'
        ? value
        : (typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN);
    if (!Number.isFinite(numeric)) return DEFAULT_LIBRARY_WALL_WINDOWS_PER_BLOCK;
    return Math.min(
        MAX_LIBRARY_WALL_WINDOWS_PER_BLOCK,
        Math.max(MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK, Math.round(numeric)),
    );
};

/** 窗數佔一塊的百分比（k / 12，四捨五入到整數）：1→8、3→25、6→50。只用於標註。 */
export const libraryWallWindowSharePercent = (windowsPerBlock: number): number => (
    Math.round((clampLibraryWallWindowsPerBlock(windowsPerBlock) / LIBRARY_WALL_SLOTS_PER_BLOCK) * 100)
);
