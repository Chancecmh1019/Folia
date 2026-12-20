import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import type { SongResult } from '../../types';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { listenSongNotesBroadcast } from './songNotesBroadcast';
import {
    countSongNotes,
    emitSongNotesChange,
    getSongNote,
    listAllSongNotes,
    listRecentSongNotes,
    listSongNoteTags,
    subscribeSongNotes,
    type SongNoteDetail,
} from './songNotesService';
import type { SongNoteRow, SongNoteSort, SongNoteTag } from './songNotesModel';

// src/components/song-notes/useSongNotesStore.ts
// 評論在介面上的狀態：資料在庫裡（songNotesService），這裡只放
// - version：庫裡的東西變了就加一（本視窗寫了、別的視窗寫了），讀資料的 hook 據此重讀；
// - viewing：速記簿「評論」頁在看哪一首（null 是正在播放的那首；從別處點進來的是那一首，頂上出「回到正在播放」）；
// - drafts：每首歌沒發出去的草稿（換歌時草稿留在原來那首上，不存檔）；
// - sort：評論按寫的時間還是按時間軸排（這次執行裡記著）；
// - composeNonce / composeRequestedAt：命令「寫評論」要輸入框接焦點（輸入框可能還沒掛上，掛上時看要求還新不新鮮；
//   沒有歌可寫時輸入框不出現，過了 COMPOSE_TTL_MS 的要求作廢，不會很久以後突然搶焦點）；
// - tagFocus：展開整頁要滾到哪個標籤組（命令 #標籤、首頁的標籤卡）；nonce 每次加一，同一個標籤再點一次也重新滾過去。

type SongNotesState = {
    version: number;
    viewing: { key: string; song: SongResult } | null;
    drafts: Record<string, string>;
    sort: SongNoteSort;
    composeNonce: number;
    composeRequestedAt: number;
    tagFocus: { key: string; nonce: number } | null;
    bump: () => void;
    /** 看這一首（null：回到正在播放）。 */
    view: (song: SongResult | null) => void;
    setDraft: (key: string, text: string) => void;
    setSort: (sort: SongNoteSort) => void;
    requestCompose: () => void;
    /** 輸入框接了焦點：這一次要求辦完了。返回有沒有待辦的要求。 */
    takeCompose: () => boolean;
    /** 展開整頁滾到這個標籤組。 */
    focusTag: (key: string) => void;
    /** 整頁接過了要求：清掉，以後再展開不再滾過去。 */
    clearTagFocus: () => void;
};

/** tagFocus 的 nonce 一直往上加（要求被清掉之後再來一次也是新的號，整頁的畫布據此重掛）。 */
let tagFocusNonce = 0;

/** 「寫評論」要輸入框接焦點的要求多久內有效：抽屜滑出來、輸入框掛上用不了這麼久。 */
const COMPOSE_TTL_MS = 2000;

export const useSongNotesStore = create<SongNotesState>((set, get) => ({
    version: 0,
    viewing: null,
    drafts: {},
    sort: 'written',
    composeNonce: 0,
    composeRequestedAt: 0,
    tagFocus: null,
    bump: () => set(state => ({ version: state.version + 1 })),
    view: song => set({ viewing: song ? { key: getPlaybackSongKey(song), song } : null }),
    setDraft: (key, text) => set(state => {
        if ((state.drafts[key] ?? '') === text) return state;
        const { [key]: _old, ...rest } = state.drafts;
        return { drafts: text ? { ...rest, [key]: text } : rest };
    }),
    setSort: sort => set({ sort }),
    requestCompose: () => set(state => ({ composeNonce: state.composeNonce + 1, composeRequestedAt: Date.now() })),
    takeCompose: () => {
        const requestedAt = get().composeRequestedAt;
        if (requestedAt === 0) return false;
        set({ composeRequestedAt: 0 });
        return Date.now() - requestedAt < COMPOSE_TTL_MS;
    },
    focusTag: key => set(() => {
        tagFocusNonce += 1;
        return { tagFocus: { key, nonce: tagFocusNonce } };
    }),
    clearTagFocus: () => set({ tagFocus: null }),
}));

// 本視窗寫了、別的視窗寫了，都讓讀資料的 hook 重讀一遍（資料量小：一首歌的評論、最近的幾十首）。
subscribeSongNotes(() => useSongNotesStore.getState().bump());
listenSongNotesBroadcast(change => emitSongNotesChange(change.all ? 'all' : change.songKeys));

