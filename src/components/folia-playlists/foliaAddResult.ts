import type { TFunction } from 'i18next';
import type { FoliaPlaylistAddResult } from '../../types/foliaPlaylist';

// src/components/folia-playlists/foliaAddResult.ts
// 往一張 Folia 歌單里加完歌之後提示裡寫什麼（收藏框、速記簿整本 / 一頁 / 一組、把佇列存成歌單共用）：
// 「加了 N 首，M 首已在歌單裡」。一首都沒加進去時不算成功：全都已經在裡面是一句說明，全都收不進是失敗。

export type FoliaAddResultMessage = { type: 'success' | 'info' | 'error'; text: string; note?: string };

export const describeFoliaAddResult = (result: FoliaPlaylistAddResult, playlistName: string, t: TFunction): FoliaAddResultMessage => {
    const { added, duplicates, rejected } = result;
    // 有幾首沒收進去（曲庫裡已經沒有的本地歌、沒有來源的歌）：成功的提示下面補一句，不讓它們悄悄少掉。
    const note = rejected > 0 ? t('foliaPlaylist.rejectedNote', { count: rejected }) : undefined;
    if (added > 0 && duplicates > 0) {
        return { type: 'success', text: t('foliaPlaylist.addedSome', { name: playlistName, added, duplicates }), note };
    }
    if (added > 0) return { type: 'success', text: t('foliaPlaylist.added', { name: playlistName, added }), note };
    if (duplicates > 0) return { type: 'info', text: t('foliaPlaylist.allDuplicates', { name: playlistName, duplicates }), note };
    return { type: 'error', text: t('foliaPlaylist.noneAdded') };
};
