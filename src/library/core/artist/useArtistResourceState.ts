import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryArtistResource, LibraryArtistSnapshot } from './artist.contract';
import { createSnapshotGate, type SnapshotGate } from '../shared/snapshotGate';

// src/library/core/artist/useArtistResourceState.ts
// suite 訂閱歌手資源的快照：緊急更新（詳情、熱門歌曲、狀態）直接提交；專輯的後臺分頁放進 transition，
// holdBackground 為真時（網格拖拽中）先暫存，flushHeld 時再提交——與集合資源的 useCollectionResourceState
// 同一道門（core/shared/snapshotGate）。資源物件換了就在渲染期直接取新快照，不等 effect。

type MirroredState = {
    resource: LibraryArtistResource | null;
    snapshot: LibraryArtistSnapshot | null;
};

export const useArtistResourceState = (
    resource: LibraryArtistResource | null,
    { holdBackground }: { holdBackground?: () => boolean } = {},
) => {
    const [state, setState] = useState<MirroredState>(() => ({ resource, snapshot: resource?.getSnapshot() ?? null }));
    let current = state;
    if (state.resource !== resource) {
        current = { resource, snapshot: resource?.getSnapshot() ?? null };
        setState(current);
    }

    const holdRef = useRef(holdBackground);
    holdRef.current = holdBackground;
    const gateRef = useRef<SnapshotGate<LibraryArtistSnapshot> | null>(null);

    useEffect(() => {
        if (!resource) return;
        const commit = (snapshot: LibraryArtistSnapshot) => setState(previous => (
            previous.resource === resource && previous.snapshot === snapshot ? previous : { resource, snapshot }
        ));
        const gate = createSnapshotGate<LibraryArtistSnapshot>({
            hold: () => holdRef.current?.() ?? false,
            apply: (snapshot, mode) => {
                if (mode === 'transition') startTransition(() => commit(snapshot));
                else commit(snapshot);
            },
        });
        gateRef.current = gate;
        const unsubscribe = resource.subscribe(() => gate.offer(resource.getSnapshot()));
        // 渲染與訂閱之間可能已經有更新：訂閱後補讀一次。
        commit(resource.getSnapshot());
        return () => {
            unsubscribe();
            if (gateRef.current === gate) gateRef.current = null;
        };
    }, [resource]);

    const flushHeld = useCallback(() => gateRef.current?.flush(), []);

    return { snapshot: current.snapshot, flushHeld };
};
