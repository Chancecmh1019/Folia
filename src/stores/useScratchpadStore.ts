import { create } from 'zustand';
import i18n from '../i18n/config';
import type { SongResult } from '../types';
import { getPlaybackSongKey, getPlaybackSourceRef, isStagePlaybackSong } from '../utils/appPlaybackGuards';
import { toStoredSongSnapshot } from '../utils/songSnapshot';
import { getStoredString, setStoredString } from './storagePrimitives';
import { setStatusMessage } from './useStatusMessageStore';

// src/stores/useScratchpadStore.ts
// 速記簿（左側抽屜）的內容與開合：一個本機的、跨來源的歌曲暫存區，和播放佇列分開（放進來不動正在播的佇列），
// 也和歌單分開（不在任何平臺上建東西）。Bravais、命令面板、抽屜三處都要寫它，所以放在這裡。
// 設計稿見 plan/scratchpad-spec.md。條目按加入先後追加（記事本語義），按 getPlaybackSongKey 去重；
// 存進 localStorage（同步讀，啟動就有，不隨「清除快取」消失），本地歌只留 localRef，和上次佇列的持久化一樣。
// 介面按來源分組（scratchpadGroupKey）：一組只有一個來源，組內的順序就是條目在整本里的先後，組內排序只改這一組
// 佔著的那些位置（moveWithinGroup），別的組的條目不動。

export const SCRATCHPAD_STORAGE_KEY = 'folia_scratchpad_entries';
/** 滿了拒收而不擠掉舊的：裡面是使用者自己攢的東西。 */
export const SCRATCHPAD_CAPACITY = 1000;

/** 條目是從哪收來的（抽屜裡的一行小字）；沒有就不寫。 */
export type ScratchpadOrigin = { label: string };

export type ScratchpadEntry = {
    /** getPlaybackSongKey：去重與行的身份。 */
    key: string;
    song: SongResult;
    addedAt: number;
    origin?: ScratchpadOrigin;
};

type StoredScratchpad = { version: 1; entries: ScratchpadEntry[] };

export type ScratchpadAddResult = {
    added: number;
    duplicates: number;
    rejected: number;
    /** 收下了，但存檔沒寫進去（只在 store 的 add 裡設）。 */
    unsaved?: boolean;
};

/** 存下來的樣子（和 Folia 聚合歌單的條目同一個函式）：本地歌只留 songId 引用，舞臺歌不收。 */
export const toScratchpadSong = toStoredSongSnapshot;

/** 把 songs 追加到 entries 後面：已在裡面的、舞臺歌、超出容量的都不收。純函式，單測直接測它。 */
export const appendScratchpadEntries = (
    entries: readonly ScratchpadEntry[],
    songs: readonly SongResult[],
    options: { origin?: ScratchpadOrigin; now?: number; capacity?: number } = {},
): { entries: ScratchpadEntry[]; result: ScratchpadAddResult } => {
    const capacity = options.capacity ?? SCRATCHPAD_CAPACITY;
    const now = options.now ?? Date.now();
    const keys = new Set(entries.map(entry => entry.key));
    const next = [...entries];
    const result: ScratchpadAddResult = { added: 0, duplicates: 0, rejected: 0 };
    for (const song of songs) {
        if (isStagePlaybackSong(song)) {
            result.rejected += 1;
            continue;
        }
        const key = getPlaybackSongKey(song);
        if (keys.has(key)) {
            result.duplicates += 1;
            continue;
        }
        if (next.length >= capacity) {
            result.rejected += 1;
            continue;
        }
        keys.add(key);
        next.push({ key, song: toScratchpadSong(song), addedAt: now, ...(options.origin ? { origin: options.origin } : {}) });
        result.added += 1;
    }
    return { entries: next, result };
};

/** 條目所在的組：線上歌按平臺，本地、Navidrome 各一組。 */
export const scratchpadGroupKey = (song: SongResult): string => {
    const source = getPlaybackSourceRef(song);
    return source.kind === 'online' ? `online:${source.providerId}` : source.kind;
};

export type ScratchpadGroup = { key: string; entries: ScratchpadEntry[] };

