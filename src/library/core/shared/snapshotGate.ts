// src/library/core/shared/snapshotGate.ts
// 資源快照交給 renderer 之前的那道門：緊急更新立即提交；後臺更新（大歌單的分頁）走 transition，
// 並且在 hold() 為真時（例如正在拖拽網格）先暫存，只保留最新的一份，等 flush() 再提交。
// 不用 useSyncExternalStore：外部 store 的更新總是同步渲染，包 startTransition 也無效。
//
// 展示保持（holdPresentation / releasePresentation）：renderer 自己的動畫要求介面暫時停在當前這一幀
// （例如網格刪卡的退出動畫），資源和變更控制器照常立即提交，門把這期間到達的一切更新（緊急的也算）
// 都暫存，只留最新的一份；最後一個 token 放開時再提交。資料與動畫由此分開：誰也不用等誰。

export type GateSnapshot = { hint: 'urgent' | 'background' };
export type GateApplyMode = 'sync' | 'transition';

export type SnapshotGate<S extends GateSnapshot> = {
    /** 資源每次通知時呼叫。 */
    offer: (snapshot: S) => void;
    /** 放行暫存的後臺更新（如果有）；展示保持期間什麼都不做。 */
    flush: () => void;
    hasHeld: () => boolean;
    /** 按住展示，同一個 token 重複按住只算一次。 */
    holdPresentation: (token: string) => void;
    /** 放開一個 token；全部放開時提交暫存的最新快照。不認識的 token 忽略。 */
    releasePresentation: (token: string) => void;
    isPresentationHeld: () => boolean;
};

export const createSnapshotGate = <S extends GateSnapshot>({
    hold,
    apply,
}: {
    hold: () => boolean;
    apply: (snapshot: S, mode: GateApplyMode) => void;
}): SnapshotGate<S> => {
    let held: S | null = null;
    /** 暫存期間到過緊急更新：放行時同步提交（最新的那份已經包含它）。 */
    let heldUrgent = false;
    const presentationTokens = new Set<string>();

    const take = () => {
        const snapshot = held;
        const urgent = heldUrgent;
        held = null;
        heldUrgent = false;
        return { snapshot, urgent };
    };

    return {
        offer: (snapshot) => {
            if (presentationTokens.size > 0) {
                held = snapshot;
                heldUrgent = heldUrgent || snapshot.hint === 'urgent';
                return;
            }
            if (snapshot.hint === 'urgent') {
                // 緊急更新本身就是完整快照，暫存的舊頁一併作廢。
                take();
                apply(snapshot, 'sync');
                return;
            }
            if (hold()) {
                held = snapshot;
                return;
            }
            take();
            apply(snapshot, 'transition');
        },
        flush: () => {
            if (!held || presentationTokens.size > 0) return;
            const { snapshot, urgent } = take();
            apply(snapshot!, urgent ? 'sync' : 'transition');
        },
        hasHeld: () => held !== null,
        holdPresentation: (token) => {
            presentationTokens.add(token);
        },
        releasePresentation: (token) => {
            if (!presentationTokens.delete(token) || presentationTokens.size > 0 || !held) return;
            // 緊急更新不等拖拽（與平時一致）；只有後臺頁的話，拖拽中繼續暫存，等 flush。
            if (!heldUrgent && hold()) return;
            const { snapshot, urgent } = take();
            apply(snapshot!, urgent ? 'sync' : 'transition');
        },
        isPresentationHeld: () => presentationTokens.size > 0,
    };
};
