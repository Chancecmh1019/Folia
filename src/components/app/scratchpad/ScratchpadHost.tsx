import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { ListPlus, NotebookPen, Play, Star, Tag, Trash2 } from 'lucide-react';
import type { SongResult } from '../../../types';
import { groupScratchpadEntries, useScratchpadStore, type ScratchpadEntry, type ScratchpadTab } from '../../../stores/useScratchpadStore';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { useScratchpadSettingsStore } from '../../../stores/useScratchpadSettingsStore';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { canAddScratchpadSongToPlaylist, scratchpadSourceLabel, scratchpadTips, type ScratchpadAction } from './scratchpadModel';
import ScratchpadList, { sourceGroupButtons, type ScratchpadPanelActions } from './ScratchpadList';
import ScratchpadCanvas, { type CanvasGroup, type CanvasSide } from './ScratchpadCanvas';
import ScratchpadHistory from './ScratchpadHistory';
import ScratchpadQueue from './ScratchpadQueue';
import ScratchpadEdge from './ScratchpadEdge';
import ScratchpadPanel from './ScratchpadPanel';
import ScratchpadSheet, { ScratchpadBandActions } from './ScratchpadSheet';
import ScratchpadOverview from './ScratchpadOverview';
import ScratchpadComments from './ScratchpadComments';
import { useSongNotesCount } from '../../song-notes/useSongNotesStore';
import { openSongComments } from '../../song-notes/songNoteNavigation';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import ScratchpadTagPopovers from './ScratchpadTagPopovers';
import { closeTagPopover, openBatchTagger } from './songNoteTagPopoverStore';
import { useSongNoteChipLines } from './useSongNoteChipLines';
import { NOTE_SPACING } from './canvasLayout';
import { SCRATCHPAD_TABS, scratchpadLookVars } from './scratchpadLook';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { SCRATCHPAD_TILT_DEG } from './scratchpadTilt';
import { useSlimOrder } from './scratchpadPaper';
import './scratchpad.css';
import './comments.css';

// src/components/app/scratchpad/ScratchpadHost.tsx
// 速記簿的介面：左緣的把手和從左邊滑出的抽屜（設計稿 plan/scratchpad-spec.md）。抽屜非模態——不加遮罩、不搶焦點，
// 開著時背後照常能逛、能往裡收。內容與開合在 useScratchpadStore；播放動作由 App 交進來（和資料庫同一個播放埠），
// 這裡只決定什麼按鈕做什麼：單條的「播放」插進當前佇列，不換佇列；唯一會換掉佇列的是底部明寫了的「替換佇列播放」。
// 抽屜平時是左緣的面板（ScratchpadPanel：頂上這一頁的米白資訊條、底部另外兩頁的細紙帶、放大的問候，Bravais 樣式，計劃見 plan/scratchpad-bravais-plan.md），
// 裡面是按來源分組的列表（ScratchpadList）；展開整頁（ScratchpadSheet，設計稿 F：傾斜的紙、橫貫的資訊條）後
// 是卡片畫布（ScratchpadCanvas），每首是一張能拖動整理、能框選的筆記本卡。
// 另外兩頁：播放歷史（ScratchpadHistory）與當前的播放佇列（ScratchpadQueue）；展開後也是卡片畫布（框選、多選），
// 歷史上穿一條時間軸、能刪記錄，佇列上穿一條帶箭頭的線、能選中幾張一起拖動換位置。

/** App 交給速記簿的播放動作。 */
export type ScratchpadPlayback = {
    /** 插進當前佇列並播放（已在佇列裡就直接跳過去），不換佇列。 */
    playNow: (song: SongResult) => void;
    /** 按應用的入隊規則加一首（本地 / Navidrome / 線上各走各的入隊路徑）。 */
    enqueue: (song: SongResult) => void;
    enqueueAll: (songs: SongResult[]) => void;
    /** 換掉佇列，從第一首播起。 */
    replaceQueue: (songs: SongResult[]) => void;
    /** 跳到正在播的這首的某個位置（秒）：「評論」頁點時間軸註釋。 */
    seek: (time: number) => void;
};

/** App 交給速記簿「播放佇列」頁的動作（身份穩定，執行時讀最新的佇列）。 */
export type ScratchpadQueuePort = {
    /** 播放佇列裡的這一首（不換佇列、不跳頁）。 */
    playSong: (song: SongResult) => void;
    /** 整個換成這個順序（拖動排序、批次的下一首播放 / 移到末尾 / 移除）：寫 store、持久化、按需重新預取。 */
    setOrder: (order: SongResult[]) => void;
    /** 打亂佇列（與命令「打亂播放佇列」同一個動作：正在播的那首留在最前；私人 FM、外部舞臺時不做）。 */
    shuffle: () => void;
};

