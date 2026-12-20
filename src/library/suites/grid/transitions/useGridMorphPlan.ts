import { useRef } from 'react';
import { useIsPresent } from 'framer-motion';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { useCollectionNavigationStore } from '../../../../stores/useCollectionNavigationStore';
import { useMorphPlanFor } from './collectionMorphStore';
import type { CollectionMorphPlan } from './morphGeometry';

// src/library/suites/grid/transitions/useGridMorphPlan.ts
// 網格集合層讀自己的入場計劃。原先由宿主訂閱轉場 store 再當 props 傳下來；R3 起這是網格專屬的輸入，
// 不進 surface 契約，由網格的 surface 元件自己讀。
// 三點與原來一致：關閉「降低動態效果」裡的移形換影時沒有計劃；計劃只給它是為之提交的那一層（導航裡第幾層，
// 見 collectionMorphStore 的 planDepth：經瀏覽器歷史退回的上一頁不是那一頁）；正在退場的那一層不再跟著 store 變
// （AnimatePresence 裡退場的子樹拿到的一直是最後一次的 props，宿主重渲染也不會更新它）。

export const useGridMorphPlan = (): CollectionMorphPlan | null => {
    const isPresent = useIsPresent();
    const morphEnabled = !useReducedMotionFor('collectionMorph');
    // The plan of the page on show, which is not every plan there is: see `planDepth`.
    const depth = useCollectionNavigationStore(state => state.snapshot?.stack.length ?? 0);
    const plan = useMorphPlanFor(depth);
    const live = morphEnabled ? plan : null;
    const frozenRef = useRef(live);
    if (isPresent) frozenRef.current = live;
    return frozenRef.current;
};
