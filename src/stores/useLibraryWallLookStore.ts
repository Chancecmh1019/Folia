import { create } from 'zustand';
import {
    clampLibraryWallWindowsPerBlock,
    normalizeLibraryWallLook,
    type LibraryWallLook,
} from '../utils/libraryWallLook';
import { normalizeLibraryWallSeamStyle, type LibraryWallSeamStyle } from '../utils/libraryWallSeamStyle';
import { normalizeLibraryWallSeamDirection, type LibraryWallSeamDirection } from '../utils/libraryWallSeamDirection';

// src/stores/useLibraryWallLookStore.ts
// bravais 資料庫介面的牆面偏好：「透光」檔位 look（實色 / 部分透明 / 全透明，預設實色）與部分透明時每塊的窗數
// windowsPerBlock（1–6，預設 3）；集合磁貼的疊頁邊開關 collectionStackEdges（預設開，設計稿 §7.7）；
// 集合頁張開豎的資訊條時整層傾不傾斜 collectionTilt（預設開；關掉就是集合頁的傾斜角取 0，見 bravaisTilt）；
// 資訊條（縫）的材質：始終透明 seamClear（預設開，使用者定 2026-10-09）與實色模式的預設 seamStyle（預設主題紙色，透明開著時不生效）；
// 透出的播放頁畫面（backdrop）要不要畫歌詞文字 backdropLyrics、要不要模糊 backdropBlur（都預設關，§11「牆後的畫面」）；
// 資訊條的方向 seamDirection：豎向 / 橫向（從塊的橫向縫隙裂開成橫條）/ 自動（按視口寬高比，預設）/ 自動（反向），見 utils/libraryWallSeamDirection。
// 首頁只用有限牆 homeFinite（預設關）：開著時首頁牆不再無限迴圈重複，瀏覽與管理隱藏也是以縫為中心、按 rank 排、不重複的
// 有限拼貼（過濾、批次、只看隱藏時本來就是），見 bravaisHomeProjection 的 resolveHomeWallMode；探索頁籤的版面不受它管。
// 放在 app 層而不是 suite 裡，因為設定 UI（components/modal/settings）不能 import suite；bravais 的 stage 讀這裡。
// 只在 bravais 是生效 suite 時才有介面入口（library/app/bravaisLibraryActive；介面設定的「Bravais」分組）。
//
// @note look 與 windowsPerBlock 是使用者明確決定「不進外觀配置匯入匯出」的視覺偏好（2026-10-06）。不要按
// settings-feature-integration「視覺設定必須進 buildCurrentConfig / compressConfig / decompressConfig / validKeys /
// handleImportConfig」的規則把它們補進短碼或 JSON，也不進同步的視覺設定快照。
// collectionStackEdges 沒有這樣的使用者決定，按規則進了外觀配置的匯入匯出（visualSettingsConfig、appearanceCodec 的 bse、
// 匯入確認的「資料庫牆」組）；不進同步快照（同步只覆蓋播放頁的視覺設定）。
// seamClear / seamStyle / backdropLyrics / backdropBlur / seamDirection 同樣沒有使用者例外，按規則進外觀配置匯入匯出
// （libraryWallSeamClear / libraryWallSeamStyle / libraryWallBackdropLyrics / libraryWallBackdropBlur / libraryWallSeamDirection，
// 短碼 lwsc / lwss / lwbl / lwbb / lwsd），同樣不進同步快照。
// collectionTilt 按使用者 2026-11-08 的決定不進外觀配置匯入匯出：配置碼也用於 web 版 OBS 連結，只加 OBS 頁面看得到的，
// OBS 頁面沒有資料庫牆（src/services/settingsTransfer/settingDestinations.ts 記著原因）。
//
// homeFinite 按 collectionTilt 那條同樣的決定不進外觀配置匯入匯出：它管的是首頁牆怎麼排，OBS 頁面同樣看不到這面牆。
//
// 儲存讀寫都包 try/catch：儲存不可用（隱私模式、配額滿）時本次會話照常用記憶體裡的值。
// 讀到非法檔位回預設檔，讀到越界或非數字的窗數鉗制 / 回預設（規則在 utils/libraryWallLook）。

