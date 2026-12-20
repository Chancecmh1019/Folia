import { useEffect } from 'react';
import { WALL_HANDOFF_TIMING } from '../../wall/wallHandoff';
import { libraryStageHandsOffWall } from '../../../library/registry';
import { useLibrarySuiteStore } from '../../../library/core/suite/useLibrarySuiteStore';
import { useAppViewStore, type AppView } from '../../../stores/useAppViewStore';
import { resolveReducedMotion, useMotionSettingsStore } from '../../../stores/useMotionSettingsStore';
import { useWallHandoffStore } from '../../../stores/useWallHandoffStore';

// src/components/app/presentation/wallHandoffDirector.ts
// 翻牌交接的 director：在檢視切換的**同一刻**（zustand 的 subscribe 在 setState 裡同步回撥，早於 React 重渲染）決定
// 要不要開一次交接會話，這樣 App 在切到新檢視的第一次渲染裡就知道首頁層 / Lattice 要不要留著，不會先解除安裝再補救。
// - 首頁 → Lattice：首頁牆登記了 peer 且此刻能交接（bravais 的 stage 正畫著、可互動）才開；否則（grid、grid 回退的層、
//   設定彈窗蓋著）照舊。
// - Lattice → 首頁：生效 suite 的 stage 聲明瞭 stageWallHandoff、Lattice 正掛著才開；grid / TUI 照舊（Lattice 整層淡出）。
// - 交接途中檢視又切走（回到原處、去播放頁）：放棄這次交接，兩邊各自復原，不在途中再開一次。
// 播放頁 ↔ Lattice 不經過這裡。降低動態效果（Lattice 一面，或首頁牆自己的換層轉場降級）時會話是淡入淡出交叉。

const isLatticeReduced = () => resolveReducedMotion(useMotionSettingsStore.getState(), 'lattice');

/** 一次檢視切換（from → to）要不要開 / 放棄交接。 */
export const handleWallHandoffViewChange = (from: AppView, to: AppView) => {
    const store = useWallHandoffStore.getState();
    const { session } = store;
    if (session) {
        const target: AppView = session.direction === 'to-lattice' ? 'lattice' : 'home';
        if (to !== target) store.abort();
        return;
    }
    if (from === 'home' && to === 'lattice') {
        const peer = store.homePeer;
        if (!peer?.canHandoff()) return;
        store.begin({
            direction: 'to-lattice',
            mode: isLatticeReduced() || peer.reduced() ? 'fade' : 'flip',
            seeThrough: peer.seeThrough(),
            timing: WALL_HANDOFF_TIMING,
        });
        return;
    }
    if (from === 'lattice' && to === 'home') {
        if (!store.latticePeer || !libraryStageHandsOffWall(useLibrarySuiteStore.getState().suite)) return;
        store.begin({
            direction: 'from-lattice',
            mode: isLatticeReduced() ? 'fade' : 'flip',
            seeThrough: null,
            timing: WALL_HANDOFF_TIMING,
        });
    }
};

/** App 裝一次：訂閱檢視 store 的切換。 */
export const useWallHandoffDirector = () => {
    useEffect(() => {
        const unsubscribe = useAppViewStore.subscribe((state, previous) => {
            if (state.view !== previous.view) handleWallHandoffViewChange(previous.view, state.view);
        });
        return () => {
            unsubscribe();
            useWallHandoffStore.getState().abort();
        };
    }, []);
};
