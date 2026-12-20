import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';
import { describeMutationResult, type MutationNoticeLabels } from './bravaisCollectionStatus';
import type { BravaisSeamNotice } from './bravaisSeamModels';

// src/library/suites/bravais/useBravaisMutationNotice.ts
// 動作結果的提示（設計稿 §10.6）：判別式在 bravais 裡翻譯，顯示在縫底的狀態行裡幾秒，不走 toast（不擋住牆）；busy 不提示。
// 也負責把變更呼叫包一層：控制器拋錯當作 failed，元件解除安裝以後回來的結果不再提示。

/** 提示在縫底停留的時長。 */
export const BRAVAIS_NOTICE_MS = 4200;

type RunOptions = { isDailyRemoval?: boolean };

export const useBravaisMutationNotice = () => {
    const { t } = useTranslation();
    const [notice, setNotice] = useState<BravaisSeamNotice | null>(null);
    const seqRef = useRef(0);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isMountedRef = useRef(true);
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    const labels = useMemo<MutationNoticeLabels>(() => ({
        limitReached: t('home.noMoreDailyRecommendations'),
        dislikeFailed: t('home.dislikeRecommendationFailed'),
        failed: t('libraryBravaisCollection.actionFailed'),
        stale: t('libraryBravaisCollection.actionStale'),
        unsupported: t('libraryBravaisCollection.actionUnsupported'),
    }), [t]);
    const labelsRef = useRef(labels);
    labelsRef.current = labels;

    const show = useCallback((text: string, tone: BravaisSeamNotice['tone']) => {
        seqRef.current += 1;
        const seq = seqRef.current;
        setNotice({ seq, text, tone });
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setNotice(current => (current?.seq === seq ? null : current));
        }, BRAVAIS_NOTICE_MS);
    }, []);

    /** 跑一個變更動作：結果判別式 → 提示；返回結果（解除安裝後返回 null）。 */
    const run = useCallback(async (action: () => Promise<LibraryMutationResult>, options: RunOptions = {}) => {
        let result: LibraryMutationResult;
        try {
            result = await action();
        } catch (error) {
            console.error('[bravais] collection action failed', error);
            result = { ok: false, reason: 'failed' };
        }
        if (!isMountedRef.current) return null;
        const described = describeMutationResult(result, labelsRef.current, options);
        if (described) show(described.text, described.tone);
        return result;
    }, [show]);

    /** 表單裡顯示的失敗原因（與提示同一句）。 */
    const describe = useCallback((result: LibraryMutationResult, options: RunOptions = {}) => (
        describeMutationResult(result, labelsRef.current, options)?.text
    ), []);

    // B8：show 也給歌手頁「加入熱門歌曲」的條數提示用（不走 toast，顯示在縫底）。
    return { notice, run, describe, show };
};