/** 按來源分組，組按第一次出現的先後排，組內保持整本里的順序。 */
export const groupScratchpadEntries = (entries: readonly ScratchpadEntry[]): ScratchpadGroup[] => {
    const groups = new Map<string, ScratchpadEntry[]>();
    for (const entry of entries) {
        const key = scratchpadGroupKey(entry.song);
        const group = groups.get(key);
        if (group) group.push(entry);
        else groups.set(key, [entry]);
    }
    return [...groups].map(([key, groupEntries]) => ({ key, entries: groupEntries }));
};

/**
 * 組內挪動：把 movingKeys（按它們原來的先後）挪到組內的 targetIndex（以挪走之後的組為準）。
 * 只改這一組在整本里佔的位置，別的組的條目原地不動；不在組裡的 key 忽略。
 */
export const moveWithinGroup = (
    entries: readonly ScratchpadEntry[],
    groupKey: string,
    movingKeys: readonly string[],
    targetIndex: number,
): ScratchpadEntry[] => {
    const slots: number[] = [];
    const group: ScratchpadEntry[] = [];
    entries.forEach((entry, index) => {
        if (scratchpadGroupKey(entry.song) !== groupKey) return;
        slots.push(index);
        group.push(entry);
    });
    const moving = new Set(movingKeys);
    const moved = group.filter(entry => moving.has(entry.key));
    if (moved.length === 0) return [...entries];
    const rest = group.filter(entry => !moving.has(entry.key));
    const at = Math.max(0, Math.min(targetIndex, rest.length));
    const reordered = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
    const next = [...entries];
    slots.forEach((slot, index) => {
        next[slot] = reordered[index];
    });
    return next;
};

/** 讀存檔：壞的、版本不認識的當空；每條至少要有 key 與 song。 */
export const parseStoredScratchpad = (raw: string | null): ScratchpadEntry[] => {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw) as Partial<StoredScratchpad>;
        if (parsed?.version !== 1 || !Array.isArray(parsed.entries)) return [];
        return parsed.entries.filter((entry): entry is ScratchpadEntry => (
            Boolean(entry) && typeof entry.key === 'string' && Boolean(entry.song) && typeof entry.addedAt === 'number'
        ));
    } catch (error) {
        console.warn('[Scratchpad] stored entries are unreadable, starting empty', error);
        return [];
    }
};

const readEntries = () => parseStoredScratchpad(getStoredString(SCRATCHPAD_STORAGE_KEY, ''));

/** 寫存檔；寫不進去（超配額）時返回 false：介面上的條目這次還在，重啟後就沒了，要告訴使用者。 */
const writeEntries = (entries: ScratchpadEntry[]): boolean => {
    try {
        const stored: StoredScratchpad = { version: 1, entries };
        setStoredString(SCRATCHPAD_STORAGE_KEY, JSON.stringify(stored));
        return true;
    } catch (error) {
        console.warn('[Scratchpad] failed to save entries', error);
        setStatusMessage({ type: 'error', text: i18n.t('scratchpad.saveFailed') });
        return false;
    }
};

/**
 * 抽屜的四頁：速記簿本身、播放歷史（探索頁「最近播放」那份記錄）、當前的播放佇列，以及歌曲的本地評論
 * （標籤、評論、時間軸註釋；資料單獨長期存，見 src/components/song-notes/）。
 */
export type ScratchpadTab = 'notes' | 'history' | 'queue' | 'comments';

type ScratchpadState = {
    entries: ScratchpadEntry[];
    isOpen: boolean;
    /** 抽屜開在哪一頁（不存：這次執行裡收起再開啟還在原來那頁）。 */
    tab: ScratchpadTab;
    /** 抽屜展開（不存：每次開啟都從列表開始）。三頁展開都是卡片畫布：速記簿按來源分組，播放歷史一天一組穿一條時間軸，播放佇列穿一條帶箭頭的線。 */
    isExpanded: boolean;
    /**
     * 首頁層裡開著一個層級蓋不過抽屜的彈窗（本地實體、歌曲資訊、手動匹配）：速記簿整個藏起來，關了再回來。
     * 那幾個彈窗在首頁層（App 裡 z-10 的層疊上下文）裡，抽屜在它外面，只能這樣讓路；由掛它們的 GridViewOverlayHost 報。
     */
    isCovered: boolean;
    /** 每收進一批加一：把手據此閃一下，開著的抽屜據此滾到新行。 */
    addNonce: number;
    setOpen: (isOpen: boolean) => void;
    toggleOpen: () => void;
    setExpanded: (isExpanded: boolean) => void;
    /** 換頁；展開與否跟著抽屜走，不隨換頁收回。 */
    setTab: (tab: ScratchpadTab) => void;
    setCovered: (isCovered: boolean) => void;
    add: (songs: readonly SongResult[], origin?: ScratchpadOrigin) => ScratchpadAddResult;
    remove: (keys: readonly string[]) => void;
    /** 組內挪動（畫布上拖卡片鬆手）。 */
    move: (groupKey: string, keys: readonly string[], targetIndex: number) => void;
    clear: () => void;
};

