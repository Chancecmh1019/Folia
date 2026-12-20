import React, { type MutableRefObject, type RefObject } from 'react';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { EMPTY_PLATE_BLOCKS, type PlateBlockSet } from './bravaisBlockPlate';
import BravaisBlockPlates from './BravaisBlockPlates';
import { resolveSlotFace, type BravaisDisplay } from './bravaisDisplay';
import { isSeeThroughFace } from './bravaisLook';
import BravaisTile, { type BravaisTileHandlers, type BravaisTileRect } from './BravaisTile';
import { BRAVAIS_BLOCK_SHAPE } from './bravaisWallShape';

// src/library/suites/bravais/BravaisWall.tsx
// 牆的兩半：縫錨點左邊的 slot 進左邊的世界層，右邊的進右邊的（縫只開在塊邊界上，沒有 slot 跨過它）。兩個世界層的
// transform 由 stage 每幀直接寫（bravaisFrame），這裡只在裁剪範圍、顯示的層、聚焦 / 焦點變化時渲染。
// 透光檔（B12b）：每一半先畫各自塊的實色底板（BravaisBlockPlates，在磁貼之下），底板隨世界層一起平移。
// 資訊條橫向時縫開在塊行邊界上（anchorY）：錨點上面的 slot 進 left 層（上半），下面的進 right 層（下半）。

type BravaisWallProps = {
    slots: readonly WallSlot[];
    display: BravaisDisplay | null;
    anchorX: number | null;
    /** 橫的縫的錨點（塊行邊界的世界 y）；與 anchorX 至多一個不是 null。 */
    anchorY?: number | null;
    /** 聚焦卡所在塊的讓位矩形（slot key → 新矩形）。 */
    reflow: ReadonlyMap<string, BravaisTileRect>;
    expandedSlotKey: string | null;
    focusedSlotKey: string | null;
    /** B7：列表面板裡懸停的那一項。 */
    linkedKey?: string | null;
    pixelScale: number;
    reducedMotion: boolean;
    didDragRef: MutableRefObject<boolean>;
    handlers: BravaisTileHandlers;
    leftRef: RefObject<HTMLDivElement | null>;
    rightRef: RefObject<HTMLDivElement | null>;
    /** 透光檔的塊底板（按縫錨點分好左右）；實色檔為空。 */
    plates?: PlateBlockSet;
};

const BravaisWall: React.FC<BravaisWallProps> = ({
    slots,
    display,
    anchorX,
    anchorY = null,
    reflow,
    expandedSlotKey,
    focusedSlotKey,
    linkedKey = null,
    pixelScale,
    reducedMotion,
    didDragRef,
    handlers,
    leftRef,
    rightRef,
    plates = EMPTY_PLATE_BLOCKS,
}) => {
    const left: React.ReactNode[] = [];
    const right: React.ReactNode[] = [];
    const nowPlayingKey = display?.layer.nowPlayingKey ?? null;
    // 形狀換了，同一個 slot key 可能是另一塊矩形：磁貼按塊的矩形套重新掛載（落回），不在原地跳；矩形套沒變的塊原樣留著。
    const shape = display?.shape ?? BRAVAIS_BLOCK_SHAPE;
    for (const slot of slots) {
        const { item, kind } = resolveSlotFace(display, slot);
        const expanded = slot.key === expandedSlotKey;
        const tile = (
            <BravaisTile
                key={`${shape.blockKey(slot.column, slot.row)}:${slot.key}`}
                slotKey={slot.key}
                rect={reflow.get(slot.key) ?? slot}
                item={item}
                kind={kind}
                seeThrough={isSeeThroughFace(display?.look ?? 'solid', kind, expanded)}
                step={display?.flips.get(slot.key)}
                nowPlayingKey={nowPlayingKey}
                expanded={expanded}
                keyboardFocused={slot.key === focusedSlotKey}
                queued={expanded && Boolean(item && display?.layer.queuedKeys.has(item.key))}
                linked={Boolean(item && linkedKey !== null && item.key === linkedKey)}
                pixelScale={pixelScale}
                reducedMotion={reducedMotion}
                entrance={display?.entrance ?? null}
                didDragRef={didDragRef}
                handlers={handlers}
            />
        );
        const before = anchorY !== null ? slot.y < anchorY : anchorX !== null && slot.x < anchorX;
        (before ? left : right).push(tile);
    }
    return (
        <>
            <div ref={leftRef} className="lattice-world" data-bravais-half="left">
                <BravaisBlockPlates blocks={plates.left} />
                {left}
            </div>
            <div ref={rightRef} className="lattice-world" data-bravais-half="right">
                <BravaisBlockPlates blocks={plates.right} />
                {right}
            </div>
        </>
    );
};

export default BravaisWall;
