import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type MouseEvent as ReactMouseEvent,
    type RefObject,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, NotebookPen, Save, Search, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReducedMotionFor } from '../../hooks/useReducedMotionFor';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { openScratchpadQueueCanvas } from '../../stores/useScratchpadStore';
import type { WallToolsHost } from './wallToolsHost';

// src/components/wall/WallToolsQueueIslandHeader.tsx
// 佇列浮島（WallToolsQueueIsland）的頭部：「播放佇列 · N 首」、在速記簿裡展開、搜尋、存為歌單、清空。
// - 在速記簿裡展開：開啟速記簿的播放佇列頁、展開成畫布（卡片、框選、整塊拖動），同時收起面板與浮島（onOpenScratchpad）。
// - 搜尋：放大鏡按鈕展開成蓋住整個頭部的拱門形搜尋框（自動聚焦，關閉按鈕在框裡），開著時不給存歌單與清空（免得以為只作用於
//   篩出的歌）；篩選本身、搜尋框裡的 ↓ / Enter 由浮島處理。關閉（× 或 Esc）清掉搜尋詞，焦點回到放大鏡按鈕。
//   展開 / 收起：搜尋框疊在頭部那一行上面（絕對定位），clip-path 從放大鏡按鈕那一小塊膠囊長到整個拱門、收起時縮回去；
//   底下那一行（標題與按鈕）同時淡出 / 淡入，淡出後 visibility: hidden，不留在 Tab 順序裡。收起時的落點在關閉那一刻重新量
//   （經 AnimatePresence 的 custom 交給正在退場的框）。降級動效（uiMicroMotion）時直接出現、消失。
// - 存為歌單用頭部內聯輸入框（不用 TextInputDialog：它沒有 portal、z-[200]，會卡在 dock 的層級裡，還會和點外部關閉、
//   Esc 衝突）：Enter 儲存並彈提示，失敗也提示、焦點回到輸入框（儲存中輸入框停用會丟焦點）；Esc 取消。
// - 清空兩步確認：第一次點後 3 秒內按鈕變成「再點一次清空」並經浮島的 aria-live 播報，再點才清空；Esc 撤回。
//   進入確認態後 400ms 內的點選、以及雙擊裡的第二擊（event.detail > 1）都不算「再點一次」：雙擊不能繞過確認。
// Esc 在 document 捕獲階段處理（先於面板在 document 上的冒泡監聽收起面板）；拖拽中讓給浮島撤拖拽。
// 外部舞臺播放（只讀）時不給儲存與清空，只掛一把鎖說明原因；搜尋照常。

/** 清空的兩步確認視窗（ms）。 */
const CLEAR_CONFIRM_MS = 3000;
/** 進入確認態之後這麼久（ms）以內的點選不算確認（雙擊、手抖連點）。 */
const CLEAR_CONFIRM_GUARD_MS = 400;

/** 搜尋框與頭部左右邊緣的距離（px），與 CSS 的 .lattice-tools-island-search 一致。 */
const SEARCH_FIELD_INSET = 6;
/** 搜尋框完全展開時的裁切：整個拱門。 */
const SEARCH_OPEN_CLIP = 'inset(0px 0px 0px 0px round 14px 14px 6px 6px)';
/** 展開快、收起略快一點；緩動與遙控視窗佇列展開的 settle 相同。 */
const SEARCH_OPEN_TRANSITION = { duration: 0.26, ease: [0.32, 0.72, 0, 1] } as const;
const SEARCH_CLOSE_TRANSITION = { duration: 0.2, ease: [0.4, 0, 0.2, 1] } as const;

/** 搜尋框收攏時的裁切：只露出放大鏡按鈕那一塊（量不到按鈕時收向右端）。 */
const measureSearchClosedClip = (header: HTMLElement | null, button: HTMLElement | null) => {
    if (!header) return SEARCH_OPEN_CLIP;
    const headerRect = header.getBoundingClientRect();
    const fieldLeft = headerRect.left + SEARCH_FIELD_INSET;
    const fieldRight = headerRect.right - SEARCH_FIELD_INSET;
    const buttonRect = button?.getBoundingClientRect();
    const hasButton = Boolean(buttonRect && buttonRect.width > 0);
    const left = hasButton ? buttonRect!.left - fieldLeft : fieldRight - fieldLeft - 28;
    const right = hasButton ? fieldRight - buttonRect!.right : 0;
    const round = (value: number) => Math.max(0, Math.round(value));
    return `inset(0px ${round(right)}px 0px ${round(left)}px round 12px 12px 12px 12px)`;
};

type WallToolsQueueIslandHeaderProps = {
    host: WallToolsHost;
    count: number;
    readOnly: boolean;
    /** 當前佇列能不能存成歌單（utils/queueReorder 的 canSaveQueueAsPlaylist）。 */
    canSave: boolean;
    /** 經浮島的 aria-live 播報一句。 */
    announce: (text: string) => void;
    /** 浮島此刻在拖拽：Esc 先撤拖拽，這裡不接。 */
    isDragging: () => boolean;
    /** 搜尋：狀態在浮島（列表要按它篩選），這裡只畫輸入框和開關。 */
    search: QueueIslandSearch;
    /** 在速記簿裡展開佇列之後：收起牆面工具面板（連同浮島）。 */
    onOpenScratchpad: () => void;
};

