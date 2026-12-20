import { clampReservedPerBlock, getBlockReservedMask } from '../../../components/wall/blockReservedSlots';
import { getBlockSlots, parseWallSlotKey } from '../../../components/wall/wallSlots';
import {
    DEFAULT_LIBRARY_WALL_LOOK,
    LIBRARY_WALL_LOOKS,
    MAX_LIBRARY_WALL_WINDOWS_PER_BLOCK,
    MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK,
    type LibraryWallLook,
} from '../../../utils/libraryWallLook';
import { BRAVAIS_METRICS } from './bravaisConstants';

// src/library/suites/bravais/bravaisLook.ts
// 透光（設計稿 §11）的純規則：三檔下每個 slot 是什麼（內容 / 實色空畫框 / 窗）、哪些內容磁貼「透」（全透明檔）、
// 部分透明的窗是插入的結構位（rank→slot 跳過它，k = 每塊窗數），起點磁貼不落在窗上，翻牌用的「面」的身份，
// 外觀動作的換擋。不碰 React、不碰 DOM。

/** stage 讀到的透光偏好（useLibraryWallLookStore 的兩個欄位）。 */
export type BravaisWallLook = { look: LibraryWallLook; windowsPerBlock: number };

export const SOLID_WALL_LOOK: BravaisWallLook = Object.freeze({ look: 'solid', windowsPerBlock: 0 });

/**
 * 一張磁貼是什麼：
 * - content：顯示一項（全透明檔下它同時是窗，見 isSeeThroughFace）；
 * - wall：實色空畫框（實色檔，或透明檔裡無限牆的「還沒有內容」）；
 * - window：窗——部分透明的結構位，或透明檔裡有限牆剩下的空 slot。沒有內容，不可聚焦、不可點。
 */
/** heading：探索形狀裡 section 的標題磁貼（只有字）。 */
export type BravaisTileKind = 'content' | 'wall' | 'window' | 'heading';

/** 內容要跳過的保留位數：只有部分透明檔有結構窗。 */
export const resolveReservedPerBlock = (wallLook: BravaisWallLook): number => (
    wallLook.look === 'partial' ? clampReservedPerBlock(wallLook.windowsPerBlock) : 0
);

/**
 * 沒有內容的 slot 是窗還是空畫框。`reserved` = 它是部分透明的結構位。有限牆（B7 的過濾 / 搜尋結果）剩下的空 slot
 * 在透明檔也是窗；無限牆沒有內容只會是層還沒載入到，畫成空畫框，免得載入期間整面牆透成一片。
 */
export const resolveEmptySlotKind = (
    look: LibraryWallLook,
    reserved: boolean,
    layerMode: 'infinite' | 'finite',
): 'wall' | 'window' => {
    if (reserved) return 'window';
    return look !== 'solid' && layerMode === 'finite' ? 'window' : 'wall';
};

/** 全透明檔：牆上的內容磁貼不畫封面、只留標題（也是窗）；聚焦卡（展開的那張）照常畫封面。 */
export const isSeeThroughFace = (look: LibraryWallLook, kind: BravaisTileKind, expanded: boolean) => (
    look === 'clear' && kind === 'content' && !expanded
);

/** 這張磁貼在底板上要不要挖洞（窗，或全透明檔裡透著的內容磁貼）。 */
export const isPlateHole = (kind: BravaisTileKind, seeThrough: boolean) => kind === 'window' || seeThrough;

/**
 * 一張磁貼「面」的身份：翻牌狀態機按它比較前後（換檔 / 換窗數時開或關窗的 slot 也要翻）。
 * 牆面為 null（與 B6 一致），窗是 `window`，透著的內容在條目 key 前加 `~`。
 */
export const bravaisFaceKey = (itemKey: string | null, kind: BravaisTileKind, seeThrough: boolean): string | null => {
    if (kind === 'window') return 'window';
    if (kind === 'wall' || itemKey === null) return null;
    return seeThrough ? `~${itemKey}` : itemKey;
};

/**
 * 起點 slot 不能是窗（窗沒有內容，點不到）：換擋後起點剛好成了窗時，換成同一塊裡離它最近的非窗 slot，
 * 起點那一項仍是第 1 項、仍在原處附近。
 */
export const resolveStartSlotKey = (startSlotKey: string | null, reservedPerBlock: number): string | null => {
    const address = startSlotKey ? parseWallSlotKey(startSlotKey) : null;
    if (!address || reservedPerBlock <= 0) return startSlotKey;
    const mask = getBlockReservedMask(address.column, address.row, reservedPerBlock);
    if (!mask[address.slotIndex]) return startSlotKey;
    const slots = getBlockSlots(address.column, address.row, BRAVAIS_METRICS);
    const origin = slots[address.slotIndex];
    let best: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const slot of slots) {
        if (mask[slot.slotIndex] || !origin) continue;
        const distance = (slot.centerX - origin.centerX) ** 2 + (slot.centerY - origin.centerY) ** 2;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = slot.key;
        }
    }
    return best;
};

/**
 * stage 報給宿主的遮擋：只有實色檔、且縫不是「始終透明」時完全蓋住播放頁（有任何窗或透明的縫都不算）。
 * seamClear 預設為 false（與 2026-10-09 之前一致）。
 */
export const occludesPlayerFor = (look: LibraryWallLook, seamClear = false) => look === 'solid' && !seamClear;

/** 牆或縫有沒有透出播放頁的地方（透光檔，或透明的縫）：決定根節點要不要畫牆面、要不要掛底板與交接的 veil。 */
export const opensBackdropFor = (look: LibraryWallLook, seamClear: boolean) => look !== 'solid' || seamClear;

/** 報給宿主的透出畫面（歌詞 / 模糊）：只有牆或縫透著時才可能為 true——完全實色時沒有任何地方看得到它。 */
export const backdropReportFor = (
    look: LibraryWallLook,
    seamClear: boolean,
    lyrics: boolean,
    blur: boolean,
): { lyrics: boolean; blur: boolean } => {
    const open = opensBackdropFor(look, seamClear);
    return { lyrics: open && lyrics, blur: open && blur };
};

/** 外觀動作「透光」：實色 → 部分透明 → 全透明 → 實色。 */
export const nextWallLook = (look: LibraryWallLook): LibraryWallLook => {
    const index = LIBRARY_WALL_LOOKS.indexOf(look);
    return LIBRARY_WALL_LOOKS[(index + 1) % LIBRARY_WALL_LOOKS.length] ?? DEFAULT_LIBRARY_WALL_LOOK;
};

/** 外觀動作「多開 / 少開一個窗」：只在部分透明且沒到邊界時可用，不可用時為 null。 */
export const stepWindowsPerBlock = (wallLook: BravaisWallLook, delta: 1 | -1): number | null => {
    if (wallLook.look !== 'partial') return null;
    const next = wallLook.windowsPerBlock + delta;
    return next < MIN_LIBRARY_WALL_WINDOWS_PER_BLOCK || next > MAX_LIBRARY_WALL_WINDOWS_PER_BLOCK ? null : next;
};