const LIBRARY_WALL_LOOK_KEY = 'library_wall_look';
const LIBRARY_WALL_WINDOWS_PER_BLOCK_KEY = 'library_wall_windows_per_block';
const LIBRARY_WALL_STACK_EDGES_KEY = 'library_wall_stack_edges';
const LIBRARY_WALL_SEAM_CLEAR_KEY = 'library_wall_seam_clear';
const LIBRARY_WALL_SEAM_STYLE_KEY = 'library_wall_seam_style';
const LIBRARY_WALL_BACKDROP_LYRICS_KEY = 'library_wall_backdrop_lyrics';
const LIBRARY_WALL_BACKDROP_BLUR_KEY = 'library_wall_backdrop_blur';
const LIBRARY_WALL_SEAM_DIRECTION_KEY = 'library_wall_seam_direction';
const LIBRARY_WALL_COLLECTION_TILT_KEY = 'library_wall_collection_tilt';
const LIBRARY_WALL_HOME_FINITE_KEY = 'library_wall_home_finite';
const LIBRARY_WALL_HOME_WIDE_SEAM_KEY = 'library_wall_home_wide_seam';

const readStored = (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const writeStored = (key: string, value: string) => {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(key, value);
    } catch {
        // Keep the value for this session when storage is unavailable.
    }
};

const readStoredLook = (): LibraryWallLook => normalizeLibraryWallLook(readStored(LIBRARY_WALL_LOOK_KEY));
const readStoredWindowsPerBlock = (): number => clampLibraryWallWindowsPerBlock(readStored(LIBRARY_WALL_WINDOWS_PER_BLOCK_KEY));
/** 預設開；只認 'false' 為關（讀不到、非法值都按預設）。 */
const readStoredStackEdges = (): boolean => readStored(LIBRARY_WALL_STACK_EDGES_KEY) !== 'false';
/** 預設關的開關：只認 'true' 為開。 */
const readStoredFlag = (key: string): boolean => readStored(key) === 'true';
/** 資訊條始終透明：預設開（使用者定，2026-10-09）；只認 'false' 為關。 */
const readStoredSeamClear = (): boolean => readStored(LIBRARY_WALL_SEAM_CLEAR_KEY) !== 'false';
const readStoredSeamStyle = (): LibraryWallSeamStyle => normalizeLibraryWallSeamStyle(readStored(LIBRARY_WALL_SEAM_STYLE_KEY));

const readAll = () => ({
    look: readStoredLook(),
    windowsPerBlock: readStoredWindowsPerBlock(),
    collectionStackEdges: readStoredStackEdges(),
    seamClear: readStoredSeamClear(),
    seamStyle: readStoredSeamStyle(),
    backdropLyrics: readStoredFlag(LIBRARY_WALL_BACKDROP_LYRICS_KEY),
    backdropBlur: readStoredFlag(LIBRARY_WALL_BACKDROP_BLUR_KEY),
    seamDirection: normalizeLibraryWallSeamDirection(readStored(LIBRARY_WALL_SEAM_DIRECTION_KEY)),
    /** 預設開；只認 'false' 為關。 */
    collectionTilt: readStored(LIBRARY_WALL_COLLECTION_TILT_KEY) !== 'false',
    /** 預設關；只認 'true' 為開。 */
    homeFinite: readStoredFlag(LIBRARY_WALL_HOME_FINITE_KEY),
    /** 默认开；只认 'false' 为关。 */
    homeWideSeam: readStored(LIBRARY_WALL_HOME_WIDE_SEAM_KEY) !== 'false',
});