type ScratchpadHostProps = {
    isDaylight: boolean;
    playback: ScratchpadPlayback;
    queue: ScratchpadQueuePort;
    /** 播放頁「隱藏 UI」時（與底部播放條同一個條件）：左緣的把手與感應帶藏起來。開著的抽屜不受影響，Ctrl / ⌘ + J 照常能開合。 */
    isHandleHidden?: boolean;
};

/** 頁籤的先後（換頁動畫的方向、方向鍵換頁都按它）。 */
const TABS = SCRATCHPAD_TABS;

/** 各頁的全名（展開整頁裡那一頁區域的名字）。 */
const PAGE_TITLE_KEYS: Record<ScratchpadTab, string> = { notes: 'scratchpad.title', history: 'scratchpad.history', queue: 'scratchpad.queue', comments: 'songNotes.title' };

/** 清空的第二下要在這麼久之內點，過了就復原。 */
const CLEAR_CONFIRM_MS = 3000;

/** 焦點在抽屜裡時這些鍵歸抽屜：不讓它們冒到 window 上被資料庫牆（方向鍵移焦、Enter 開啟）或播放頁（方向鍵快進）接走。
 *  只攔冒泡，不 preventDefault：按鈕照常響應 Enter / 空格，畫布照常翻頁滾動。 */
const DRAWER_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Backspace',
]);

/** 抽屜裡換頁籤的鍵：Tab 往後、Shift + Tab 往前（帶 Ctrl / Alt / ⌘ 的留給系統和應用）。 */
const isTabCycleKey = (event: KeyboardEvent | React.KeyboardEvent) => (
    event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey
);

/**
 * 牆上不算空白的地方：點它們照舊是它們的事，左緣面板不收（見「點空白處收起」）。海報與 Bravais 的瓷磚是 article；
 * 彈窗、選單、列表框裡的點選也不算。
 */
const NOT_BLANK_SELECTOR = [
    'button', 'a[href]', 'input', 'textarea', 'select', 'label', 'summary', 'video', 'audio', 'article',
    '[contenteditable]:not([contenteditable="false"])', '[draggable="true"]',
    '[role="button"]', '[role="link"]', '[role="menuitem"]', '[role="menuitemcheckbox"]', '[role="menuitemradio"]', '[role="option"]',
    '[role="tab"]', '[role="checkbox"]', '[role="switch"]', '[role="slider"]', '[role="radio"]', '[role="gridcell"]', '[role="row"]',
    '[role="treeitem"]', '[role="dialog"]', '[role="alertdialog"]', '[role="menu"]', '[role="listbox"]', '[aria-modal="true"]',
].join(', ');

/** 焦點在這些裡面時 Esc 歸它們（輸入框裡撤銷輸入法、彈窗與選單自己關）。 */
const OWNS_ESCAPE_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"]';

/** 按下到鬆開挪了這麼多就是拖（平移牆、拖東西），不算點。 */
const CLICK_SLOP_PX = 6;

const hasOpenModal = () => document.querySelector('[aria-modal="true"]') !== null;

/**
 * 左緣面板的進出（custom：toSheet 這一次是不是去展開整頁，returning 是不是從展開整頁回來）。
 * 去展開整頁：紗淡上來時它一起淡掉，不往左滑（整頁那條正從它頂上那條長出來），整頁的卡片浮上來之前就沒了。
 * 從展開整頁回來：在原位、晚一點淡入（整頁的卡片先淡掉、紗淡下去，資訊條快落回它頂上那條時它才出來），
 * 不和還沒收起的整頁疊在一起（使用者看到過的中間狀態）。平時開合是從左邊滑進滑出。
 */
type PanelMotionCustom = { toSheet: boolean; returning?: boolean };
const PANEL_EASE = [0.22, 1, 0.36, 1] as const;
const PANEL_VARIANTS = {
    away: { x: -32, opacity: 0 },
    returning: { x: 0, opacity: 0 },
    shown: (custom: PanelMotionCustom) => ({
        x: 0,
        opacity: 1,
        transition: custom.returning ? { duration: 0.18, delay: 0.18 } : { duration: 0.2, ease: PANEL_EASE },
    }),
    gone: (custom: PanelMotionCustom) => (custom.toSheet
        ? { opacity: 0, transition: { duration: 0.16, delay: 0.04 } }
        : { x: -32, opacity: 0, transition: { duration: 0.2, ease: PANEL_EASE } }),
};

