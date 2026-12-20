import type { LibrarySuiteTransitions } from '../../../core/suite/suite.contract';
import { planForOpening, useCollectionMorphStore } from './collectionMorphStore';
import { cardOf, probeCentredCard } from './morphProbes';
import { gridBackdrop } from './gridBackdrop';

// src/library/suites/grid/transitions/gridHostTransitions.ts
// 網格交給集合宿主的轉場鉤子（移形換影）：壓棧前給新網格提交入場計劃，返回前量好正在離開的那一頁中間的卡片、
// 武裝飛回去的那一趟，切換 suite 時丟掉沒用掉的計劃。邏輯原樣來自 GridViewOverlayHost 的
// handlePushCollection / handleBackCollection 與 switchLibraryRenderer；宿主只在網格渲染當前集合層、
// 且沒關閉動態效果時呼叫（見 core/suite/suite.contract 的 LibrarySuiteTransitions）。
// 從首頁開啟的那一頁不經過這裡：它的計劃隨點選的採集一起提交（CollectionMorphOverlay）。

export const gridHostTransitions: Omit<LibrarySuiteTransitions, 'Overlay'> = {
    backdrop: gridBackdrop,
    beforePush: ({ depth, origin }) => {
        // Nested open (album/artist inside a playlist): the incoming grid's cards
        // cascade in, matching every other grid entrance, and the clicked card's
        // cover flies to it where a card was clicked. A page reads its entrance at its
        // first render: the plan is committed here, before the navigation, for the
        // depth the page will stand at.
        if (depth >= 1) {
            useCollectionMorphStore.getState().commitPlan(origin === 'home' ? planForOpening() : { kind: 'cascade' }, depth + 1);
        }
    },
    beforeBack: ({ depth, origin }) => {
        // Arm the flight back before the view flips: the card at the middle of the
        // page being left is measured while the page is still there.
        // - top-level back (stack depth 1) → it flies onto the card the collection
        //   was opened from;
        // - nested back (album → playlist) → the page before comes back centred on
        //   the card that was clicked, behind a stand-in the card lands on.
        const morphStore = useCollectionMorphStore.getState();
        const centred = probeCentredCard();
        if (!centred) return;
        const from = cardOf(centred);
        if (depth <= 1 && origin === 'home' && morphStore.lastHome) {
            morphStore.armExit(from);
        } else if (depth > 1) {
            morphStore.armNestedExit(from);
        }
    },
    // 切換 suite 時清掉還沒用掉的轉場計劃（它是給網格入場準備的）。
    reset: () => useCollectionMorphStore.getState().clear(),
};
