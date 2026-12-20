import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionResource, CollectionResourceSnapshot, CollectionUpdateHint } from '../../shared/resource.contract';
import { createSnapshotGate, type SnapshotGate } from '../../shared/snapshotGate';

// src/library/core/collection/resource/useCollectionResourceState.ts
// renderer 訂閱資源快照。緊急更新直接 setState，後臺更新（大歌單分頁）放進 transition；
// holdBackground 為真時（網格拖拽中）後臺更新先暫存，flushHeld 時再提交。
// 資源物件換了（例如本地曲目變化後的新靜態資源）就在渲染期直接取新快照，不等 effect，避免閃一幀舊資料。
// holdPresentation / releasePresentation：renderer 的動畫要求介面暫時停在當前這一幀（網格刪卡的退出動畫）時，
// 這期間的一切更新（緊急的、後臺的，連同資源物件換新）都先按住，最後一個 token 放開時提交最新的那份。

type MirroredState = {
    resource: CollectionResource | null;
    snapshot: CollectionResourceSnapshot | null;
};

/** 經過門的一次通知：hint 單獨拿出來，補讀的那一份可以按緊急處理。 */
type GateOffer = { hint: CollectionUpdateHint; snapshot: CollectionResourceSnapshot };

export const useCollectionResourceState = (
    resource: CollectionResource | null,
    { holdBackground }: { holdBackground?: () => boolean } = {},
) => {
    const [state, setState] = useState<MirroredState>(() => ({ resource, snapshot: resource?.getSnapshot() ?? null }));
    // 展示保持的 token 存在這裡而不是某一個門上：資源換新時新門要接著按住。
    const presentationTokensRef = useRef<Set<string>>(new Set());
    let current = state;
    if (state.resource !== resource && presentationTokensRef.current.size === 0) {
        current = { resource, snapshot: resource?.getSnapshot() ?? null };
        setState(current);
    }

    const resourceRef = useRef(resource);
    resourceRef.current = resource;
    const holdRef = useRef(holdBackground);
    holdRef.current = holdBackground;
    const gateRef = useRef<SnapshotGate<GateOffer> | null>(null);

    useEffect(() => {
        if (!resource) return;
        const commit = (snapshot: CollectionResourceSnapshot) => setState(previous => (
            previous.resource === resource && previous.snapshot === snapshot ? previous : { resource, snapshot }
        ));
        const gate = createSnapshotGate<GateOffer>({
            hold: () => holdRef.current?.() ?? false,
            apply: ({ snapshot }, mode) => {
                if (mode === 'transition') startTransition(() => commit(snapshot));
                else commit(snapshot);
            },
        });
        presentationTokensRef.current.forEach(token => gate.holdPresentation(token));
        gateRef.current = gate;
        const unsubscribe = resource.subscribe(() => {
            const snapshot = resource.getSnapshot();
            gate.offer({ hint: snapshot.hint, snapshot });
        });
        // 渲染與訂閱之間可能已經有更新：訂閱後補讀一次。展示保持期間（例如保持中資源換了新的）經由門暫存。
        const latest = resource.getSnapshot();
        if (gate.isPresentationHeld()) gate.offer({ hint: 'urgent', snapshot: latest });
        else commit(latest);
        return () => {
            unsubscribe();
            if (gateRef.current === gate) gateRef.current = null;
        };
    }, [resource]);

    const flushHeld = useCallback(() => gateRef.current?.flush(), []);

    const holdPresentation = useCallback((token: string) => {
        presentationTokensRef.current.add(token);
        gateRef.current?.holdPresentation(token);
    }, []);

    const releasePresentation = useCallback((token: string) => {
        if (!presentationTokensRef.current.delete(token)) return;
        gateRef.current?.releasePresentation(token);
        if (presentationTokensRef.current.size > 0) return;
        // 保持期間資源換了、新資源還沒經門送來快照（或者換成了 null）：直接對齊到當前資源。
        setState(previous => {
            const latest = resourceRef.current;
            return previous.resource === latest ? previous : { resource: latest, snapshot: latest?.getSnapshot() ?? null };
        });
    }, []);

    return { snapshot: current.snapshot, flushHeld, holdPresentation, releasePresentation };
};