/**
 * 換頁時新舊兩頁往上走多遠，以及進場 / 退場的緩動（進場與抽屜滑出同一條曲線）。和紙一樣朝上走（使用者要的，2026-11-07：
 * 紙帶從底部升上來時列表還左右滑，對不上）：舊的一頁往上淡出，新的一頁從下面升上來。
 */
const PAGE_RISE_PX = 24;
const PAGE_LEAVE_PX = 14;
const PAGE_EASE_IN = [0.22, 1, 0.36, 1] as const;
const PAGE_EASE_OUT = [0.4, 0, 1, 1] as const;
const PAGE_VARIANTS = {
    enter: (calm: boolean) => ({ opacity: 0, y: calm ? 0 : PAGE_RISE_PX }),
    center: (calm: boolean) => ({ opacity: 1, y: 0, transition: { duration: calm ? 0.12 : 0.24, ease: PAGE_EASE_IN } }),
    exit: (calm: boolean) => ({ opacity: 0, y: calm ? 0 : -PAGE_LEAVE_PX, transition: { duration: calm ? 0.08 : 0.12, ease: PAGE_EASE_OUT } }),
};

const ScratchpadHost: React.FC<ScratchpadHostProps> = ({ isDaylight, playback, queue, isHandleHidden = false }) => {
    const { t } = useTranslation();
    const { entries, isOpen, tab, isExpanded, isCovered, addNonce, setOpen, toggleOpen, setExpanded, setTab, clear } = useScratchpadStore(useShallow(state => ({
        entries: state.entries,
        isOpen: state.isOpen,
        tab: state.tab,
        isExpanded: state.isExpanded,
        isCovered: state.isCovered,
        addNonce: state.addNonce,
        setOpen: state.setOpen,
        toggleOpen: state.toggleOpen,
        setExpanded: state.setExpanded,
        setTab: state.setTab,
        clear: state.clear,
    })));
    const groups = useMemo(() => groupScratchpadEntries(entries), [entries]);
    const queueLength = usePlaybackStore(state => state.playQueue.length);
    // 「評論」頁的計數：寫過評論或打過標籤的歌有幾首（庫裡讀，抽屜關著也讀——把手不顯示它，只在紙上用）。
    const commentsCount = useSongNotesCount();
    // 設定裡能把把手整個藏起來（抽屜照常用 Ctrl / ⌘ + J、命令面板開合），也能把它挪到左緣的別的高度。
    const showHandle = useScratchpadSettingsStore(state => state.showHandle);
    const handlePosition = useScratchpadSettingsStore(state => state.handlePosition);
    // 標籤上長按拖動鬆手後提交的新高度（ScratchpadEdge 拖完只算一次，寫進設定持久化）。
    const setHandlePosition = useScratchpadSettingsStore(state => state.setHandlePosition);
    // 把手常駐時的樣子（米白小條 / 細豎線 / 小圓點 / 幾何體），指標進來一律展開成完整的米白標籤。
    const handleStyle = useScratchpadSettingsStore(state => state.handleStyle);
    const listRef = useRef<HTMLDivElement>(null);
    const [confirmingClear, setConfirmingClear] = useState(false);
    // 卡片、行上那一小行標籤與評論數（抽屜開著才讀）。
    const noteLines = useSongNoteChipLines(isOpen);
    // 標籤小浮層跟著抽屜：換頁、展開收回、關掉抽屜時收起。
    useEffect(() => {
        closeTagPopover();
    }, [isExpanded, isOpen, tab]);

    // 新收進來的行：和上一批條目比出來，閃一下底色；列表開著時滾到第一條新行。
    const seenKeysRef = useRef<Set<string>>(new Set(entries.map(entry => entry.key)));
    const [freshKeys, setFreshKeys] = useState<ReadonlySet<string>>(() => new Set());
    useEffect(() => {
        const seen = seenKeysRef.current;
        const fresh = new Set(entries.filter(entry => !seen.has(entry.key)).map(entry => entry.key));
        seenKeysRef.current = new Set(entries.map(entry => entry.key));
        if (fresh.size > 0) setFreshKeys(fresh);
    }, [entries]);
    // 高亮的時鐘跟著這一批走，不跟著條目：期間又刪、又挪也照樣到點清掉。
    useEffect(() => {
        if (freshKeys.size === 0) return;
        const timer = window.setTimeout(() => setFreshKeys(new Set()), 1400);
        return () => window.clearTimeout(timer);
    }, [freshKeys]);
    // 只在來了新的一批時滾過去（不因為之後的刪除、挪動再跳回來）。
    useEffect(() => {
        if (!isOpen || isExpanded || freshKeys.size === 0) return;
        const first = useScratchpadStore.getState().entries.find(entry => freshKeys.has(entry.key));
        if (!first) return;
        listRef.current?.querySelector(`[data-scratchpad-key="${CSS.escape(first.key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [freshKeys, isExpanded, isOpen]);

    // 把手閃一下：每收進一批（addNonce 變了）都閃。
    const [pulsing, setPulsing] = useState(false);
    useEffect(() => {
        if (addNonce === 0) return;
        setPulsing(true);
        const timer = window.setTimeout(() => setPulsing(false), 900);
        return () => window.clearTimeout(timer);
    }, [addNonce]);

    useEffect(() => {
        if (!confirmingClear) return;
        const timer = window.setTimeout(() => setConfirmingClear(false), CLEAR_CONFIRM_MS);
        return () => window.clearTimeout(timer);
    }, [confirmingClear]);
    useEffect(() => {
        if (!isOpen) setConfirmingClear(false);
    }, [isOpen]);

    // 動作身份穩定（行與卡片 memo 著）：執行時讀最新的播放動作與翻譯。
    const latest = useRef({ playback, t });
    latest.current = { playback, t };
    const actions = useMemo<ScratchpadPanelActions>(() => ({
        play: entry => latest.current.playback.playNow(entry.song),
        enqueue: list => {
            if (list.length === 1) latest.current.playback.enqueue(list[0].song);
            else if (list.length > 1) latest.current.playback.enqueueAll(list.map(entry => entry.song));
        },
        addToPlaylist: list => {
            // 速記簿交出去的一批（一行、一組、選中的、整本）：儲存是複製，成功提示裡帶「清空速記簿」。
            if (list.length > 0) openAddSongsToPlaylist(list.map(entry => entry.song), 'scratchpad');
        },
        remove: keys => useScratchpadStore.getState().remove(keys),
        move: (groupKey, keys, targetIndex) => useScratchpadStore.getState().move(groupKey, keys, targetIndex),
        sourceLabel: song => scratchpadSourceLabel(song, latest.current.t),
        canAddToPlaylist: canAddScratchpadSongToPlaylist,
    }), []);

    // 畫布上的組：來源一組，組頭是整組入隊、整組加入歌單。
    const canvasGroups = useMemo<CanvasGroup<ScratchpadEntry>[]>(() => groups.map(group => {
        const sample = group.entries[0].song;
        return {
            key: group.key,
            label: actions.sourceLabel(sample),
            mark: 'circle',
            // 筆記本卡的第二行：歌手 · 從哪收來的（斜體，scratchpad.css）。
            entries: group.entries.map(entry => ({
                ...entry,
                meta: [getSongArtistLabel(entry.song), entry.origin?.label].filter(Boolean).join(' · '),
                noteLine: noteLines.get(getPlaybackSongKey(entry.song)),
            })),
            buttons: sourceGroupButtons(t, actions.canAddToPlaylist(sample), () => actions.enqueue(group.entries), () => actions.addToPlaylist(group.entries)),
        };
    }), [actions, groups, noteLines, t]);
    const removeEntries = useCallback((list: ScratchpadEntry[]) => actions.remove(list.map(entry => entry.key)), [actions]);
    // 選中後的選單：入隊、加入歌單（來源不同也行，收藏框的 Folia 欄收任何來源）、移出速記簿。
    const notesSelectionActions = useCallback((list: ScratchpadEntry[]): ScratchpadAction[] => {
        return [
            { id: 'enqueue', label: t('scratchpad.enqueue'), icon: ListPlus, run: () => actions.enqueue(list) },
            {
                id: 'add-to-playlist',
                label: t('scratchpad.addToPlaylist'),
                icon: Star,
                run: () => actions.addToPlaylist(list),
                disabled: list.length === 0 || !list.every(entry => actions.canAddToPlaylist(entry.song)),
            },
            { id: 'tag', label: t('songNotes.batchTag'), icon: Tag, run: () => openBatchTagger(list.map(entry => entry.song)) },
            { id: 'remove', label: t('scratchpad.removeSelected'), icon: Trash2, run: () => actions.remove(list.map(entry => entry.key)) },
        ];
    }, [actions, t]);
    const commentOn = useCallback((entry: { song: SongResult }) => openSongComments(entry.song), []);

    // 「全部」按介面上看到的順序（按組），與畫布裡全選後入隊一致。
    const songs = useMemo(() => groups.flatMap(group => group.entries.map(entry => entry.song)), [groups]);
    const handleClear = () => {
        if (!confirmingClear) {
            setConfirmingClear(true);
            return;
        }
        setConfirmingClear(false);
        clear();
    };

    // Esc 收起：焦點在抽屜裡的時候在這裡（焦點在外面時見下面「左緣面板浮在牆上」那一段）。畫布開著時先收回列表（畫布自己先處理
    // 選擇與拖動）；焦點交還給把手，別掉到 body 上。
    const focusHandleRef = useRef(false);
    // 畫布被 Esc 收回列表時，焦點落到展開按鈕上（畫布一解除安裝焦點就掉到 body，下一下 Esc 就沒人接了）。
    const toggleCanvasRef = useRef<HTMLButtonElement>(null);
    const collapseCanvas = useCallback(() => {
        setExpanded(false);
        requestAnimationFrame(() => toggleCanvasRef.current?.focus());
    }, [setExpanded]);
    /**
     * Tab / Shift + Tab 換到下一頁 / 上一頁（首尾相接）。左緣面板裡焦點落到這一頁上（#scratchpad-panel，讀屏念出頁名）：
     * 原來那頁的按鈕卸掉以後焦點不至於掉到 body。展開整頁裡新掛上的畫布自己接焦點；三行總覽開著時不換（總覽裡三頁都在，換了也看不出來）。
     */
    const showOverviewRef = useRef(false);
    const cycleTab = useCallback((direction: 1 | -1) => {
        if (showOverviewRef.current) return;
        const { tab: current, isExpanded: expanded } = useScratchpadStore.getState();
        const next = TABS[(TABS.indexOf(current) + direction + TABS.length) % TABS.length];
        setTab(next);
        if (!expanded) requestAnimationFrame(() => document.getElementById('scratchpad-panel')?.focus({ preventScroll: true }));
    }, [setTab]);
    // 抽屜開著、焦點不在任何地方（剛用把手或 Ctrl / ⌘ + J 開啟，把手一卸掉焦點就落在 body）時，Tab 也歸抽屜換頁；
    // 焦點在別處（資料庫、輸入框）時 Tab 照常走焦點。
    useEffect(() => {
        if (!isOpen || isCovered) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !isTabCycleKey(event)) return;
            const active = document.activeElement;
            if (active && active !== document.body) return;
            event.preventDefault();
            cycleTab(event.shiftKey ? -1 : 1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cycleTab, isCovered, isOpen]);
    // 展開整頁蓋住了牆：點的那顆按鈕跟著浮動板、跟著刪空的那一頁一起卸掉，焦點落到 body 時，按鍵也歸速記簿——
    // Esc 收回側欄，其餘抽屜鍵把焦點交還給這一頁（畫布、總覽或整頁本身），不讓它們落到牆上（牆的鍵盤在 window 上聽，
    // 所以這裡在捕獲階段先接住）。Tab 交給上面那個換頁。
    const drawerRef = useRef<HTMLElement>(null);
    useEffect(() => {
        if (!isOpen || !isExpanded || isCovered) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const active = document.activeElement;
            if ((active && active !== document.body) || isTabCycleKey(event)) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                collapseCanvas();
                return;
            }
            if (!DRAWER_KEYS.has(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            drawerRef.current?.querySelector<HTMLElement>('.scratchpad-canvas, .scratchpad-overview, .scratchpad-f')?.focus({ preventScroll: true });
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [collapseCanvas, isCovered, isExpanded, isOpen]);
    // 左緣面板浮在牆上（使用者要的，2026-11-06）：Esc 先收起它，點牆上的空白處也收起它。
    // Esc：焦點在面板裡由 handleKeyDown 管（收起後焦點交還把手）；這裡管焦點在面板外的時候——剛用把手或 Ctrl / ⌘ + J 開啟
    // （焦點落在 body）、點過牆上別處。焦點在輸入框、彈窗、選單裡，或有模態彈窗開著時，Esc 是它們的。捕獲階段先接住，牆不再收到這一下。
    // 空白處：按下時就看準（處理函式可能在點選裡把節點換掉），不在速記簿裡、不是牆上可以點的東西（NOT_BLANK_SELECTOR）；
    // 鬆開時沒挪開、沒被誰接走（點選冒到 window 上、沒 preventDefault）才收。
    useEffect(() => {
        if (!isOpen || isExpanded || isCovered) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
            const active = document.activeElement;
            if (active?.closest('.scratchpad-root') || active?.closest(OWNS_ESCAPE_SELECTOR) || hasOpenModal()) return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
        };
        let press: { x: number; y: number } | null = null;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target;
            const blank = event.button === 0 && event.isPrimary && target instanceof Element
                && !target.closest('.scratchpad-root') && !target.closest(NOT_BLANK_SELECTOR) && !hasOpenModal();
            press = blank ? { x: event.clientX, y: event.clientY } : null;
        };
        const onClick = (event: MouseEvent) => {
            const start = press;
            press = null;
            if (!start || event.button !== 0 || event.defaultPrevented) return;
            if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) return;
            setOpen(false);
        };
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('click', onClick);
        return () => {
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('click', onClick);
        };
    }, [isCovered, isExpanded, isOpen, setOpen]);

    const handleKeyDown = (event: React.KeyboardEvent) => {
        // 抽屜裡 Tab 不走焦點，換頁籤（使用者定，2026-11-05）；按鈕之間用方向鍵和滑鼠。
        if (isTabCycleKey(event)) {
            event.preventDefault();
            event.stopPropagation();
            cycleTab(event.shiftKey ? -1 : 1);
            return;
        }
        if (DRAWER_KEYS.has(event.key)) {
            event.stopPropagation();
            return;
        }
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        if (isExpanded) {
            collapseCanvas();
            return;
        }
        focusHandleRef.current = true;
        setOpen(false);
    };
    const handleRef = useCallback((node: HTMLButtonElement | null) => {
        if (!node || !focusHandleRef.current) return;
        focusHandleRef.current = false;
        node.focus();
    }, []);

    const handleLabel = isOpen ? t('scratchpad.close') : t('scratchpad.open');
    // 懸停提示帶上開合的快捷鍵（命令面板的 scratchpad-toggle，Ctrl / ⌘ + J）。
    const handleTitle = `${handleLabel} (${PRIMARY_MODIFIER_LABEL} + J)`;
    const expandLabel = isExpanded ? t('scratchpad.collapseCanvas') : t('scratchpad.expandCanvas');

    // 底部按鈕是 F 的方角描邊按鈕：最常用的「全部入隊」實心，清空單獨靠右（點兩下才清，第二下前寫明）。
    const footer = entries.length > 0 && (
        <footer className="scratchpad-footer">
            <button type="button" className="scratchpad-pill is-solid" onClick={() => playback.enqueueAll(songs)}>
                <ListPlus aria-hidden="true" />
                <span>{t('scratchpad.enqueueAll')}</span>
            </button>
            <button type="button" className="scratchpad-pill" onClick={() => playback.replaceQueue(songs)}>
                <Play aria-hidden="true" />
                <span>{t('scratchpad.replaceQueue')}</span>
            </button>
            {/* 整本存成歌單：交給收藏框的 Folia 欄（新建一張是第一次儲存，選已有的只追加）。 */}
            <button
                type="button"
                className="scratchpad-pill is-icon"
                data-scratchpad-save-all=""
                title={t('scratchpad.saveAllToPlaylist')}
                aria-label={t('scratchpad.saveAllToPlaylist')}
                disabled={!entries.every(entry => actions.canAddToPlaylist(entry.song))}
                onClick={() => actions.addToPlaylist(groups.flatMap(group => group.entries))}
            >
                <Star aria-hidden="true" />
            </button>
            <span className="scratchpad-footer-spacer" />
            <button
                type="button"
                className={`scratchpad-pill${confirmingClear ? ' is-confirming' : ' is-icon'}`}
                title={t('scratchpad.clear')}
                aria-label={confirmingClear ? undefined : t('scratchpad.clear')}
                onClick={handleClear}
            >
                <Trash2 aria-hidden="true" />
                {confirmingClear && <span>{t('scratchpad.confirmClear')}</span>}
            </button>
        </footer>
    );

    const calm = useReducedMotionFor('uiMicroMotion');
    // 展開整頁那張紙轉 4°（設計稿 6°，使用者嫌斜改小，2026-11-06）；降低動態效果時不轉（同歌手頁）。
    const tilt = calm ? 0 : SCRATCHPAD_TILT_DEG;
    // 面板這一次是怎麼來、怎麼走的（PANEL_VARIANTS）：從展開整頁收回來時在原位晚一點淡入，去展開整頁時淡掉，都不滑。
    const wasExpandedRef = useRef(isExpanded);
    const panelReturns = wasExpandedRef.current && !isExpanded;
    useEffect(() => {
        wasExpandedRef.current = isExpanded;
    }, [isExpanded]);
    // 展開整頁的資訊條上「‹ 三行總覽」換到三行總覽；收回側欄之後再展開，回到這一頁（不回總覽）。
    const [showOverview, setShowOverview] = useState(false);
    showOverviewRef.current = isExpanded && showOverview;
    useEffect(() => {
        if (!isExpanded) setShowOverview(false);
    }, [isExpanded]);
    const openPage = useCallback((next: ScratchpadTab) => {
        setTab(next);
        setShowOverview(false);
    }, [setTab]);
    const notesSide = useMemo<CanvasSide>(() => ({
        jumpLabel: t('scratchpad.jumpTo'),
        tipsLabel: t('scratchpad.tipsTitle'),
        mark: 'circle',
        tips: scratchpadTips('notes', t, PRIMARY_MODIFIER_LABEL),
    }), [t]);
    // 構成主義的紙、墨與跟主題強調色走的點綴色（scratchpadLook）交給樣式表：邊緣標籤、面板與展開頁都讀這些變數。
    // 不接牆上的「海報聚焦疊色」（2026-11-06 接過，11-07 使用者讓展開整頁與面板都去掉）。
    const lookVars = useMemo(() => scratchpadLookVars(isDaylight) as React.CSSProperties, [isDaylight]);
    // 底部兩條細紙帶的上下次序：面板與展開整頁共用，展開、收起時每條落在對面同一格。
    const slimOrder = useSlimOrder(TABS, tab);

    // 頁簽下面的那一頁（列表、畫布或播放歷史）：左緣面板與展開後的畫布共用。
    const tabPanel = (
        <div
            className="scratchpad-panel"
            // 一塊有名字的區域（沒有頁籤：資訊條與細紙帶換頁）。Tab 換頁後焦點落在這裡（cycleTab）。
            role="region"
            id="scratchpad-panel"
            tabIndex={-1}
            aria-label={t(PAGE_TITLE_KEYS[tab])}
        >
            {/* 換頁：舊的一頁往上淡出，新的一頁從下面升上來（PAGE_VARIANTS）。先退後進（mode wait），
                兩頁不同時在場，列表與畫布各自的尺寸量得準。降級動效時只淡入淡出。 */}
            <AnimatePresence initial={false} mode="wait" custom={calm}>
                <motion.div
                    key={tab}
                    className="scratchpad-panel-page"
                    data-page={tab}
                    custom={calm}
                    variants={PAGE_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                >
                    {tab === 'comments' ? (
                        <ScratchpadComments playback={playback} expanded={isExpanded} onCollapse={collapseCanvas} />
                    ) : tab === 'history' ? (
                        <>
                            {!isExpanded && <p className="scratchpad-hint">{t('scratchpad.historyHint')}</p>}
                            <ScratchpadHistory playback={playback} expanded={isExpanded} onCollapse={collapseCanvas} />
                        </>
                    ) : tab === 'queue' ? (
                        <>
                            {!isExpanded && <p className="scratchpad-hint">{t('scratchpad.queueHint')}</p>}
                            <ScratchpadQueue queue={queue} expanded={isExpanded} onCollapse={collapseCanvas} />
                        </>
                    ) : (
                        <>
                            {!isExpanded && <p className="scratchpad-hint">{t('scratchpad.hint')}</p>}
                            {entries.length === 0 ? (
                                <div className="scratchpad-empty">
                                    <NotebookPen aria-hidden="true" />
                                    <p>{t('scratchpad.empty')}</p>
                                </div>
                            ) : isExpanded ? (
                                <>
                                    <ScratchpadBandActions>{footer}</ScratchpadBandActions>
                                    <ScratchpadCanvas
                                        groups={canvasGroups}
                                        freshKeys={freshKeys}
                                        variant="note"
                                        spacing={NOTE_SPACING}
                                        tilt={tilt}
                                        side={notesSide}
                                        ariaLabel={t('scratchpad.title')}
                                        playLabel={t('scratchpad.play')}
                                        onPlay={actions.play}
                                        onMove={actions.move}
                                        onDelete={removeEntries}
                                        selectionActions={notesSelectionActions}
                                        onEscape={collapseCanvas}
                                        onComment={commentOn}
                                        commentLabel={t('songNotes.openComments')}
                                    />
                                </>
                            ) : (
                                <>
                                    <ScratchpadList groups={groups} freshKeys={freshKeys} actions={actions} listRef={listRef} noteLines={noteLines} />
                                    {footer}
                                </>
                            )}
                        </>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    );

    return (
        <div
            className={`scratchpad-root${isDaylight ? ' is-daylight' : ''}${isCovered ? ' is-covered' : ''}${calm ? ' is-calm' : ''}`}
            style={lookVars}
        >
            {!isOpen && !isHandleHidden && showHandle && (
                <ScratchpadEdge
                    handleStyle={handleStyle}
                    position={handlePosition}
                    count={entries.length}
                    pulsing={pulsing}
                    title={t('scratchpad.title')}
                    label={handleLabel}
                    hint={handleTitle}
                    onToggle={toggleOpen}
                    onPositionCommit={setHandlePosition}
                    handleRef={handleRef}
                />
            )}

            {/* 左緣的面板與展開整頁各是一層：展開、收回時兩層同時在場——展開時紗淡上來，這一頁的資訊條從面板頂上那條長出來、
                紙轉過去，面板在紗底下待一會兒再淡掉；收回時資訊條縮回面板頂上那條、紙轉回來、紗淡掉，面板已經在原位等著
                （ScratchpadSheet 的檔案頭）。 */}
            <AnimatePresence custom={{ toSheet: isExpanded } satisfies PanelMotionCustom}>
                {isOpen && !isExpanded && (
                    <motion.aside
                        key="scratchpad-panel"
                        className="scratchpad-drawer is-panel"
                        data-page={tab}
                        data-testid="scratchpad-drawer"
                        data-ponder="scratchpad"
                        aria-label={t('scratchpad.title')}
                        custom={{ toSheet: isExpanded, returning: panelReturns && !calm } satisfies PanelMotionCustom}
                        variants={PANEL_VARIANTS}
                        initial={panelReturns && !calm ? 'returning' : 'away'}
                        animate="shown"
                        exit="gone"
                        onKeyDown={handleKeyDown}
                    >
                        <ScratchpadPanel
                            tab={tab}
                            notesCount={entries.length}
                            queueCount={queueLength}
                            commentsCount={commentsCount}
                            slimOrder={slimOrder}
                            onSelectTab={setTab}
                            onClose={() => setOpen(false)}
                            expandLabel={expandLabel}
                            expandDisabled={tab === 'notes' && entries.length === 0}
                            onExpand={() => setExpanded(true)}
                            expandRef={toggleCanvasRef}
                            showIntro={tab !== 'comments'}
                        >
                            {tabPanel}
                        </ScratchpadPanel>
                    </motion.aside>
                )}
            </AnimatePresence>
            {/* 標籤小浮層（整理標籤、批次打標籤）：貼著開啟它的按鈕，fixed。 */}
            {isOpen && <ScratchpadTagPopovers />}
            <AnimatePresence>
                {isOpen && isExpanded && (
                    <motion.aside
                        ref={drawerRef}
                        key="scratchpad-sheet"
                        className="scratchpad-drawer is-expanded"
                        data-page={tab}
                        data-testid="scratchpad-drawer"
                        data-ponder="scratchpad"
                        aria-label={t('scratchpad.title')}
                        // 整頁自己不淡入：紗、紙、資訊條各管各的（ScratchpadSheet）。收回時等資訊條落回面板頂上那條、紙轉回來，
                        // 最後一下才淡掉（那時條與面板那條疊在一處，看不出來）；也給裡面各層的退場兜個底。
                        exit={{ opacity: 0, transition: { duration: calm ? 0.12 : 0.08, delay: calm ? 0 : 0.42 } }}
                        onKeyDown={handleKeyDown}
                    >
                        <ScratchpadSheet
                            tab={tab}
                            notesCount={entries.length}
                            queueCount={queueLength}
                            commentsCount={commentsCount}
                            tilt={tilt}
                            calm={calm}
                            slimOrder={slimOrder}
                            onOpenPage={openPage}
                            onCollapse={collapseCanvas}
                            collapseLabel={t('scratchpad.collapseCanvas')}
                            onShowOverview={() => setShowOverview(true)}
                            overview={showOverview ? ((sheetWidth, viewHeight) => (
                                <ScratchpadOverview
                                    playback={playback}
                                    queue={queue}
                                    tilt={tilt}
                                    sheetWidth={sheetWidth}
                                    viewHeight={viewHeight}
                                    onOpenPage={openPage}
                                    onEscape={collapseCanvas}
                                />
                            )) : null}
                        >
                            {tabPanel}
                        </ScratchpadSheet>
                    </motion.aside>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ScratchpadHost;
