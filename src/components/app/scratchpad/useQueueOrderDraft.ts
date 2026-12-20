import { useEffect, useMemo, useRef, useState } from 'react';
import type { SongResult } from '../../../types';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { rebaseOrder } from './queueOrder';

// src/components/app/scratchpad/useQueueOrderDraft.ts
// 速記簿「播放佇列」展開視圖裡拖動排序的草稿：鬆手只改這裡的順序（介面馬上按它畫），等使用者停手一會兒
// （QUEUE_SETTLE_MS 之內沒再拖）才一次寫進播放佇列。佇列一變，Lattice 等訂閱佇列的畫面就要重排一遍；連著拖幾下
// 只提交一次，免得它們跟著每一下重渲染。
// - 又開始拖（hold）時計時停下，鬆手（place）再重新計時；拖了又沒放下（放回原處、Esc、取消）時 resume 接著計時；
// - 草稿記著它是從哪一份佇列改出來的（base）。佇列換了一份時：按播放鍵還是同一串（開播一首都會把正在播的那首換成
//   新物件，順序沒變）就把草稿接到新的那份上（rebaseOrder）；順序真的變了（入隊、移除、換歌單）就放棄草稿，不蓋掉
//   別人的改動，介面隨即換回真實的佇列；
// - flush 立刻提交（點歌之前、離開這一頁時）；解除安裝時也 flush。批次操作在草稿順序上算好、自己一次寫進佇列，
//   之前先 discard 掉草稿（不然算完的佇列與草稿出發時按播放鍵同一串時，草稿會接上，到點又把批次操作蓋掉）。
// 計時與接續的規則在不依賴 React 的 createQueueOrderDraft 裡（單測直接測），hook 只把它接到 store 與元件上。

/** 停手多久才提交（ms）。 */
export const QUEUE_SETTLE_MS = 700;

export type QueueDraft = { base: SongResult[]; order: SongResult[] };

type QueueOrderDraftDeps = {
    /** 此刻的播放佇列。 */
    readQueue: () => SongResult[];
    commit: (order: SongResult[]) => void;
    /** 草稿變了（含清掉）。 */
    onChange: (draft: QueueDraft | null) => void;
    settleMs?: number;
};

const keyOf = (song: SongResult) => getPlaybackSongKey(song);

/** 草稿的狀態機：放下、停表、跟上佇列、提交。 */
export const createQueueOrderDraft = ({ readQueue, commit, onChange, settleMs = QUEUE_SETTLE_MS }: QueueOrderDraftDeps) => {
    let draft: QueueDraft | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const set = (next: QueueDraft | null) => {
        draft = next;
        onChange(next);
    };
    const stopTimer = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };

    /** 草稿跟上這一份佇列：接得上就接，接不上就放棄。返回跟上之後的草稿。 */
    const sync = (queue: SongResult[]): QueueDraft | null => {
        if (!draft || draft.base === queue) return draft;
        const order = rebaseOrder(draft.base, draft.order, queue, keyOf);
        if (order) {
            set({ base: queue, order });
        } else {
            console.info('[Scratchpad] queue changed elsewhere, dropping the reorder draft');
            stopTimer();
            set(null);
        }
        return draft;
    };

    const flush = () => {
        stopTimer();
        const current = sync(readQueue());
        if (!current) return;
        set(null);
        console.info('[Scratchpad] commit queue reorder', { length: current.order.length });
        commit(current.order);
    };

    /** 鬆手：換成這個順序（它是從眼下的草稿或佇列改出來的），重新計時。 */
    const place = (order: SongResult[]) => {
        const queue = readQueue();
        const from = draft?.base ?? queue;
        const rebased = rebaseOrder(from, order, queue, keyOf);
        if (!rebased) {
            console.info('[Scratchpad] queue changed during the drag, dropping it');
            stopTimer();
            set(null);
            return;
        }
        set({ base: queue, order: rebased });
        stopTimer();
        timer = setTimeout(flush, settleMs);
    };

    /** 拖動結束了卻沒放下：有草稿又沒在計時的話，接著計時。 */
    const resume = () => {
        if (draft && timer === null) timer = setTimeout(flush, settleMs);
    };

    /** 放棄草稿，不提交。 */
    const discard = () => {
        stopTimer();
        if (draft) set(null);
    };

    return {
        place,
        hold: stopTimer,
        resume,
        discard,
        flush,
        sync,
        get draft() {
            return draft;
        },
    };
};

export type QueueOrderDraft = {
    /** 介面上畫的順序：有草稿時是草稿，否則是真實的佇列。 */
    order: SongResult[];
    /** 有還沒提交的草稿。 */
    isPending: boolean;
    /** 鬆手：換成這個順序，重新開始計時。 */
    place: (order: SongResult[]) => void;
    /** 又按下開始拖：計時先停。 */
    hold: () => void;
    /** 拖動結束了卻沒放下：接著計時。 */
    resume: () => void;
    /** 放棄草稿，不提交（批次操作自己寫進佇列之前）。 */
    discard: () => void;
    /** 立刻提交（沒有草稿時什麼都不做）。 */
    flush: () => void;
};

export const useQueueOrderDraft = (
    playQueue: SongResult[],
    commit: (order: SongResult[]) => void,
): QueueOrderDraft => {
    const [draft, setDraft] = useState<QueueDraft | null>(null);
    const commitRef = useRef(commit);
    commitRef.current = commit;
    const [controller] = useState(() => createQueueOrderDraft({
        readQueue: () => usePlaybackStore.getState().playQueue,
        commit: order => commitRef.current(order),
        onChange: setDraft,
    }));

    // 佇列換了一份：草稿接上或作廢（提交之後佇列也會變，那時草稿已經清掉了）。
    useEffect(() => {
        controller.sync(playQueue);
    }, [controller, playQueue]);

    // 離開這一頁、收起抽屜：還沒提交的草稿這就提交。
    useEffect(() => () => controller.flush(), [controller]);

    // 佇列剛換、effect 還沒跑的這一次渲染：先按接得上的樣子畫，接不上就畫真實的佇列。
    const order = useMemo(() => {
        if (!draft) return playQueue;
        if (draft.base === playQueue) return draft.order;
        return rebaseOrder(draft.base, draft.order, playQueue, keyOf) ?? playQueue;
    }, [draft, playQueue]);

    return {
        order,
        isPending: draft !== null,
        place: controller.place,
        hold: controller.hold,
        resume: controller.resume,
        discard: controller.discard,
        flush: controller.flush,
    };
};
