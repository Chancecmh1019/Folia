// src/services/foliaPlaylist/foliaPlaylistBroadcast.ts
// 歌單被改了這件事在視窗之間怎麼傳：一個視窗的寫事務提交之後，在 BroadcastChannel 上說一聲「哪幾張歌單變了」
// （只有歌單 id 和「列表變沒變」，不帶條目、歌名或任何內容），別的視窗（主視窗、遙控視窗……都是同一個源）聽到後
// 自己去庫裡重讀。這裡只管傳話：不讀寫資料庫，聽到的話也只交給本視窗的訂閱者，絕不再往頻道上發——
// 所以兩個視窗不會互相觸發：只有寫事務會發話，而聽到話之後做的只是讀。
//
// - 自己發的不處理：BroadcastChannel 本來就不把話送回發話的那個物件；話裡另帶著發話者的記號，記號是自己的也丟掉
//   （同一個窗口裡這個模組要是被裝了兩份，兩份會各開一個頻道）。
// - 連發合併：聽到的話攢一小會兒（REMOTE_COALESCE_MS）再一起交出去，歌單 id 併成一份。
// - 話是不可信的輸入（同源的別的頁面、以後的版本都能往這個頻道上發）：照形狀校驗；看不懂的、id 太多的，
//   一律當成「不知道哪張變了」（all），訂閱者全部重讀——多讀一次無害，漏讀才是問題。

/** 頻道名。 */
export const FOLIA_PLAYLISTS_CHANNEL = 'folia-playlists-changed';
/** 聽到別的視窗的話之後攢這麼久再交給訂閱者（毫秒）。 */
export const FOLIA_REMOTE_COALESCE_MS = 40;
/** 一句話裡最多帶這麼多個歌單 id；再多就只說「都變了」。 */
const MAX_IDS = 256;
const MAX_ID_LENGTH = 128;

/** 別的視窗傳來的改動。all：不知道具體哪張，全部當成變了。 */
export type FoliaRemoteChange = { playlistIds: readonly string[]; list: boolean; all: boolean };

type Wire = { v: 1; from: string; playlistIds?: string[]; list?: boolean; all?: boolean };

/** BroadcastChannel 裡用到的那一點；單測換成記憶體裡的假頻道。 */
export type FoliaBroadcastChannelLike = {
    postMessage(message: unknown): void;
    close(): void;
    onmessage: ((event: { data: unknown }) => void) | null;
};

export type FoliaBroadcastChannelFactory = (name: string) => FoliaBroadcastChannelLike;

// 單測（Vitest 的測試檔案跑在同一個程序的幾個執行緒裡，Node 自帶的 BroadcastChannel 會跨執行緒串話）預設不開頻道，
// 要測的用例自己換一個假的進來。
const defaultFactory: FoliaBroadcastChannelFactory | null = (
    import.meta.env.MODE !== 'test' && typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
        ? name => new BroadcastChannel(name) as unknown as FoliaBroadcastChannelLike
        : null
);

const newSenderId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

const state: {
    factory: FoliaBroadcastChannelFactory | null;
    channel: FoliaBroadcastChannelLike | null;
    senderId: string;
    handler: ((change: FoliaRemoteChange) => void) | null;
    pendingIds: Set<string>;
    pendingList: boolean;
    pendingAll: boolean;
    timer: ReturnType<typeof setTimeout> | null;
} = {
    factory: defaultFactory,
    channel: null,
    senderId: newSenderId(),
    handler: null,
    pendingIds: new Set(),
    pendingList: false,
    pendingAll: false,
    timer: null,
};

const flush = (): void => {
    state.timer = null;
    const change: FoliaRemoteChange = {
        // 說了「都變了」就不用再點名。
        playlistIds: state.pendingAll ? [] : [...state.pendingIds],
        list: state.pendingList || state.pendingAll,
        all: state.pendingAll,
    };
    state.pendingIds = new Set();
    state.pendingList = false;
    state.pendingAll = false;
    state.handler?.(change);
};

const receive = (data: unknown): void => {
    const message = (data && typeof data === 'object' ? data : {}) as Partial<Wire>;
    if (message.from === state.senderId) return;
    const ids = Array.isArray(message.playlistIds) ? message.playlistIds as unknown[] : null;
    const understood = message.v === 1 && message.all !== true && ids !== null && ids.length <= MAX_IDS
        && ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH)
        && (message.list === undefined || typeof message.list === 'boolean');
    if (understood) {
        for (const id of ids as string[]) state.pendingIds.add(id);
        if (message.list === true) state.pendingList = true;
        // 攢著的 id 多到沒意義了：改說「都變了」。
        if (state.pendingIds.size > MAX_IDS) state.pendingAll = true;
    } else {
        state.pendingAll = true;
    }
    state.timer ??= setTimeout(flush, FOLIA_REMOTE_COALESCE_MS);
};

const openChannel = (): FoliaBroadcastChannelLike | null => {
    if (state.channel || !state.factory) return state.channel;
    try {
        const channel = state.factory(FOLIA_PLAYLISTS_CHANNEL);
        channel.onmessage = event => {
            receive(event.data);
        };
        state.channel = channel;
    } catch (error) {
        // 開不了頻道（環境不給）：別的視窗要等自己下次重讀才看到改動，本視窗照常。
        console.warn('[FoliaPlaylist] Could not open the cross-window channel', error);
        state.factory = null;
    }
    return state.channel;
};

/** 開始聽別的視窗的改動（只有一個聽的人：儲存層，它再轉給本視窗的訂閱者）。 */
export const listenFoliaPlaylistsBroadcast = (handler: (change: FoliaRemoteChange) => void): void => {
    state.handler = handler;
    openChannel();
};

/** 本視窗的一個寫事務提交之後叫：告訴別的視窗哪幾張歌單變了。發不出去只記日誌，不影響這次寫。 */
export const announceFoliaPlaylistsChange = (change: { playlistIds: readonly string[]; list: boolean }): void => {
    const channel = openChannel();
    if (!channel) return;
    const tooMany = change.playlistIds.length > MAX_IDS;
    const message: Wire = tooMany
        ? { v: 1, from: state.senderId, all: true }
        : { v: 1, from: state.senderId, playlistIds: [...change.playlistIds], list: change.list };
    try {
        channel.postMessage(message);
    } catch (error) {
        console.warn('[FoliaPlaylist] Could not tell other windows about a change', error);
    }
};

/**
 * 單測用：換一個頻道的造法（null：不開頻道），並把這個模組當成一個剛開啟的視窗（關掉舊頻道、丟掉攢著的話、
 * 換一個發話者記號）。聽的人不動。
 */
export const resetFoliaPlaylistsBroadcast = (factory: FoliaBroadcastChannelFactory | null = defaultFactory): void => {
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;
    state.pendingIds = new Set();
    state.pendingList = false;
    state.pendingAll = false;
    state.channel?.close();
    state.channel = null;
    state.factory = factory;
    state.senderId = newSenderId();
    if (state.handler) openChannel();
};
