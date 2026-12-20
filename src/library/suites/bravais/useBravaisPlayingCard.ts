import { useEffect, useRef, type MutableRefObject } from 'react';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { resolveSlotItem, type BravaisDisplay } from './bravaisDisplay';
import { findDisplayItemSlot } from './bravaisItemSlots';
import {
    armBravaisPlayingCard,
    disarmBravaisPlayingCard,
    readBravaisPlayingCard,
    type BravaisPlayingCard,
} from './bravaisPlayingCard';
import { bravaisSlotFromKey } from './useBravaisInteractions';
import type { useBravaisFocus } from './useBravaisFocus';
import type { BravaisFrameState } from './useBravaisFrame';
import { seamPointOf } from './bravaisAnchor';

// src/library/suites/bravais/useBravaisPlayingCard.ts
// 實測意見回饋 fb3：從牆上播放之後，那首歌的聚焦卡保持展開；從播放頁、Lattice、別的檢視回來（stage 重新掛載）或返回到這一層時，
// 正在播放的那首也是展開的。記憶（層 key + 條目 key）在 bravaisPlayingCard（sessionStorage，跨 stage 解除安裝）。
// - 恢復：stage 掛載（first / enter）或回到一層（back / exit）之後，牆落定（翻牌 / 整牆入場放完）時，若記憶是這一層的、
//   這一層裡有正在播放的那首，就在鍵盤焦點所在的那一份（它正是那首時）或離縫最近的那一份上展開，鍵盤焦點一併落上去
//   （焦點寫回會話的 focusedEntryKey，與點開一張卡相同），相機最小平移讓它可見（focus.expand 的 reveal）。正在播放的
//   換成了同一層裡的另一首（自動切歌）時展開新的那首並改記它。這一層裡沒有正在播放的歌就不展開。push / replace
//   是新開啟的層，不恢復。資料還沒到（空層、首屏載入）時等它到了再看。
// - 失效：同一次顯示裡（沒換層）聚焦卡被收起、或換成了別的歌（使用者 Esc、點空白牆面、點開另一首），不再保持。換層時
//   stage 自己收起聚焦卡，那不算；記憶留著，返回時照樣恢復。

type BravaisFocus = ReturnType<typeof useBravaisFocus>;

/** 換層之後要看一眼要不要恢復的幾種：stage 掛載與回到一層。 */
const RESTORING_SHIFTS: ReadonlySet<string> = new Set(['first', 'enter', 'back', 'exit']);

export type BravaisPlayingCardRestore =
    | { kind: 'skip' }
    | { kind: 'wait' }
    | { kind: 'expand'; slot: WallSlot; entryKey: string };

/** 純規則：這一次顯示要不要、在哪一個 slot 上展開正在播放的那首。 */
export const resolveBravaisPlayingCardRestore = ({
    memory,
    display,
    focusedSlotKey,
    near,
}: {
    memory: BravaisPlayingCard | null;
    display: BravaisDisplay;
    focusedSlotKey: string | null;
    /** 縫的基準點（錨點 x 與檢視中心 y）：沒有合適的焦點時取離它最近的一份。 */
    near: { x: number; y: number };
}): BravaisPlayingCardRestore => {
    const { layer } = display;
    if (!memory || memory.layerKey !== layer.key) return { kind: 'skip' };
    if (layer.items.length === 0 || layer.wall?.loading) return { kind: 'wait' };
    const entryKey = layer.nowPlayingKey;
    if (!entryKey) return { kind: 'skip' };
    const focused = bravaisSlotFromKey(focusedSlotKey, display.shape);
    const slot = focused && resolveSlotItem(display, focused)?.key === entryKey
        ? focused
        : findDisplayItemSlot(display, entryKey, near);
    return slot ? { kind: 'expand', slot, entryKey } : { kind: 'skip' };
};

export const useBravaisPlayingCard = ({
    display,
    isSettling,
    focus,
    frameRef,
}: {
    display: BravaisDisplay | null;
    isSettling: boolean;
    focus: BravaisFocus;
    frameRef: MutableRefObject<BravaisFrameState>;
}) => {
    const seq = display?.shift?.seq ?? null;
    const kind = display?.shift?.kind ?? null;
    /** 等著恢復的那一次換層（序號）；處理過就清掉。 */
    const pendingSeqRef = useRef<number | null>(null);
    const { focusSlot, expand, focusedRef, expandedSlotKey } = focus;

    useEffect(() => {
        pendingSeqRef.current = seq !== null && kind !== null && RESTORING_SHIFTS.has(kind) ? seq : null;
    }, [kind, seq]);

    useEffect(() => {
        if (!display || isSettling || seq === null || pendingSeqRef.current !== seq) return;
        const memory = readBravaisPlayingCard();
        const decision = resolveBravaisPlayingCardRestore({
            memory,
            display,
            focusedSlotKey: focusedRef.current,
            near: seamPointOf(frameRef.current),
        });
        if (decision.kind === 'wait') return;
        pendingSeqRef.current = null;
        if (decision.kind !== 'expand') return;
        if (memory?.entryKey !== decision.entryKey) armBravaisPlayingCard(display.layer.key, decision.entryKey);
        focusSlot(decision.slot);
        expand(decision.slot);
    }, [display, expand, focusSlot, focusedRef, frameRef, isSettling, seq]);

    // 失效：只看同一次顯示裡聚焦卡的變化（換層那次提交裡 stage 收起聚焦卡，序號也變了，跳過）。
    const observedRef = useRef<{ seq: number | null; expanded: string | null }>({ seq, expanded: expandedSlotKey });
    const displayRef = useRef(display);
    displayRef.current = display;
    useEffect(() => {
        const observed = observedRef.current;
        observedRef.current = { seq, expanded: expandedSlotKey };
        if (observed.seq !== seq || observed.expanded === expandedSlotKey) return;
        const current = displayRef.current;
        const memory = readBravaisPlayingCard();
        if (!current || !memory || memory.layerKey !== current.layer.key) return;
        const slot = bravaisSlotFromKey(expandedSlotKey, current.shape);
        const key = slot ? resolveSlotItem(current, slot)?.key ?? null : null;
        if (key !== memory.entryKey) disarmBravaisPlayingCard();
    }, [expandedSlotKey, seq]);
};
