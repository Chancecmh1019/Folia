// src/library/core/shared/session.contract.ts
// 跨 suite 的瀏覽會話。會話只存語義（篩選詞、條目鍵），佈局座標由各 suite 自己存。
// （原先這裡還有 renderer 標識 LibraryRendererId；R3 起換成 suite 契約裡的 LibrarySuiteId。）

/** 跨 renderer 保留的瀏覽會話；佈局座標不在這裡，由各 renderer 自己存。 */
export type LibraryBrowseSession = {
    query: string;
    focusedEntryKey: string | null;
};

/**
 * 篩選詞的讀寫埠：命令面板（篩選框）經它讀寫某個 surface 的篩選詞。core 給出它（集合 surface 的篩選詞在
 * 瀏覽會話裡），篩選框貼在哪個元素上（anchor）屬於 renderer，由 renderer 註冊時補上——core 不碰 DOM。
 * getQuery 每次現讀，不快取。
 */
export type LibraryQueryPort = {
    getQuery: () => string;
    setQuery: (query: string) => void;
};
