import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import { hasBlockingWindow, isTextEntryTarget } from '../../../utils/keyboardTargets';
import type { CollectionMutationController, LibraryEntryRef } from '../../core/collection/mutations/mutations.contract';
import {
    IDLE_DELETE_SESSION,
    enterDeleteSession,
    exitDeleteSession,
    hiddenDeleteKeys,
    redoDeleteSession,
    removeInDeleteSession,
    settleDeleteBatch,
    undoDeleteSession,
    type BravaisDeleteSession,
} from './bravaisDeleteSession';
import type { BravaisDeleteMode } from './bravaisSeamModels';
import { closeBravaisPanel, openBravaisPanel } from './bravaisPanelHistory';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { useBravaisUiStore } from './bravaisUiStore';
import type { useBravaisMutationNotice } from './useBravaisMutationNotice';

// src/library/suites/bravais/useBravaisDeleteMode.ts
// 集合頁的刪除模式（Folia 歌單）：進入時開啟列表面板、牆翻成有限拼貼，列表行和磁貼上都有 X；按 X 只記進草稿
// （bravaisDeleteSession），Ctrl+Z / Ctrl+Shift+Z 與面板上的按鈕撤銷、重做；退出時整批寫進歌單。
// 不管怎麼退出（「完成」、Esc、‹ 或瀏覽器後退關掉面板、離開這一層、元件解除安裝）都是寫入：草稿是使用者已經按下的刪除，
// 沒有「放棄」這一條路。例外：退出應用、重新整理頁面時 React 不跑清理，草稿不寫入（歌單的寫入是 IndexedDB 非同步事務，
// 頁面解除安裝途中開不起來；在 pagehide 裡補寫試過，寫不進去）。
// 進入時資訊條若收起出屏，先恢復它，退出時再收回去。只移出歌單，不碰檔案、曲庫，也不碰播放佇列。

type Notice = ReturnType<typeof useBravaisMutationNotice>;

/** 兩次按 X 至少隔這麼久：擋住雙擊的第二下，不擋有意的連點。 */
const REMOVE_REPEAT_GUARD_MS = 250;

