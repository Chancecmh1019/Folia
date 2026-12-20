import { parseWallSlotKey } from '../../../components/wall/wallSlots';
import { BRAVAIS_LAYOUT_STORAGE_PREFIX } from './entry';
import { BRAVAIS_BLOCK_SHAPE, EXPLORE_BLOCK_SIZE, nearestShapeBoundaryX, nearestShapeBoundaryY, type BravaisWallShape } from './bravaisWallShape';

// src/library/suites/bravais/bravaisLayoutMemory.ts
// 每一層的佈局記憶（設計稿 §10.8）：相機（檢視中心）、縫的錨點（塊邊界的世界 x；橫的縫是塊行邊界的世界 y）、無限拼貼的起點 slot、
// 鍵盤焦點所在的 slot。放 sessionStorage 而不是元件狀態：離開首頁約 350ms 後 stage 解除安裝（B1），回來時按層恢復。
// 鍵字首定義在 entry.ts（manifest 的 layout.forget 就在那裡按會話鍵刪掉，entry 不能靜態 import 本模組）。
// 每次都直接讀寫 sessionStorage，不在記憶體裡另存一份：forget 只刪儲存，不會留下一份過期的快取。
// 記憶帶著記下時牆的形狀種類（首頁各頁籤共用一份記憶，塊與探索的錨點、slot 鍵不通用）：用的時候先搬到要用的
// 形狀上（fitBravaisLayoutToShape）。

export type BravaisLayoutRecord = {
    /** 檢視中心（縫基準線下的世界點）。 */
    center: { x: number; y: number } | null;
    /** 縫的錨點（塊邊界的世界 x）。 */
    anchorX: number | null;
    /** 橫的縫的錨點（塊行邊界的世界 y）；與 anchorX 至多一個不是 null，舊記錄裡沒有這一項。 */
    anchorY?: number | null;
    /** 無限拼貼的起點 slot（顯示第 1 項的那個）。 */
    startSlotKey: string | null;
    /** 離開時鍵盤焦點所在的 slot（返回時焦點回到當初被點的那張）。 */
    focusSlotKey: string | null;
    /** 記下時牆的形狀種類（錨點、起點與焦點 slot 是按它說的）；預設是塊。 */
    shapeKind?: BravaisWallShape['kind'];
};

export const EMPTY_BRAVAIS_LAYOUT: BravaisLayoutRecord = {
    center: null,
    anchorX: null,
    startSlotKey: null,
    focusSlotKey: null,
};

const storage = (): Storage | null => {
    try {
        return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    } catch {
        return null;
    }
};

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const asString = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** 解析一份記錄；任何欄位壞了就當沒有（不讓一份髒資料把相機扔到無窮遠）。 */
export const parseBravaisLayoutRecord = (raw: string | null): BravaisLayoutRecord | null => {
    if (!raw) return null;
    try {
        const value = JSON.parse(raw) as Record<string, unknown>;
        if (!value || typeof value !== 'object') return null;
        const center = value.center as { x?: unknown; y?: unknown } | null | undefined;
        return {
            center: center && isFiniteNumber(center.x) && isFiniteNumber(center.y) ? { x: center.x, y: center.y } : null,
            anchorX: isFiniteNumber(value.anchorX) ? value.anchorX : null,
            ...(isFiniteNumber(value.anchorY) ? { anchorY: value.anchorY } : {}),
            startSlotKey: asString(value.startSlotKey),
            focusSlotKey: asString(value.focusSlotKey),
            shapeKind: value.shapeKind === 'explore' ? 'explore' : undefined,
        };
    } catch {
        return null;
    }
};

/**
 * 一份記憶搬到要用的形狀上：錨點落到這個形狀最近的塊邊界上；種類不同時起點換成它所在塊的中心在這個形狀上的
 * 起點（與換形狀時搬起點同一個做法），焦點 slot 丟掉（那個鍵在這裡是另一處，焦點改按會話的條目放）。
 */
export const fitBravaisLayoutToShape = (record: BravaisLayoutRecord, shape: BravaisWallShape): BravaisLayoutRecord => {
    const anchorX = record.anchorX === null ? null : nearestShapeBoundaryX(shape, record.anchorX);
    const anchorY = record.anchorY === undefined || record.anchorY === null ? record.anchorY : nearestShapeBoundaryY(shape, record.anchorY);
    const kind = record.shapeKind ?? 'blocks';
    if (kind === shape.kind) return { ...record, anchorX, ...(anchorY !== undefined ? { anchorY } : {}), shapeKind: kind };
    const size = kind === 'explore' ? EXPLORE_BLOCK_SIZE : BRAVAIS_BLOCK_SHAPE.blockSize;
    const address = record.startSlotKey ? parseWallSlotKey(record.startSlotKey) : null;
    const startSlotKey = address
        ? shape.startKeyAt({ x: (address.column + 0.5) * size.width, y: (address.row + 0.5) * size.height })
        : null;
    return { ...record, anchorX, ...(anchorY !== undefined ? { anchorY } : {}), startSlotKey, focusSlotKey: null, shapeKind: shape.kind };
};

export const readBravaisLayout = (sessionKey: string): BravaisLayoutRecord | null => (
    parseBravaisLayoutRecord(storage()?.getItem(BRAVAIS_LAYOUT_STORAGE_PREFIX + sessionKey) ?? null)
);

export const writeBravaisLayout = (sessionKey: string, record: BravaisLayoutRecord) => {
    try {
        storage()?.setItem(BRAVAIS_LAYOUT_STORAGE_PREFIX + sessionKey, JSON.stringify(record));
    } catch {
        // 配額滿了或被停用：佈局記憶只是錦上添花。
    }
};
