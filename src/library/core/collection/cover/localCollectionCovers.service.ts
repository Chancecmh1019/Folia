import { isBlob } from '../../../../utils/blobGuards';
import { putCacheEntry, readCacheEntriesByPrefix, removeCacheEntry } from '../../../../services/repositories/cacheRepository';
import type { LocalCollectionCoverOrigin } from './localCollectionCover';

// src/library/core/collection/cover/localCollectionCovers.service.ts
// 本地集合自定義封面的儲存與執行時 URL：一個集合一條記錄（鍵見 localCollectionCover 的 localCollectionCoverKey），
// 存的是設定那一刻的圖片位元組（縮過的 Blob），不是對歌曲或 poster 檔案的引用——設好之後集合封面固定不變。
// 記錄放在 IndexedDB 的通用快取表裡（鍵字首 local_collection_cover_，與 Tempera 的圖層圖片同一種做法）：
// 這個字首不屬於任何快取類別（與 lyricSeg_ 同理），「按類別清快取」不會清掉它；清除全部快取 / 全部資料時會，那本來就是整個重置。
// 執行時每條記錄一個 object URL，替換或恢復預設時釋放舊的；第一個訂閱者到來時才讀一遍儲存。

export type LocalCollectionCoverRecord = {
    key: string;
    blob: Blob;
    origin: LocalCollectionCoverOrigin;
    updatedAt: number;
};

/** 記錄怎麼存（單測注入記憶體版）。寫和刪失敗要丟擲來：設定對話方塊據此告訴使用者沒存上。 */
export type LocalCollectionCoverPersistence = {
    readAll: () => Promise<LocalCollectionCoverRecord[]>;
    write: (record: LocalCollectionCoverRecord) => Promise<void>;
    remove: (key: string) => Promise<void>;
};

export type LocalCollectionCoverRegistry = {
    /** 鍵 → 封面 URL。內容變了才換新的 Map（可以直接當 useSyncExternalStore 的快照）。 */
    getSnapshot: () => ReadonlyMap<string, string>;
    /** 第一個訂閱者到來時開始讀儲存。返回退訂函式。 */
    subscribe: (listener: () => void) => () => void;
    /** 讀一遍儲存（只讀一次；重複呼叫拿到同一個 Promise）。 */
    hydrate: () => Promise<void>;
    /** 存下這張圖並換上；存失敗時拋錯，顯示的不變。 */
    set: (key: string, blob: Blob, origin: LocalCollectionCoverOrigin) => Promise<void>;
    /** 恢復預設：刪掉記錄，回到自動封面。 */
    clear: (key: string) => Promise<void>;
};

export const LOCAL_COLLECTION_COVER_STORAGE_PREFIX = 'local_collection_cover_';

const isCoverRecord = (value: unknown): value is LocalCollectionCoverRecord => {
    if (!value || typeof value !== 'object') return false;
    const record = value as Partial<LocalCollectionCoverRecord>;
    return typeof record.key === 'string' && isBlob(record.blob) && record.blob.size > 0;
};

/** 應用裡的儲存：通用快取表（Dexie），鍵是字首 + 集合鍵。 */
export const cacheTableLocalCollectionCoverPersistence: LocalCollectionCoverPersistence = {
    readAll: async () => {
        const entries = await readCacheEntriesByPrefix<unknown>(LOCAL_COLLECTION_COVER_STORAGE_PREFIX);
        return entries.flatMap(entry => (isCoverRecord(entry.data) ? [entry.data] : []));
    },
    write: record => putCacheEntry(`${LOCAL_COLLECTION_COVER_STORAGE_PREFIX}${record.key}`, record),
    remove: key => removeCacheEntry(`${LOCAL_COLLECTION_COVER_STORAGE_PREFIX}${key}`),
};

export const createLocalCollectionCoverRegistry = ({
    persistence,
    createUrl,
    revokeUrl,
    now = Date.now,
}: {
    persistence: LocalCollectionCoverPersistence;
    createUrl: (blob: Blob) => string;
    revokeUrl: (url: string) => void;
    now?: () => number;
}): LocalCollectionCoverRegistry => {
    let urls: ReadonlyMap<string, string> = new Map();
    const listeners = new Set<() => void>();
    // 這次執行裡設過或清過的鍵：讀儲存晚於它們回來時，不拿舊記錄蓋掉。
    const touched = new Set<string>();
    let hydration: Promise<void> | null = null;

    const commit = (next: Map<string, string>) => {
        urls = next;
        listeners.forEach(listener => listener());
    };

    const hydrate = () => {
        if (!hydration) {
            hydration = persistence.readAll()
                .then(records => {
                    const next = new Map(urls);
                    let loaded = 0;
                    records.forEach(record => {
                        if (touched.has(record.key) || next.has(record.key)) return;
                        next.set(record.key, createUrl(record.blob));
                        loaded += 1;
                    });
                    if (loaded > 0) commit(next);
                    console.info(`[LocalCollectionCover] Loaded ${loaded} custom collection cover(s).`);
                })
                .catch(error => {
                    console.warn('[LocalCollectionCover] Failed to read custom collection covers:', error);
                });
        }
        return hydration;
    };

    return {
        getSnapshot: () => urls,
        subscribe: listener => {
            listeners.add(listener);
            void hydrate();
            return () => {
                listeners.delete(listener);
            };
        },
        hydrate,
        set: async (key, blob, origin) => {
            await persistence.write({ key, blob, origin, updatedAt: now() });
            touched.add(key);
            const next = new Map(urls);
            const previous = next.get(key);
            next.set(key, createUrl(blob));
            commit(next);
            if (previous) revokeUrl(previous);
            console.info(`[LocalCollectionCover] Set the cover of ${key} from ${origin} (${blob.type}, ${blob.size} bytes).`);
        },
        clear: async key => {
            await persistence.remove(key);
            touched.add(key);
            const previous = urls.get(key);
            if (previous) {
                const next = new Map(urls);
                next.delete(key);
                commit(next);
                revokeUrl(previous);
            }
            console.info(`[LocalCollectionCover] Removed the custom cover of ${key}.`);
        },
    };
};

/** 應用裡唯一的一份。 */
export const localCollectionCovers = createLocalCollectionCoverRegistry({
    persistence: cacheTableLocalCollectionCoverPersistence,
    createUrl: blob => URL.createObjectURL(blob),
    revokeUrl: url => URL.revokeObjectURL(url),
});
