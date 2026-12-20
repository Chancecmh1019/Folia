// src/components/song-notes/songNotesBroadcast.ts
// 評論被改了這件事在視窗之間怎麼傳（照 foliaPlaylistBroadcast.ts 的寫法，簡化）：一個視窗的寫事務提交之後，
// 在 BroadcastChannel 上說一聲「哪幾首歌的評論變了」（只有歌的 key，不帶評論內容），別的視窗聽到後自己去庫裡重讀。
// 只有寫事務會發話，聽到話之後做的只是讀，所以兩個視窗不會互相觸發。自己發的不處理；看不懂的話當成「都變了」。

export const SONG_NOTES_CHANNEL = 'folia-song-notes-changed';
const COALESCE_MS = 40;
const MAX_KEYS = 256;
const MAX_KEY_LENGTH = 512;

/** 別的視窗傳來的改動。all：不知道具體哪首，全部重讀。 */
export type SongNotesRemoteChange = { songKeys: readonly string[]; all: boolean };

type Wire = { v: 1; from: string; songKeys?: string[]; all?: boolean };

export type SongNotesChannelLike = {
    postMessage(message: unknown): void;
    close(): void;
    onmessage: ((event: { data: unknown }) => void) | null;
};

// 單測不開頻道（Node 自帶的 BroadcastChannel 會在測試執行緒之間串話）。
const defaultFactory: ((name: string) => SongNotesChannelLike) | null = (
    import.meta.env.MODE !== 'test' && typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
        ? name => new BroadcastChannel(name) as unknown as SongNotesChannelLike
        : null
);

const state: {
    factory: ((name: string) => SongNotesChannelLike) | null;
    channel: SongNotesChannelLike | null;
    senderId: string;
    handler: ((change: SongNotesRemoteChange) => void) | null;
    pending: Set<string>;
    pendingAll: boolean;
    timer: ReturnType<typeof setTimeout> | null;
} = {
    factory: defaultFactory,
    channel: null,
    senderId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
    handler: null,
    pending: new Set(),
    pendingAll: false,
    timer: null,
};

const flush = (): void => {
    state.timer = null;
    const change: SongNotesRemoteChange = { songKeys: state.pendingAll ? [] : [...state.pending], all: state.pendingAll };
    state.pending = new Set();
    state.pendingAll = false;
    state.handler?.(change);
};

const receive = (data: unknown): void => {
    const message = (data && typeof data === 'object' ? data : {}) as Partial<Wire>;
    if (message.from === state.senderId) return;
    const keys = Array.isArray(message.songKeys) ? message.songKeys as unknown[] : null;
    const understood = message.v === 1 && message.all !== true && keys !== null && keys.length <= MAX_KEYS
        && keys.every(key => typeof key === 'string' && key.length > 0 && key.length <= MAX_KEY_LENGTH);
    if (understood) {
        for (const key of keys as string[]) state.pending.add(key);
        if (state.pending.size > MAX_KEYS) state.pendingAll = true;
    } else {
        state.pendingAll = true;
    }
    state.timer ??= setTimeout(flush, COALESCE_MS);
};

const openChannel = (): SongNotesChannelLike | null => {
    if (state.channel || !state.factory) return state.channel;
    try {
        const channel = state.factory(SONG_NOTES_CHANNEL);
        channel.onmessage = event => receive(event.data);
        state.channel = channel;
    } catch (error) {
        console.warn('[SongNotes] Could not open the cross-window channel', error);
        state.factory = null;
    }
    return state.channel;
};

/** 開始聽別的視窗的改動（只有一個聽的人：useSongNotesStore）。 */
export const listenSongNotesBroadcast = (handler: (change: SongNotesRemoteChange) => void): void => {
    state.handler = handler;
    openChannel();
};

/** 本視窗的寫事務提交之後叫：告訴別的視窗哪幾首歌的評論變了。發不出去只記日誌。 */
export const announceSongNotesChange = (songKeys: readonly string[] | 'all'): void => {
    const channel = openChannel();
    if (!channel) return;
    // 'all'：改的是標籤本身（改名、合併、刪除、換先後）或一大批歌，別的視窗全部重讀。
    const message: Wire = songKeys === 'all' || songKeys.length > MAX_KEYS
        ? { v: 1, from: state.senderId, all: true }
        : { v: 1, from: state.senderId, songKeys: [...songKeys] };
    try {
        channel.postMessage(message);
    } catch (error) {
        console.warn('[SongNotes] Could not tell other windows about a change', error);
    }
};

/** 單測用：換一個頻道的造法，並當成一個剛開啟的視窗。 */
export const resetSongNotesBroadcast = (factory: ((name: string) => SongNotesChannelLike) | null = defaultFactory): void => {
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;
    state.pending = new Set();
    state.pendingAll = false;
    state.channel?.close();
    state.channel = null;
    state.factory = factory;
    state.senderId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    if (state.handler) openChannel();
};
