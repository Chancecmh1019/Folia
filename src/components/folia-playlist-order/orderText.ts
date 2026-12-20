import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

// src/components/folia-playlist-order/orderText.ts
// 排序編輯器排的是什麼：一張歌單裡的歌，或者歌單本身（Folia 頁的「調整歌單順序」）。編輯器是同一個，只是文案裡的
// 「歌」換成「歌單」：提到名詞的那幾句在 foliaPlaylistOrder 裡另有一份，其餘共用 localPlaylistOrder。

export type OrderNoun = 'songs' | 'playlists';

export const OrderNounContext = createContext<OrderNoun>('songs');

/** 換成「歌單」說法的那幾句（foliaPlaylistOrder 裡有的 key）。 */
const PLAYLIST_KEYS: ReadonlySet<string> = new Set([
    'edit', 'list', 'songCount', 'dragSong', 'dragCount', 'insertBefore', 'insertHint', 'stageHint', 'listEmpty',
    'finishStaging', 'selectedCount', 'sort', 'sortTitle', 'sortNotice', 'changed',
]);

/** 編輯器裡的文案：按排的是歌還是歌單取對應的那一句。 */
export const useOrderText = (): ((key: string, params?: Record<string, unknown>) => string) => {
    const { t } = useTranslation();
    const noun = useContext(OrderNounContext);
    return (key, params) => t(`${noun === 'playlists' && PLAYLIST_KEYS.has(key) ? 'foliaPlaylistOrder' : 'localPlaylistOrder'}.${key}`, params ?? {});
};
