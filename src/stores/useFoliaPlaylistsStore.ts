import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import {
    getFoliaPlaylist,
    getFoliaPlaylistEntryKeys,
    getFoliaPlaylistSummaries,
    subscribeFoliaPlaylists,
    type FoliaPlaylistsChange,
} from '../services/foliaPlaylist/foliaPlaylistService';
import type { FoliaPlaylist, FoliaPlaylistSummary } from '../types/foliaPlaylist';

// src/stores/useFoliaPlaylistsStore.ts
// Folia 聚合歌單在記憶體裡的那一份：介面都讀這裡，不各自去讀資料庫。不存任何設定（歌單本身在 IndexedDB，
// 見 src/services/foliaPlaylist/）。服務裡每次寫完會叫一聲，這裡跟著重讀，所以改歌單的地方不用再手動重新整理；
// 別的視窗（遙控視窗等）寫的也會叫到這裡（經 BroadcastChannel，見 foliaPlaylistBroadcast.ts），同樣只是重讀。
// 常駐的只有歌單的摘要（名字、條目數、自動封面要的一點東西）和「我喜歡的音樂」裡的 key（紅心的點亮狀態）；
// 一張歌單的條目用 useFoliaPlaylistContent 按需讀，用完就放掉。

type FoliaPlaylistsState = {
    /** 歌單的摘要，按顯示的先後；第一次讀完之前是空的。 */
    playlists: FoliaPlaylistSummary[];
    /** 「我喜歡的音樂」裡全部條目的 key。只在那張歌單變了的時候重讀（讀的是主鍵，不讀條目）。 */
    favoriteKeys: ReadonlySet<string>;
    /** 讀過至少一次（空列表和還沒讀分得開）。 */
    isLoaded: boolean;
    /**
     * 重讀一遍（曲庫變了、啟動時叫它：順手把本地歌的條目對著曲庫修一遍）。正在讀的時候再叫，會在這一次讀完後再讀一次，
     * 兩次呼叫拿到同一個 promise。讀失敗只記日誌，保留上一份。
     */
    refresh: () => Promise<void>;
};

const NO_KEYS: ReadonlySet<string> = new Set();
// repair：下一次讀要不要對著曲庫修條目（要讀整張曲庫表）。歌單自己的寫引起的重讀不用修；第一次讀、外面叫 refresh 才修。
const pending: { inFlight: Promise<void> | null; again: boolean; favoriteStale: boolean; repair: boolean } = {
    inFlight: null, again: false, favoriteStale: true, repair: true,
};
// 歌單被寫了之後的重讀（不修條目）；store 建好時接上。
let rereadAfterWrite: () => void = () => {};

export const useFoliaPlaylistsStore = create<FoliaPlaylistsState>((set, get) => {
    const readOnce = async (): Promise<void> => {
        const repair = pending.repair;
        pending.repair = false;
        try {
            const playlists = await getFoliaPlaylistSummaries({ repair });
            const favorite = playlists.find(playlist => playlist.isFavorite);
            const before = get().playlists.find(playlist => playlist.isFavorite);
            // 寫（這個視窗的，或別的視窗傳來的）會點名改了哪張；沒傳到的（頻道開不了）看摘要變沒變。
            const readKeys = pending.favoriteStale || favorite?.id !== before?.id || favorite?.updatedAt !== before?.updatedAt
                || favorite?.entryCount !== before?.entryCount;
            pending.favoriteStale = false;
            const favoriteKeys = readKeys ? new Set(favorite ? await getFoliaPlaylistEntryKeys(favorite.id) : []) : get().favoriteKeys;
            set({ playlists, favoriteKeys, isLoaded: true });
        } catch (error) {
            pending.favoriteStale = true;
            pending.repair ||= repair;
            console.error('[FoliaPlaylist] Failed to load playlists', error);
        }
    };
    // 讀的時候又有人叫過：讀完再讀一次，直到沒人叫為止。
    const takeAgain = (): boolean => {
        const again = pending.again;
        pending.again = false;
        return again;
    };
    const readUntilSettled = async (): Promise<void> => {
        await readOnce();
        while (takeAgain()) await readOnce();
        // 和上面那次 takeAgain 在同一段同步程式碼裡清掉：之後再叫 refresh 的人會開新的一輪，不會拿到一個不再讀的 promise。
        pending.inFlight = null;
    };
    const start = (): Promise<void> => {
        if (pending.inFlight) {
            pending.again = true;
            return pending.inFlight;
        }
        const run = readUntilSettled();
        pending.inFlight = run;
        return run;
    };
    rereadAfterWrite = () => {
        void start();
    };
    return {
        playlists: [],
        favoriteKeys: NO_KEYS,
        isLoaded: false,
        refresh: () => {
            pending.repair = true;
            return start();
        },
    };
});

