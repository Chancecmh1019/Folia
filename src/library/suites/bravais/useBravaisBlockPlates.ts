import { useMemo, useRef } from 'react';
import type { WallSlot } from '../../../components/wall/wallSlots';
import type { BravaisDisplay } from './bravaisDisplay';
import {
    buildPlateBlock,
    collectMountedBlocks,
    EMPTY_PLATE_BLOCKS,
    isAboveAnchor,
    isLeftOfAnchor,
    isSamePlateBlock,
    type PlateBlock,
    type PlateBlockSet,
    type PlateRect,
} from './bravaisBlockPlate';

// src/library/suites/bravais/useBravaisBlockPlates.ts
// 透光檔的實色底板（設計稿 §11）：每個已掛載的塊一張 SVG（bravaisBlockPlate），由 BravaisWall 畫進各自那一半的
// 世界層、磁貼之下，隨相機平移——拖動、縫開合都不寫底板。
// - 已掛載的塊跟著裁剪走：新進來的塊各畫一次，離開的解除安裝；已掛的塊只在它的洞變了時重畫（同一塊的輸入沒變就沿用
//   上一份，不重算；重算出來路徑沒變也沿用上一份，BravaisBlockPlates 裡每塊的 memo 不重渲染）。
// - 聚焦卡讓位（展開、換卡、收起 / 換塊時的歸位）期間，受影響的塊由 useBravaisReflowDriver 與磁貼同一幀逐幀重畫；
//   這裡只給落定的路徑。
// - 實色檔不掛（stage 根節點畫牆面）。
// - 橫的縫（anchorY）：塊按行分上下兩半（left 是上半），縫邊上那一行的底板止於 / 鋪到縫的邊沿。

type CachedBlock = {
    display: BravaisDisplay;
    expandedSlotKey: string | null;
    reflow: ReadonlyMap<string, PlateRect>;
    anchorX: number | null;
    anchorY: number | null;
    block: PlateBlock;
};

export const useBravaisBlockPlates = ({
    enabled,
    slots,
    display,
    expandedSlotKey,
    reflow,
    anchorX,
    anchorY = null,
}: {
    /** 透明檔才掛底板。 */
    enabled: boolean;
    slots: readonly WallSlot[];
    display: BravaisDisplay | null;
    expandedSlotKey: string | null;
    reflow: ReadonlyMap<string, PlateRect>;
    anchorX: number | null;
    anchorY?: number | null;
}): PlateBlockSet => {
    const cacheRef = useRef(new Map<string, CachedBlock>());

    const plates = useMemo<PlateBlockSet>(() => {
        const previous = cacheRef.current;
        if (!enabled || !display) {
            cacheRef.current = new Map();
            return EMPTY_PLATE_BLOCKS;
        }
        const next = new Map<string, CachedBlock>();
        const left: PlateBlock[] = [];
        const right: PlateBlock[] = [];
        for (const [key, { column, row }] of collectMountedBlocks(slots)) {
            const cached = previous.get(key);
            let block: PlateBlock;
            if (cached && cached.display === display && cached.expandedSlotKey === expandedSlotKey
                && cached.reflow === reflow && cached.anchorX === anchorX && cached.anchorY === anchorY) {
                block = cached.block;
            } else {
                const fresh = buildPlateBlock(column, row, display, expandedSlotKey, reflow, anchorX, anchorY);
                block = cached && isSamePlateBlock(cached.block, fresh) ? cached.block : fresh;
            }
            next.set(key, { display, expandedSlotKey, reflow, anchorX, anchorY, block });
            const before = anchorY !== null
                ? isAboveAnchor(row, anchorY, display.shape.blockSize)
                : isLeftOfAnchor(column, anchorX, display.shape.blockSize);
            (before ? left : right).push(block);
        }
        cacheRef.current = next;
        return { left, right };
    }, [anchorX, anchorY, display, enabled, expandedSlotKey, reflow, slots]);

    return plates;
};
