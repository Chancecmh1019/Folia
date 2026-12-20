import { useEffect, type MutableRefObject } from 'react';
import { installBravaisTransitionHook } from './entry';
import type { BravaisDisplay } from './bravaisDisplay';
import { setBravaisPendingOrigin, useBravaisStageStore } from './bravaisStageStore';
import { useBravaisUiStore } from './bravaisUiStore';

// src/library/suites/bravais/bravaisTransitions.ts
// manifest 的 transitions 在 stage 一側的實現（B11，接線見 entry.ts 的 installBravaisTransitionHook）：
// - reset（切 suite）：丟掉還沒用掉的起點磁貼與移除的翻牌起點。它們是給切換前那次換層準備的；留著的話，之後在 bravais
//   裡第一次不經磁貼的開啟會把一張早就不相干的磁貼當起點。本模組隨 stage 的 chunk 載入時就裝上（stage 解除安裝後照樣有效）。
// - beforePush（宿主真的壓棧之前，開啟之前讀的導航上下文）：牆上點磁貼、聚焦卡的連結已經由 stage 自己記下起點；
//   沒經過牆的開啟（命令面板對焦點那一項執行 open-album / open-artist）就用此刻鍵盤焦點所在的 slot 當起點磁貼。
//   沒有焦點時清掉別的層留下的起點，新層以記憶或離縫最近的 slot 起翻。
// 不宣告 beforeBack：返回由 stage 觀察深度變化驅動（一次返回 = 一次深度變淺，只翻一次），見 useBravaisDisplay。

/** 切 suite 時丟掉的東西（宿主經 transitions.reset 呼叫，每套 suite 都會收到）。 */
export const resetBravaisTransitions = () => {
    setBravaisPendingOrigin(null);
    if (useBravaisUiStore.getState().removalOrigin) useBravaisUiStore.setState({ removalOrigin: null });
};

installBravaisTransitionHook('reset', resetBravaisTransitions);

/**
 * 宿主壓棧之前記下起點磁貼：已經有這一層記下的起點（點了磁貼）就不動；否則取鍵盤焦點所在的 slot。
 * 純邏輯（讀 / 寫 stage store），stage 用 useBravaisBeforePush 裝上。
 */
export const recordPushOrigin = (layerKey: string | null, focusedSlotKey: string | null) => {
    if (!layerKey) return;
    const pending = useBravaisStageStore.getState().pendingOrigin;
    if (pending?.fromLayerKey === layerKey) return;
    setBravaisPendingOrigin(focusedSlotKey ? { fromLayerKey: layerKey, slotKey: focusedSlotKey } : null);
};

/** stage 掛著時裝上 beforePush（解除安裝時卸下；卸下之後宿主的壓棧不記起點，回來時按記憶擺）。 */
export const useBravaisBeforePush = (
    displayRef: MutableRefObject<BravaisDisplay | null>,
    getFocusedSlotKey: () => string | null,
) => {
    useEffect(() => installBravaisTransitionHook('beforePush', () => {
        recordPushOrigin(displayRef.current?.layer.key ?? null, getFocusedSlotKey());
    }), [displayRef, getFocusedSlotKey]);
};