subscribeFoliaPlaylists((change: FoliaPlaylistsChange) => {
    const favoriteId = useFoliaPlaylistsStore.getState().playlists.find(playlist => playlist.isFavorite)?.id;
    if (favoriteId === undefined || change.all || change.playlistIds.includes(favoriteId)) pending.favoriteStale = true;
    // 還沒讀過第一次（pending.repair 還是 true）也沒關係：那一次照樣會修。
    rereadAfterWrite();
});

/** 一張歌單的摘要（按 id）；沒有或還沒讀到是 null。 */
export const useFoliaPlaylist = (playlistId: string | null | undefined): FoliaPlaylistSummary | null => (
    useFoliaPlaylistsStore(state => (playlistId ? state.playlists.find(playlist => playlist.id === playlistId) ?? null : null))
);

/** 固定的那張「我喜歡的音樂」的摘要。 */
export const useFavoriteFoliaPlaylist = (): FoliaPlaylistSummary | null => (
    useFoliaPlaylistsStore(state => state.playlists.find(playlist => playlist.isFavorite) ?? null)
);

/**
 * 一張歌單連同它的全部條目，按需讀：playlistId 是 null 就不讀。這張歌單被改了（這個窗口裡的寫、別的視窗傳來的寫，或者摘要變了）會重讀。
 * 還沒讀到、歌單不存在都是 null（isLoaded 分得開）；讀失敗是 isFailed（錯誤在日誌裡，歌單再被改時會再讀）。
 * 元件解除安裝、換了歌單，讀出來的那份就放掉，不常駐。
 */
export const useFoliaPlaylistContent = (
    playlistId: string | null | undefined,
): { playlist: FoliaPlaylist | null; isLoaded: boolean; isFailed: boolean } => {
    const [content, setContent] = useState<{ id: string; playlist: FoliaPlaylist | null; failed?: boolean } | null>(null);
    // 別的視窗改了這張歌單而話沒傳到（頻道開不了）：摘要跟著列表重讀時會變，拿它當重讀的訊號。
    const stamp = useFoliaPlaylistsStore(state => {
        const summary = playlistId ? state.playlists.find(playlist => playlist.id === playlistId) : undefined;
        return summary ? `${summary.updatedAt}:${summary.entryCount}` : '';
    });
    // 當前這張歌單的讀法（下面第二個 effect 用）：reading 是正在讀，stamp 是上一次讀到的那份對應的摘要記號。
    const reader = useRef<{ read: () => void; reading: boolean; stamp: string | null } | null>(null);
    useEffect(() => {
        if (!playlistId) {
            setContent(null);
            reader.current = null;
            return undefined;
        }
        // 讀的時候歌單又被改了：讀完再讀一次（放在物件上，等的那段時間裡別處會改它）。
        const state = { alive: true, again: false };
        const own: NonNullable<typeof reader.current> = { read: () => {}, reading: false, stamp: null };
        const takeAgain = (): boolean => {
            const again = state.again;
            state.again = false;
            return again;
        };
        const read = async (): Promise<void> => {
            if (own.reading) {
                state.again = true;
                return;
            }
            own.reading = true;
            try {
                do {
                    const playlist = await getFoliaPlaylist(playlistId);
                    own.stamp = playlist ? `${playlist.updatedAt}:${playlist.entries.length}` : '';
                    if (state.alive) setContent({ id: playlistId, playlist });
                } while (takeAgain() && state.alive);
            } catch (error) {
                console.error('[FoliaPlaylist] Failed to load a playlist', playlistId, error);
                if (state.alive) setContent(current => (current?.id === playlistId ? current : { id: playlistId, playlist: null, failed: true }));
            } finally {
                own.reading = false;
            }
        };
        own.read = () => {
            void read();
        };
        reader.current = own;
        own.read();
        // 寫（這個視窗的，或別的視窗傳來的）點了這張歌單的名：重讀。
        const unsubscribe = subscribeFoliaPlaylists((change) => {
            if (change.all || change.playlistIds.includes(playlistId)) own.read();
        });
        return () => {
            state.alive = false;
            unsubscribe();
            if (reader.current === own) reader.current = null;
        };
    }, [playlistId]);
    // 摘要變了：點過名的寫已經由上面的訂閱讀過了（正在讀，或者讀到的那份和摘要對得上），不再讀第二遍；
    // 對不上才是沒傳到的寫，這時重讀。
    useEffect(() => {
        const current = reader.current;
        if (!current || current.reading || current.stamp === null || current.stamp === stamp) return;
        current.read();
    }, [stamp]);
    const current = content && content.id === playlistId ? content : null;
    return { playlist: current?.playlist ?? null, isLoaded: current !== null && !current.failed, isFailed: Boolean(current?.failed) };
};
