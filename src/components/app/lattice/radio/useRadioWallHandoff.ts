import { useEffect, type RefObject } from 'react';
import { rectCenter } from '../../../wall/wallHandoff';
import { resolveWallHandoffRole, useWallHandoffStore } from '../../../../stores/useWallHandoffStore';

// src/components/app/lattice/radio/useRadioWallHandoff.ts
// 電臺牆在資料庫牆 ↔ Lattice 翻牌交接裡的一半（協議見 stores/useWallHandoffStore）。電臺牆只有一行卡，不跟著
// 資料庫牆的格子一張張翻：進來時等資料庫牆翻出（closing 裡卡不發），開翻那一刻把這一行發出來；離開時這一行淡出。
// 波次的起點是正在播放那張卡的中心。

export const RADIO_NOW_ATTR = 'data-radio-now';

export const useRadioWallHandoff = ({
    containerRef,
    measured,
}: {
    containerRef: RefObject<HTMLDivElement | null>;
    measured: boolean;
}) => {
    const session = useWallHandoffStore(state => state.session);
    const role = resolveWallHandoffRole(session, 'lattice');
    const phase = session?.phase ?? null;
    const sessionId = session?.id ?? null;

    useEffect(() => useWallHandoffStore.getState().registerLatticePeer({
        getOrigin: () => {
            const container = containerRef.current;
            const card = container?.querySelector(`[${RADIO_NOW_ATTR}]`) ?? container;
            if (!card) return null;
            const box = card.getBoundingClientRect();
            return rectCenter({ x: box.left, y: box.top, width: box.width, height: box.height });
        },
    }), [containerRef]);

    // 進 Lattice · closing：量好尺寸就報準備好（卡在開翻時才發，不用等它們擺好）。
    useEffect(() => {
        if (role !== 'in' || phase !== 'closing' || sessionId === null || !measured) return;
        useWallHandoffStore.getState().markLatticeReady(sessionId);
    }, [measured, phase, role, sessionId]);

    return {
        /** 進來的這一段還沒開翻：這一行先不發。 */
        holdsDeal: role === 'in' && phase === 'closing',
        /** 回資料庫牆已經開翻：這一行淡出。 */
        isLeaving: role === 'out' && phase !== null && phase !== 'waiting',
    };
};