export const useBravaisDeleteMode = ({
    layerKey,
    enabled,
    isActive,
    mutations,
    trackByKey,
    notice,
}: {
    layerKey: string;
    /** 這個集合能進刪除模式（Folia 歌單，suite 聲明瞭 remove-entry，控制器也支援）。 */
    enabled: boolean;
    /** surface 此刻可互動：不可互動了（上面壓了一層、離開）就退出並寫入。 */
    isActive: boolean;
    mutations: CollectionMutationController | null;
    trackByKey: ReadonlyMap<string, SongResult>;
    notice: Notice;
}) => {
    const { t } = useTranslation();
    const [session, setSession] = useState<BravaisDeleteSession>(IDLE_DELETE_SESSION);
    // 退出可能發生在解除安裝的清理裡：讀寫都經 ref，解除安裝後只改 ref、不再 setState。
    const sessionRef = useRef(session);
    const mountedRef = useRef(true);
    /** 進入時資訊條是收起出屏的（進入時恢復了它，退出時收回去；模式裡使用者自己改過等級就不動）。 */
    const seamWasHiddenRef = useRef(false);
    /** 上一次按 X 的時刻：雙擊的第二下（行、磁貼會複用，第二下落在下一首上）與按住鍵的自動重複不算。 */
    const lastRemoveAtRef = useRef(-Infinity);
    const latest = useRef({ mutations, trackByKey, notice, t, layerKey });
    latest.current = { mutations, trackByKey, notice, t, layerKey };

    const apply = useCallback((next: BravaisDeleteSession) => {
        if (next === sessionRef.current) return;
        sessionRef.current = next;
        if (mountedRef.current) setSession(next);
    }, []);

    const commit = useCallback((batch: readonly string[]) => {
        const { mutations: controller, trackByKey: tracks, notice: notices, t: translate } = latest.current;
        const entries: LibraryEntryRef[] = batch.flatMap(key => {
            const track = tracks.get(key);
            return track ? [{ entryKey: key, track }] : [];
        });
        if (!controller || entries.length === 0) {
            apply(settleDeleteBatch(sessionRef.current, batch));
            return;
        }
        void notices.run(() => controller.removeEntries(entries)).then((result) => {
            // 成功時資源裡已經沒有它們，放開後不會閃回來；失敗時它們重新出現，提示由 notice.run 給。
            apply(settleDeleteBatch(sessionRef.current, batch));
            if (result?.ok) notices.show(translate('libraryBravaisCollection.deleteModeSaved', { count: entries.length }), 'info');
        });
    }, [apply]);

    const exit = useCallback(() => {
        const current = sessionRef.current;
        if (!current.active) return;
        const { session: next, batch } = exitDeleteSession(current);
        apply(next);
        const key = latest.current.layerKey;
        if (!current.panelWasOpen && useBravaisUiStore.getState().panelFor === key) closeBravaisPanel();
        if (seamWasHiddenRef.current) {
            seamWasHiddenRef.current = false;
            useBravaisSeamStore.getState().setLevel('hidden');
        }
        if (batch.length > 0) commit(batch);
    }, [apply, commit]);

    const enter = useCallback(() => {
        if (!enabled || sessionRef.current.active) return;
        const key = latest.current.layerKey;
        const panelWasOpen = useBravaisUiStore.getState().panelFor === key;
        // 面板開著時縫按完整等級畫（書脊、摺疊都一樣），等級本身不動，退出後回到原來的樣子；只有收起出屏時先恢復，
        // 退出時再收回去。
        seamWasHiddenRef.current = useBravaisSeamStore.getState().level === 'hidden';
        if (seamWasHiddenRef.current) useBravaisSeamStore.getState().restore();
        openBravaisPanel(key);
        apply(enterDeleteSession(sessionRef.current, panelWasOpen));
    }, [apply, enabled]);

    const remove = useCallback((key: string) => {
        const now = performance.now();
        if (now - lastRemoveAtRef.current < REMOVE_REPEAT_GUARD_MS) return;
        lastRemoveAtRef.current = now;
        apply(removeInDeleteSession(sessionRef.current, key));
    }, [apply]);
    const undo = useCallback(() => apply(undoDeleteSession(sessionRef.current)), [apply]);
    const redo = useCallback(() => apply(redoDeleteSession(sessionRef.current)), [apply]);
    const toggle = useCallback(() => (sessionRef.current.active ? exit() : enter()), [enter, exit]);

    // 面板被關掉（Esc、‹、瀏覽器後退）、離開這一層、集合不再支援：退出並寫入。
    const panelFor = useBravaisUiStore(state => state.panelFor);
    useEffect(() => {
        if (session.active && (!enabled || !isActive || panelFor !== layerKey)) exit();
    }, [enabled, exit, isActive, layerKey, panelFor, session.active]);

    // 模式裡資訊條等級被改過（收起、展開、換書脊）：那是使用者自己的選擇，退出時不再收回去。
    useEffect(() => {
        if (!session.active) return;
        return useBravaisSeamStore.subscribe((state, previous) => {
            if (state.level !== previous.level) seamWasHiddenRef.current = false;
        });
    }, [session.active]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            exit();
            mountedRef.current = false;
        };
    }, [exit]);

    // 撤銷 / 重做的快捷鍵（與排序編輯器一樣）：輸入框裡的 Ctrl+Z 留給輸入框自己，命令面板、對話方塊開著時也不接。
    useEffect(() => {
        if (!session.active || !isActive) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
            if (isTextEntryTarget(event.target) || hasBlockingWindow()) return;
            const key = event.key.toLowerCase();
            if (key !== 'z' && key !== 'y') return;
            event.preventDefault();
            event.stopPropagation();
            if (key === 'y' || event.shiftKey) redo();
            else undo();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isActive, redo, session.active, undo]);

    const hidden = useMemo(() => hiddenDeleteKeys(session), [session]);
    const removedCount = session.removed.length;
    const canUndo = removedCount > 0;
    const canRedo = session.undone.length > 0;
    const model = useMemo<BravaisDeleteMode | undefined>(() => (session.active ? {
        title: t('libraryBravaisCollection.deleteModeTitle'),
        status: removedCount > 0
            ? t('libraryBravaisCollection.deleteModeCount', { count: removedCount })
            : t('libraryBravaisCollection.deleteModeHint'),
        doneLabel: t('libraryBravaisCollection.deleteModeDone'),
        undoLabel: t('libraryBravaisCollection.deleteModeUndo'),
        redoLabel: t('libraryBravaisCollection.deleteModeRedo'),
        removeLabel: title => t('libraryBravaisCollection.deleteModeRemoveItem', { title }),
        canUndo,
        canRedo,
        remove,
        undo,
        redo,
        exit,
    } : undefined), [canRedo, canUndo, exit, redo, remove, removedCount, session.active, t, undo]);

    return { active: session.active, hidden, model, toggle };
};