export const useScratchpadStore = create<ScratchpadState>((set, get) => ({
    entries: readEntries(),
    isOpen: false,
    tab: 'notes',
    isExpanded: false,
    isCovered: false,
    addNonce: 0,
    // 收起時畫布也收回：下次開啟從列表開始。
    setOpen: isOpen => set(isOpen ? { isOpen } : { isOpen, isExpanded: false }),
    toggleOpen: () => set(state => (state.isOpen ? { isOpen: false, isExpanded: false } : { isOpen: true })),
    setExpanded: isExpanded => set({ isExpanded }),
    setTab: tab => set({ tab }),
    setCovered: isCovered => set(state => (state.isCovered === isCovered ? state : { isCovered })),
    add: (songs, origin) => {
        const { entries, result } = appendScratchpadEntries(get().entries, songs, { origin });
        if (result.added > 0) {
            set(state => ({ entries, addNonce: state.addNonce + 1 }));
            if (!writeEntries(entries)) return { ...result, unsaved: true };
        }
        return result;
    },
    remove: keys => {
        const drop = new Set(keys);
        const entries = get().entries.filter(entry => !drop.has(entry.key));
        set({ entries });
        writeEntries(entries);
    },
    move: (groupKey, keys, targetIndex) => {
        const entries = moveWithinGroup(get().entries, groupKey, keys, targetIndex);
        set({ entries });
        writeEntries(entries);
    },
    clear: () => {
        set({ entries: [] });
        writeEntries([]);
    },
}));

/** 收進速記簿並報一句結果（入口們共用：命令、聚焦卡選單、集合縫）。 */
export const collectToScratchpad = (songs: readonly SongResult[], origin?: ScratchpadOrigin): ScratchpadAddResult => {
    const result = useScratchpadStore.getState().add(songs, origin);
    console.info('[Scratchpad] collect', { requested: songs.length, ...result, origin: origin?.label });
    // 存檔寫失敗時 writeEntries 已經報了錯，不再用「已記進」蓋掉它。
    if (result.added > 0 && !result.unsaved) {
        setStatusMessage({
            type: 'success',
            text: songs.length === 1
                ? i18n.t('scratchpad.addedOne')
                : i18n.t('scratchpad.addedMany', { count: result.added }),
            note: result.duplicates > 0 ? i18n.t('scratchpad.skippedDuplicates', { count: result.duplicates }) : undefined,
        });
    } else if (result.added === 0 && result.duplicates > 0) {
        setStatusMessage({ type: 'info', text: i18n.t(songs.length === 1 ? 'scratchpad.alreadyInOne' : 'scratchpad.alreadyInAll') });
    }
    if (result.rejected > 0 && useScratchpadStore.getState().entries.length >= SCRATCHPAD_CAPACITY) {
        setStatusMessage({ type: 'error', text: i18n.t('scratchpad.full', { count: SCRATCHPAD_CAPACITY }) });
    }
    return result;
};

export const toggleScratchpad = () => useScratchpadStore.getState().toggleOpen();

/** 開啟速記簿，停在「播放佇列」頁、展開成畫布（佇列浮島與播放頁佇列面板上的那顆按鈕）。 */
export const openScratchpadQueueCanvas = () => {
    const state = useScratchpadStore.getState();
    state.setTab('queue');
    state.setExpanded(true);
    state.setOpen(true);
};