/** 讀一首歌的評論（key 為 null 時是空的）；庫裡變了就重讀。loaded：這一首讀完了沒有。 */
export const useSongNote = (key: string | null): SongNoteDetail & { loaded: boolean } => {
    const version = useSongNotesStore(state => state.version);
    const [detail, setDetail] = useState<SongNoteDetail & { key: string | null }>({ key: null, row: null, comments: [] });
    useEffect(() => {
        if (!key) return;
        let alive = true;
        void getSongNote(key).then(next => {
            if (alive) setDetail({ key, ...next });
        });
        return () => {
            alive = false;
        };
    }, [key, version]);
    // 換了一首、新的還沒讀到：不拿上一首的評論充數。
    if (!key || detail.key !== key) return { row: null, comments: [], loaded: !key };
    return { row: detail.row, comments: detail.comments, loaded: true };
};

/** 最近評論過的幾首（新的在前）與一共幾首；庫裡變了就重讀。 */
export const useRecentSongNotes = (limit: number, enabled = true): { rows: SongNoteRow[]; total: number } => {
    const version = useSongNotesStore(state => state.version);
    const [state, setState] = useState<{ rows: SongNoteRow[]; total: number }>({ rows: [], total: 0 });
    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        void Promise.all([listRecentSongNotes(limit), countSongNotes()]).then(([rows, total]) => {
            if (alive) setState({ rows, total });
        });
        return () => {
            alive = false;
        };
    }, [enabled, limit, version]);
    return state;
};

/** 全部標籤（key → 標籤），按先後；庫裡變了就重讀。行上只存標籤的 key，寫法從這裡取。 */
export const useSongNoteTags = (enabled = true): ReadonlyMap<string, SongNoteTag> => {
    const version = useSongNotesStore(state => state.version);
    const [tags, setTags] = useState<ReadonlyMap<string, SongNoteTag>>(() => new Map());
    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        void listSongNoteTags().then(list => {
            if (alive) setTags(new Map(list.map(tag => [tag.key, tag])));
        });
        return () => {
            alive = false;
        };
    }, [enabled, version]);
    return tags;
};

/** 一共有幾首歌寫過評論或打過標籤（資訊條、細紙帶上的計數）；庫裡變了就重讀。 */
export const useSongNotesCount = (): number => {
    const version = useSongNotesStore(state => state.version);
    const [count, setCount] = useState(0);
    useEffect(() => {
        let alive = true;
        void countSongNotes().then(next => {
            if (alive) setCount(next);
        });
        return () => {
            alive = false;
        };
    }, [version]);
    return count;
};

// 全部的歌與標籤：幾處同時要（展開整頁、另外三頁卡片上的標籤小條、首頁的標籤頁籤），同一個 version 只讀一次庫。
type AllSongNotes = { rows: SongNoteRow[]; tags: SongNoteTag[] };
const EMPTY_ALL: AllSongNotes = { rows: [], tags: [] };
const EMPTY_LOADED = { ...EMPTY_ALL, loaded: true };
let allCache: { version: number; promise: Promise<AllSongNotes>; value?: AllSongNotes } | null = null;
const readAll = (version: number): Promise<AllSongNotes> => {
    if (allCache?.version !== version) {
        const entry: NonNullable<typeof allCache> = {
            version,
            promise: Promise.all([listAllSongNotes(), listSongNoteTags()]).then(([rows, tags]) => {
                entry.value = { rows, tags };
                return entry.value;
            }),
        };
        allCache = entry;
    }
    return allCache.promise;
};
/** 這個版本已經讀到的（新掛上的元件先拿它畫，不先畫一幀空的）。 */
const readAllNow = (version: number): AllSongNotes | null => (allCache?.version === version ? allCache.value ?? null : null);

/**
 * 全部寫過評論或打過標籤的歌（新的在前）和全部標籤（按先後）；庫裡變了就重讀。enabled 為 false 時不讀、給空的。
 * loaded：讀到過了（冷啟動第一次讀庫之前是 false，介面別先畫「還沒有」）。
 */
export const useAllSongNotes = (enabled = true): AllSongNotes & { loaded: boolean } => {
    const version = useSongNotesStore(state => state.version);
    const [state, setState] = useState<AllSongNotes & { version: number }>(() => {
        const ready = readAllNow(version);
        return ready ? { ...ready, version } : { ...EMPTY_ALL, version: -1 };
    });
    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        void readAll(version).then(next => {
            if (alive) setState(current => (current.version === version && current.rows === next.rows ? current : { ...next, version }));
        });
        return () => {
            alive = false;
        };
    }, [enabled, version]);
    if (!enabled) return EMPTY_LOADED;
    return { rows: state.rows, tags: state.tags, loaded: state.version !== -1 };
};

/** 按歌的 key 查它的評論摘要（另外三頁的卡片、行上畫標籤小條）。 */
export const useSongNoteIndex = (enabled = true): ReadonlyMap<string, SongNoteRow> => {
    const { rows } = useAllSongNotes(enabled);
    return useMemo(() => new Map(rows.map(row => [row.key, row])), [rows]);
};
