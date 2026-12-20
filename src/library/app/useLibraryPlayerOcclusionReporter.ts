import { useCallback, useEffect, useMemo } from 'react';
import {
    useLibraryPlayerOcclusionStore,
    type LibraryPlayerBackdrop,
    type LibraryPlayerOcclusionOwner,
} from '../../stores/useLibraryPlayerOcclusionStore';

// src/library/app/useLibraryPlayerOcclusionReporter.ts
// stage 掛載位與遮擋 store 之間的接線（B6b）：給掛著的 stage 一個 reportPlayerOcclusion，並負責復位——
// 掛載位解除安裝（離開首頁約 350ms 後 Home 返回 null）、換 suite、生效 suite 沒有 stage 時，登記隨之登出，
// 生效值回到 false。stage 不需要、也不應該自己在解除安裝時報 false。
// 透出畫面的報告（reportPlayerBackdrop：歌詞文字、模糊）走同一個持有者，復位規則相同。

/**
 * 按掛著的 stage 所屬 suite 登記一個持有者，返回給 stage 的兩個報告函式（同一 suite 內引用穩定）。
 * stageSuiteId 為 null（沒有 stage）時不登記，返回的函式什麼也不做。
 */
export const useLibraryPlayerOcclusionReporter = (stageSuiteId: string | null) => {
    // 每次掛載 / 換 suite 一個新身份：舊 stage 晚到的報告對不上新身份，不會生效。
    const owner = useMemo<LibraryPlayerOcclusionOwner | null>(
        () => (stageSuiteId === null ? null : { suiteId: stageSuiteId }),
        [stageSuiteId],
    );

    useEffect(() => {
        if (!owner) return undefined;
        const { mount, release } = useLibraryPlayerOcclusionStore.getState();
        mount(owner);
        return () => release(owner);
    }, [owner]);

    const reportPlayerOcclusion = useCallback((occludes: boolean) => {
        if (!owner) return;
        useLibraryPlayerOcclusionStore.getState().report(owner, occludes);
    }, [owner]);
    const reportPlayerBackdrop = useCallback((backdrop: LibraryPlayerBackdrop) => {
        if (!owner) return;
        useLibraryPlayerOcclusionStore.getState().reportBackdrop(owner, backdrop);
    }, [owner]);
    return { reportPlayerOcclusion, reportPlayerBackdrop };
};
