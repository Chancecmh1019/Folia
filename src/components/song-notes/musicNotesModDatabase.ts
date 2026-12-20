// src/components/song-notes/musicNotesModDatabase.ts
// 只讀地看一眼 setobox 的「音樂筆記」模組（folium-compound#177）的庫 FoliaMusicNotes（同源）：有幾首歌，讀出全部記錄和標籤的先後。
// 本體從不寫它。不帶版本號開啟（不觸發模組的升級）；庫不在時不為了看一眼去建一個空庫：先問 indexedDB.databases()，
// 萬一還是走到了新建（onupgradeneeded），當場撤掉。模組要升級它的庫時（versionchange）立刻讓開。
// 這裡不引別的模組：「時刻」頁的提示也用它，不把匯入匯出那一串拖進速記簿。

export const MUSIC_NOTES_MOD_DATABASE = 'FoliaMusicNotes';

const exists = async (): Promise<boolean> => {
    try {
        if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return false;
        return (await indexedDB.databases()).some(info => info.name === MUSIC_NOTES_MOD_DATABASE);
    } catch {
        return false;
    }
};

/** 開啟模組的庫，在一個只讀事務裡讀；庫不在、打不開、沒有 notes 表、讀出錯都回 null。 */
const readOnce = async <T>(read: (transaction: IDBTransaction, hasMetadata: boolean) => () => T): Promise<T | null> => {
    if (!(await exists())) return null;
    return new Promise((resolve) => {
        let request: IDBOpenDBRequest;
        try {
            request = indexedDB.open(MUSIC_NOTES_MOD_DATABASE);
        } catch {
            resolve(null);
            return;
        }
        request.onupgradeneeded = () => request.transaction?.abort();
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            const done = (value: T | null) => {
                db.close();
                resolve(value);
            };
            if (!db.objectStoreNames.contains('notes')) {
                done(null);
                return;
            }
            const hasMetadata = db.objectStoreNames.contains('metadata');
            try {
                const transaction = db.transaction(hasMetadata ? ['notes', 'metadata'] : ['notes'], 'readonly');
                const result = read(transaction, hasMetadata);
                transaction.oncomplete = () => done(result());
                transaction.onerror = () => done(null);
                transaction.onabort = () => done(null);
            } catch {
                done(null);
            }
        };
    });
};

/** 模組的庫裡有幾首歌的筆記（0：沒有庫，或者是空的）。 */
export const countMusicNotesModSongs = async (): Promise<number> => (
    await readOnce((transaction) => {
        const request = transaction.objectStore('notes').count();
        return () => request.result;
    })
) ?? 0;

/** 模組的全部記錄，和排序行（metadata 表 key 為 order）裡的 tagOrder（一串標籤 key；沒有或不成樣子是 null）。 */
export const readMusicNotesModRecords = (): Promise<{ records: unknown[]; tagOrder: string[] | null } | null> => readOnce((transaction, hasMetadata) => {
    const records = transaction.objectStore('notes').getAll();
    const order = hasMetadata ? transaction.objectStore('metadata').get('order') : null;
    return () => {
        const row: unknown = order?.result;
        const tagOrder = row && typeof row === 'object' && Array.isArray((row as { tagOrder?: unknown }).tagOrder)
            && ((row as { tagOrder: unknown[] }).tagOrder).every(key => typeof key === 'string')
            ? (row as { tagOrder: string[] }).tagOrder
            : null;
        return { records: Array.isArray(records.result) ? records.result as unknown[] : [], tagOrder };
    };
});
