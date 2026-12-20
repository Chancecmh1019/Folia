import { useCallback, useMemo, useReducer, useRef } from 'react';
import type { SongResult } from '../../../types';
import type { DailyStyleSelection } from '../../../types/onlineMusic';
import type { CollectionMutationController, LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';
import { reduceBravaisForm, type BravaisPlaylistScope } from './bravaisFormModel';

// src/library/suites/bravais/useBravaisCollectionForms.ts
// 縫的表單態的執行端（狀態機在 bravaisFormModel）：改名提交 mutations.rename，沒改成停在表單態；刪除確認提交
// deleteCollection，成功後 onBack（整牆翻回父層）；加入歌單在選擇態裡挑一張可寫的 Navidrome 歌單（addToPlaylist），
// 「新建歌單…」在同一個表單裡展開輸入框（createPlaylist）。作用的歌由呼叫方給：聚焦卡上的那一首，或整個集合的可播放曲目。
// 每日推薦的風格選擇確認後交給 setDailyStyle（存到賬號上再換歌），沒換成就停在表單態。
// 結果的提示與失敗原因走 useBravaisMutationNotice。

type Run = (action: () => Promise<LibraryMutationResult>) => Promise<LibraryMutationResult | null>;

export const useBravaisCollectionForms = ({
    mutations,
    displayTitle,
    tracksFor,
    onBack,
    run,
    describe,
}: {
    mutations: CollectionMutationController | null;
    displayTitle: string;
    /** 加入 / 新建歌單作用的歌。 */
    tracksFor: (scope: BravaisPlaylistScope) => SongResult[];
    onBack: () => void;
    run: Run;
    describe: (result: LibraryMutationResult) => string | undefined;
}) => {
    const [state, dispatch] = useReducer(reduceBravaisForm, null);
    const latest = useRef({ state, mutations, displayTitle, tracksFor, onBack, run, describe });
    latest.current = { state, mutations, displayTitle, tracksFor, onBack, run, describe };

    const settle = useCallback((result: LibraryMutationResult | null) => {
        if (!result) return;
        dispatch({ type: 'result', result, errorText: latest.current.describe(result) });
    }, []);

    const openRename = useCallback(() => dispatch({ type: 'open-rename', initial: latest.current.displayTitle }), []);
    const openDelete = useCallback(() => dispatch({ type: 'open-delete' }), []);
    const openPick = useCallback((scope: BravaisPlaylistScope) => dispatch({ type: 'open-pick', scope }), []);
    const openDailyStyle = useCallback(() => {
        latest.current.mutations?.loadDailyStyleGroups();
        dispatch({ type: 'open-daily-style' });
    }, []);
    const startCreate = useCallback(() => dispatch({ type: 'start-create' }), []);
    const cancel = useCallback(() => dispatch({ type: 'cancel' }), []);

    /** 表單的提交：改名（輸入的名字）、刪除確認、新建歌單（輸入的名字）。 */
    const submit = useCallback(async (value: string) => {
        const { state: current, mutations: controller, tracksFor: tracksOf, run: execute } = latest.current;
        if (!current || !controller) return;
        if (current.kind === 'rename') {
            settle(await execute(() => controller.rename(value)));
            return;
        }
        if (current.kind === 'confirm-delete') {
            const result = await execute(() => controller.deleteCollection());
            settle(result);
            if (result?.ok) latest.current.onBack();
            return;
        }
        if (current.kind === 'pick-playlist' && current.creating) settle(await execute(() => controller.createPlaylist(value, tracksOf(current.scope))));
    }, [settle]);

    /** 選擇態裡挑了一張歌單。 */
    const pick = useCallback(async (playlistId: string | number) => {
        const { state: current, mutations: controller, tracksFor: tracksOf, run: execute } = latest.current;
        if (current?.kind !== 'pick-playlist' || !controller) return;
        settle(await execute(() => controller.addToPlaylist(playlistId, tracksOf(current.scope))));
    }, [settle]);

    /** 風格選擇裡確認了一組風格。 */
    const pickDailyStyle = useCallback(async (selection: DailyStyleSelection) => {
        const { state: current, mutations: controller, run: execute } = latest.current;
        if (current?.kind !== 'pick-daily-style' || !controller) return;
        settle(await execute(() => controller.setDailyStyle(selection)));
    }, [settle]);

    return useMemo(
        () => ({ state, openRename, openDelete, openPick, openDailyStyle, startCreate, cancel, submit, pick, pickDailyStyle }),
        [cancel, openDailyStyle, openDelete, openPick, openRename, pick, pickDailyStyle, startCreate, state, submit],
    );
};