export type QueueIslandSearch = {
    open: boolean;
    query: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onOpen: () => void;
    /** 收起搜尋框並清掉搜尋詞。 */
    onClose: () => void;
    onQueryChange: (query: string) => void;
    /** 搜尋框裡的按鍵（↓ 進第一行、Enter 播放第一首匹配）。 */
    onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
};

export function WallToolsQueueIslandHeader({ host, count, readOnly, canSave, announce, isDragging, search, onOpenScratchpad }: WallToolsQueueIslandHeaderProps) {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotionFor('uiMicroMotion');
    const headerRef = useRef<HTMLElement>(null);
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    /** 搜尋框收攏時的裁切（展開前、收起前各量一次）。 */
    const [searchClosedClip, setSearchClosedClip] = useState(SEARCH_OPEN_CLIP);
    const saveButtonRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [naming, setNaming] = useState(false);
    const [draftName, setDraftName] = useState('');
    const [saving, setSaving] = useState(false);
    const [clearPending, setClearPending] = useState(false);
    const clearTimerRef = useRef<number | null>(null);
    /** 進入清空確認態的時刻（performance.now()）。 */
    const clearPendingSinceRef = useRef(0);

    const stopClearPending = useCallback(() => {
        if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
        setClearPending(false);
    }, []);
    useEffect(() => () => {
        if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
    }, []);

    const handleClear = (event: ReactMouseEvent<HTMLButtonElement>) => {
        if (clearPending) {
            // 雙擊的第二擊、或剛進入確認態就跟上來的點選：不算確認。
            if (event.detail > 1 || performance.now() - clearPendingSinceRef.current < CLEAR_CONFIRM_GUARD_MS) return;
            stopClearPending();
            host.clearQueue();
            return;
        }
        clearPendingSinceRef.current = performance.now();
        setClearPending(true);
        announce(t('wallTools.queueClearConfirm'));
        clearTimerRef.current = window.setTimeout(() => {
            clearTimerRef.current = null;
            setClearPending(false);
        }, CLEAR_CONFIRM_MS);
    };

    /** 收起內聯輸入，焦點回到「存為歌單」按鈕。 */
    const stopNaming = useCallback(() => {
        setNaming(false);
        setDraftName('');
        requestAnimationFrame(() => saveButtonRef.current?.focus({ preventScroll: true }));
    }, []);

    const submitName = async () => {
        const name = draftName.trim();
        if (!name || saving) return;
        setSaving(true);
        try {
            await host.saveQueueAsPlaylist(name);
            setStatusMessage({ type: 'success', text: t('wallTools.queueSaved', { name }), nonce: Date.now() });
            stopNaming();
        } catch (error) {
            console.error('[WallToolsQueueIsland] Failed to save the queue as a playlist', error);
            setStatusMessage({ type: 'error', text: t('wallTools.queueSaveFailed'), nonce: Date.now() });
        } finally {
            setSaving(false);
        }
    };

    // 儲存失敗（saving 回到 false 而輸入框還在）：焦點還給輸入框，接著改名或 Esc。成功時 stopNaming 已經收起了輸入框。
    const wasSavingRef = useRef(false);
    useEffect(() => {
        const wasSaving = wasSavingRef.current;
        wasSavingRef.current = saving;
        if (wasSaving && !saving && naming) inputRef.current?.focus({ preventScroll: true });
    }, [naming, saving]);

    const { open: searching, onClose: closeSearch } = search;
    /** 收起搜尋框，焦點回到放大鏡按鈕。 */
    const stopSearching = useCallback(() => {
        setSearchClosedClip(measureSearchClosedClip(headerRef.current, searchButtonRef.current));
        closeSearch();
        requestAnimationFrame(() => searchButtonRef.current?.focus({ preventScroll: true }));
    }, [closeSearch]);

    // Esc：內聯輸入（命名、搜尋）或清空待確認時只撤這一步（拖拽中讓給浮島）。
    useEffect(() => {
        if (!naming && !searching && !clearPending) return undefined;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || isDragging()) return;
            if (naming) stopNaming();
            else if (searching) stopSearching();
            else stopClearPending();
            event.preventDefault();
        };
        document.addEventListener('keydown', handleKeyDown, true);
        return () => document.removeEventListener('keydown', handleKeyDown, true);
    }, [clearPending, isDragging, naming, searching, stopClearPending, stopNaming, stopSearching]);

    // 佇列空了（清空完、別處清掉）就沒有待確認這回事。
    useEffect(() => {
        if (count === 0 && clearPending) stopClearPending();
    }, [clearPending, count, stopClearPending]);

    const clearLabel = clearPending ? t('wallTools.queueClearConfirm') : t('wallTools.queueClear');

    return (
        <header ref={headerRef} className={searching ? 'lattice-tools-island-header is-searching' : 'lattice-tools-island-header'}>
            <div className="lattice-tools-island-header-row">
                {naming ? (
                    <input
                        ref={inputRef}
                        className="lattice-tools-island-input"
                        type="text"
                        value={draftName}
                        autoFocus
                        disabled={saving}
                        aria-label={t('localMusic.enterPlaylistName')}
                        placeholder={t('localMusic.enterPlaylistName')}
                        onChange={event => setDraftName(event.currentTarget.value)}
                        onKeyDown={event => {
                            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                            event.preventDefault();
                            void submitName();
                        }}
                    />
                ) : (
                    <span className="lattice-tools-island-heading">{t('wallTools.queueCount', { count })}</span>
                )}
                {readOnly && (
                    <span className="lattice-tools-island-note" title={t('wallTools.queueStageReadOnly')}>
                        <Lock aria-hidden="true" />
                        <span className="sr-only">{t('wallTools.queueStageReadOnly')}</span>
                    </span>
                )}
                {!naming && count > 0 && (
                    <button
                        type="button"
                        className="lattice-tools-island-header-action"
                        data-queue-island-action="scratchpad"
                        aria-label={t('scratchpad.openQueueCanvas')}
                        title={t('scratchpad.openQueueCanvas')}
                        onClick={() => {
                            stopClearPending();
                            openScratchpadQueueCanvas();
                            onOpenScratchpad();
                        }}
                    >
                        <NotebookPen aria-hidden="true" />
                    </button>
                )}
                {!naming && count > 0 && (
                    <button
                        ref={searchButtonRef}
                        type="button"
                        className="lattice-tools-island-header-action"
                        data-queue-island-action="search"
                        aria-label={t('wallTools.queueSearch')}
                        title={t('wallTools.queueSearch')}
                        onClick={event => {
                            stopClearPending();
                            setSearchClosedClip(measureSearchClosedClip(headerRef.current, event.currentTarget));
                            search.onOpen();
                        }}
                    >
                        <Search aria-hidden="true" />
                    </button>
                )}
                {canSave && !readOnly && !naming && (
                    <button
                        ref={saveButtonRef}
                        type="button"
                        className="lattice-tools-island-header-action"
                        data-queue-island-action="save"
                        aria-label={t('wallTools.queueSave')}
                        title={t('wallTools.queueSave')}
                        onClick={() => {
                            stopClearPending();
                            setNaming(true);
                        }}
                    >
                        <Save aria-hidden="true" />
                    </button>
                )}
                {!readOnly && !naming && count > 0 && (
                    <button
                        type="button"
                        className={clearPending ? 'lattice-tools-island-header-action is-confirming' : 'lattice-tools-island-header-action'}
                        data-queue-island-action="clear"
                        aria-label={clearLabel}
                        title={clearLabel}
                        onClick={handleClear}
                    >
                        <Trash2 aria-hidden="true" />
                        {clearPending && <span aria-hidden="true">{clearLabel}</span>}
                    </button>
                )}
            </div>
            <AnimatePresence custom={searchClosedClip}>
                {searching && (
                    // 搜尋框是拱門形，放大鏡和關閉按鈕都在框裡；上、左、右與浮島邊緣等距，上面兩個角與浮島的圓角同心。
                    <motion.div
                        key="search"
                        className="lattice-tools-island-search"
                        custom={searchClosedClip}
                        variants={{
                            closed: (clip: string) => ({
                                clipPath: clip,
                                opacity: 0,
                                transition: reduceMotion ? { duration: 0 } : { ...SEARCH_CLOSE_TRANSITION, opacity: { duration: 0.12, delay: 0.08 } },
                            }),
                            open: {
                                clipPath: SEARCH_OPEN_CLIP,
                                opacity: 1,
                                transition: reduceMotion ? { duration: 0 } : { ...SEARCH_OPEN_TRANSITION, opacity: { duration: 0.1 } },
                            },
                        }}
                        initial="closed"
                        animate="open"
                        exit="closed"
                    >
                        <Search aria-hidden="true" />
                        <input
                            ref={search.inputRef}
                            className="lattice-tools-island-search-input"
                            type="text"
                            value={search.query}
                            autoFocus
                            spellCheck={false}
                            data-queue-island-search=""
                            aria-label={t('wallTools.queueSearch')}
                            placeholder={t('wallTools.queueSearchPlaceholder', { count })}
                            onChange={event => search.onQueryChange(event.currentTarget.value)}
                            onKeyDown={search.onKeyDown}
                        />
                        <button
                            type="button"
                            className="lattice-tools-island-search-close"
                            data-queue-island-action="close-search"
                            aria-label={t('wallTools.queueSearchClose')}
                            title={t('wallTools.queueSearchClose')}
                            onClick={stopSearching}
                        >
                            <X aria-hidden="true" />
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    );
}