export type LibraryWallLookState = {
    look: LibraryWallLook;
    /** 部分透明時每塊（12 個 slot）開幾個窗；檔位不是部分透明時保留原值，切回來照舊。 */
    windowsPerBlock: number;
    /** 集合磁貼（專輯 / 歌單 / 資料夾 / 每日推薦）右下邊緣的疊頁邊；關掉時集合就是普通海報（曲目數仍在標籤裡）。 */
    collectionStackEdges: boolean;
    /**
     * 資訊條始終透明：縫（首頁窄縫 / 書脊、集合與歌手頁的資訊條、面板）不畫實色紙，透出後面的 visualizer。
     * 開著時實色牆也不算完全遮擋（visualizer 不解除安裝），seamStyle 不生效。
     */
    seamClear: boolean;
    /** 資訊條實色模式的預設（seamClear 開著時不生效，值保留）。 */
    seamStyle: LibraryWallSeamStyle;
    /** 透出的 visualizer（窗、透明的縫）畫不畫歌詞文字；隻影響首頁牆後面，播放頁照常。 */
    backdropLyrics: boolean;
    /** 透出的 visualizer 加模糊（visualizer 那一層的 CSS filter，只在有透出時生效）。 */
    backdropBlur: boolean;
    /**
     * 資訊條的方向：橫向時首頁窄縫 / 書脊與集合、歌手頁的資訊條 / 書脊從塊的橫向縫隙裂開，牆上下分開（列表面板、表單與
     * 歌手 / 專輯海報仍是豎的開口）；自動時豎著的螢幕用橫向。
     */
    seamDirection: LibraryWallSeamDirection;
    /** 集合頁（歌單、專輯與不畫海報的歌手頁）張開豎的資訊條時整層傾斜；關掉時集合頁端正（海報頁照舊傾斜）。 */
    collectionTilt: boolean;
    /** 首頁只用有限牆：開著時首頁牆一直是以縫為中心、不重複的有限拼貼（拖到盡頭停住），關掉是平常的無限拼貼。 */
    homeFinite: boolean;
    /** 首页宽信息条：开着时宽视口下首页的竖缝是书背 + 目录页的宽版；关掉后始终是窄缝。 */
    homeWideSeam: boolean;
    /** 非法值回默认档后再写入。 */
    setLook: (look: LibraryWallLook) => void;
    /** 先鉗到 1–6 再寫入。 */
    setWindowsPerBlock: (windowsPerBlock: number) => void;
    setCollectionStackEdges: (enabled: boolean) => void;
    setSeamClear: (enabled: boolean) => void;
    /** 非法值回預設（主題紙色）後再寫入。 */
    setSeamStyle: (style: LibraryWallSeamStyle) => void;
    setBackdropLyrics: (enabled: boolean) => void;
    setBackdropBlur: (enabled: boolean) => void;
    /** 非法值回預設（自動）後再寫入。 */
    setSeamDirection: (direction: LibraryWallSeamDirection) => void;
    setCollectionTilt: (enabled: boolean) => void;
    setHomeFinite: (enabled: boolean) => void;
    setHomeWideSeam: (enabled: boolean) => void;
    /** 从存储重新读一遍（存储被别处改写、或测试模拟重启时用）。 */
    hydrate: () => void;
};

const writeFlag = (key: string, enabled: boolean): boolean => {
    const value = Boolean(enabled);
    writeStored(key, String(value));
    return value;
};

export const useLibraryWallLookStore = create<LibraryWallLookState>(set => ({
    ...readAll(),
    setLook: (look) => {
        const normalized = normalizeLibraryWallLook(look);
        writeStored(LIBRARY_WALL_LOOK_KEY, normalized);
        set({ look: normalized });
    },
    setWindowsPerBlock: (windowsPerBlock) => {
        const clamped = clampLibraryWallWindowsPerBlock(windowsPerBlock);
        writeStored(LIBRARY_WALL_WINDOWS_PER_BLOCK_KEY, String(clamped));
        set({ windowsPerBlock: clamped });
    },
    setCollectionStackEdges: (enabled) => {
        const value = Boolean(enabled);
        writeStored(LIBRARY_WALL_STACK_EDGES_KEY, String(value));
        set({ collectionStackEdges: value });
    },
    setSeamClear: enabled => set({ seamClear: writeFlag(LIBRARY_WALL_SEAM_CLEAR_KEY, enabled) }),
    setSeamStyle: (style) => {
        const normalized = normalizeLibraryWallSeamStyle(style);
        writeStored(LIBRARY_WALL_SEAM_STYLE_KEY, normalized);
        set({ seamStyle: normalized });
    },
    setBackdropLyrics: enabled => set({ backdropLyrics: writeFlag(LIBRARY_WALL_BACKDROP_LYRICS_KEY, enabled) }),
    setBackdropBlur: enabled => set({ backdropBlur: writeFlag(LIBRARY_WALL_BACKDROP_BLUR_KEY, enabled) }),
    setSeamDirection: (direction) => {
        const normalized = normalizeLibraryWallSeamDirection(direction);
        writeStored(LIBRARY_WALL_SEAM_DIRECTION_KEY, normalized);
        set({ seamDirection: normalized });
    },
    setCollectionTilt: enabled => set({ collectionTilt: writeFlag(LIBRARY_WALL_COLLECTION_TILT_KEY, enabled) }),
    setHomeFinite: enabled => set({ homeFinite: writeFlag(LIBRARY_WALL_HOME_FINITE_KEY, enabled) }),
    setHomeWideSeam: enabled => set({ homeWideSeam: writeFlag(LIBRARY_WALL_HOME_WIDE_SEAM_KEY, enabled) }),
    hydrate: () => set(readAll()),
}));
