import { useEffect, useState } from 'react';
import type { BravaisLayer } from './bravaisLayer';
import {
    registerBravaisLayer,
    releaseBravaisLayer,
    takeBravaisLayerToken,
    type BravaisLayerSlot,
} from './bravaisStageStore';

// src/library/suites/bravais/useBravaisLayerRegistration.ts
// surface 把自己的層描述推進 stage store：掛載時拿一個 token，層描述變了就更新，解除安裝（或 present 變假：
// AnimatePresence 里正在退場）時放掉自己的登記。層描述只在資料真的變了時才換身份（surface 裡 useMemo），
// 所以這裡每次 effect 都寫一次也不會讓 stage 白渲染（applyLayerRegistration 對同一物件是 no-op）。

export const useBravaisLayerRegistration = (slot: BravaisLayerSlot, layer: BravaisLayer, present = true) => {
    const [token] = useState(takeBravaisLayerToken);

    useEffect(() => {
        if (!present) {
            releaseBravaisLayer(slot, token);
            return;
        }
        registerBravaisLayer(slot, token, layer);
    }, [layer, present, slot, token]);

    useEffect(() => () => releaseBravaisLayer(slot, token), [slot, token]);
};
