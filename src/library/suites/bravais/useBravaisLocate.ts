import { useEffect, type MutableRefObject } from 'react';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { answerLocateRequest } from '../../../components/app/playing-song-locator/playingSongLocator';
import { resolveLocateStep } from '../../../components/app/playing-song-locator/resolveLocateStep';
import { usePlayingSongLocatorStore } from '../../../stores/usePlayingSongLocatorStore';
import { findItemSlotNear, type BravaisDisplay } from './bravaisDisplay';
import { findNowPlayingKey } from './bravaisProjection';
import type { BravaisFrameState } from './useBravaisFrame';
import { seamPointOf } from './bravaisAnchor';

// src/library/suites/bravais/useBravaisLocate.ts
// bravais 在「定位正在播放」（app/playing-song-locator）裡的那一份：集合層與網格的集合頁一樣被問（同一個頁鍵，見層描述的
// locate），用同一條規則回答（resolveLocateStep）。在牆上就展開離縫最近的那一份的聚焦卡（stage 的 showSlot，與列表面板的定位同一個做法）；
// 不在就由定位器說「這裡沒有」或「列表還不全」。播放頁的「正在播放自」開啟的層等曲目到齊再答。首頁層不被問（沒有 locate）。

/** 這首歌（條目 key）在牆上離縫最近的那一份（無限拼貼上有好幾份）。 */
export const findItemSlotNearSeam = (
    display: BravaisDisplay,
    itemKey: string,
    frame: BravaisFrameState,
): WallSlot | null => findItemSlotNear(
    display,
    itemKey,
    seamPointOf(frame),
);

export const useBravaisLocate = ({
    display,
    active,
    isSettling,
    frameRef,
    showSlot,
}: {
    display: BravaisDisplay | null;
    /** stage 此刻可互動（當前層歸 bravais、沒在交接）。 */
    active: boolean;
    /** 牆還在翻牌 / 入場：落定了再找那一份。 */
    isSettling: boolean;
    frameRef: MutableRefObject<BravaisFrameState>;
    showSlot: (slot: WallSlot) => void;
}) => {
    const request = usePlayingSongLocatorStore(state => state.request);

    useEffect(() => {
        const locate = display?.layer.locate;
        if (!request || !display || !locate || !active || isSettling || request.collectionKey !== locate.pageKey) return;
        const itemKey = findNowPlayingKey(display.layer.items, request.songKey);
        const slot = itemKey ? findItemSlotNearSeam(display, itemKey, frameRef.current) : null;
        const step = resolveLocateStep({
            isHere: slot !== null,
            isFiltered: locate.isFiltered,
            waits: request.waits,
            cardsStillArriving: locate.cardsStillArriving,
            hasReadFailed: locate.hasReadFailed,
        });
        if (step.kind === 'wait') return;
        if (step.kind === 'unfilter') {
            locate.clearFilter();
            return;
        }
        if (slot) showSlot(slot);
        console.log(`[Locate] The bravais wall (${locate.pageKey}, ${display.layer.items.length} items) answered ${step.answer}`);
        answerLocateRequest(request.nonce, step.answer);
    }, [active, display, frameRef, isSettling, request, showSlot]);
};
