import type { TFunction } from 'i18next';
import type {
    FoliaPlayViaUnavailable,
    FoliaPlaylistOrigin,
    FoliaRefreshFromOriginResult,
    FoliaSaveCollectionResult,
} from '../../types/foliaPlaylist';
import { FOLIA_ORIGIN_NAVIDROME, FoliaOriginUnreadableError } from '../../library/app/foliaOriginSongs';
import { omni } from '../../services/onlineMusic/omni';
import { onlineMutationFailureText } from '../../services/onlineMusic/failure/onlineMutationFailure';
import type { FoliaNothingToSaveError } from '../../utils/foliaPlaylistTransfer';

// src/components/folia-playlists/foliaTransferText.ts
// 轉存與「從原歌單更新」要說的話：來源的稱呼、歌單詳情裡的出處、做完之後的提示。只有字，不用任何平臺的商標。

export type FoliaTransferMessage = { type: 'success' | 'info' | 'error'; text: string; note?: string };

/** 出處裡一個來源的稱呼：音源的名字（沒裝時只剩它的 id），Navidrome。 */
export const getFoliaSourceLabel = (sourceId: string, t: TFunction): string => (
    sourceId === FOLIA_ORIGIN_NAVIDROME ? t('navidrome.title') : omni.getProviderLabel(sourceId)
);

const formatMoment = (timestamp: number, language: string | undefined): string => {
    try {
        return new Date(timestamp).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
        return new Date(timestamp).toLocaleString();
    }
};

/**
 * 轉存來的歌單在詳情頁的出處：來自哪個來源的哪張歌單（或專輯）、上次更新時間（沒更新過就是轉存的時間）、現在改由誰播放。
 */
export const describeFoliaProvenance = (origin: FoliaPlaylistOrigin, t: TFunction, language?: string): string => {
    const source = getFoliaSourceLabel(origin.sourceId, t);
    const from = origin.collectionType === 'album'
        ? t('foliaTransfer.fromAlbum', { source, name: origin.name })
        : t('foliaTransfer.fromPlaylist', { source, name: origin.name });
    const when = origin.refreshedAt
        ? t('foliaTransfer.refreshedAt', { time: formatMoment(origin.refreshedAt, language) })
        : origin.savedAt > 0 ? t('foliaTransfer.savedAt', { time: formatMoment(origin.savedAt, language) }) : '';
    const via = origin.playVia ? t('foliaTransfer.playedVia', { source: getFoliaSourceLabel(origin.playVia, t) }) : '';
    return [from, when, via].filter(Boolean).join(' · ');
};

/** 目標音源現在問不了的原因（選擇裡置灰的那一行、結果提示裡都用）。 */
export const describePlayViaUnavailable = (reason: FoliaPlayViaUnavailable, t: TFunction): string => {
    switch (reason) {
        case 'not-registered': return t('foliaTransfer.targetNotRegistered');
        case 'switched-off': return t('foliaTransfer.targetSwitchedOff');
        case 'not-configured': return t('foliaTransfer.targetNotConfigured');
        case 'unsupported': return t('foliaTransfer.targetUnsupported');
        case 'failed': return t('foliaTransfer.targetFailed');
    }
};

const joinNotes = (notes: readonly (string | false | undefined)[]): string | undefined => {
    const kept = notes.filter((note): note is string => Boolean(note));
    return kept.length > 0 ? kept.join(' ') : undefined;
};

const playViaAskedNote = (
    playVia: string | undefined,
    unavailable: FoliaPlayViaUnavailable | undefined,
    t: TFunction,
): string | undefined => (
    playVia && unavailable
        ? t('foliaTransfer.playViaNotAsked', { source: getFoliaSourceLabel(playVia, t), reason: describePlayViaUnavailable(unavailable, t) })
        : undefined
);

/**
 * 轉存完的提示。要緊的數都寫在主句裡（提示條的附註放不下會被截掉）：存了幾首；選了目標音源的，
 * 其中幾首換了、幾首沒有對應的保持原樣；目標音源問不成時照實說，只問成一部分時說出沒問成的有幾首。
 */
export const describeFoliaSaveResult = (
    result: FoliaSaveCollectionResult,
    playlistName: string,
    playVia: string | undefined,
    t: TFunction,
): FoliaTransferMessage => {
    const saved = result.swapped + result.notSwapped;
    if (saved === 0) return { type: 'error', text: t('foliaTransfer.savedNothing') };
    const text = !playVia
        ? t('foliaTransfer.saved', { name: playlistName, count: saved })
        : result.playViaUnavailable
            ? t('foliaTransfer.savedNotAsked', {
                name: playlistName,
                count: saved,
                source: getFoliaSourceLabel(playVia, t),
                reason: describePlayViaUnavailable(result.playViaUnavailable, t),
            })
            : result.playViaFailed
                ? t('foliaTransfer.savedViaPartly', {
                    name: playlistName,
                    count: saved,
                    source: getFoliaSourceLabel(playVia, t),
                    swapped: result.swapped,
                    kept: result.notSwapped,
                    failed: result.playViaFailed,
                })
                : t('foliaTransfer.savedVia', {
                    name: playlistName,
                    count: saved,
                    source: getFoliaSourceLabel(playVia, t),
                    swapped: result.swapped,
                    kept: result.notSwapped,
                });
    return {
        type: 'success',
        text,
        note: joinNotes([
            playVia && Boolean(result.playViaUnavailable || result.playViaFailed) && t('foliaTransfer.playViaRetryNote'),
            result.duplicates > 0 && t('foliaTransfer.duplicatesNote', { count: result.duplicates }),
            result.rejected > 0 && t('foliaPlaylist.rejectedNote', { count: result.rejected }),
        ]),
    };
};

/**
 * 更新完的提示：主句裡是加了幾首、幾首已不在原歌單裡（留在歌單裡）；這次換了幾首在附註；原歌單讀回來是空的就說沒動。
 * 目標音源只問成一部分時，沒問成的有幾首排在附註的最前面（附註放不下時先截後面的）。
 */
export const describeFoliaRefreshResult = (
    result: FoliaRefreshFromOriginResult,
    playlistName: string,
    playVia: string | undefined,
    t: TFunction,
): FoliaTransferMessage => {
    if (result.originEmpty) return { type: 'info', text: t('foliaTransfer.originEmpty', { name: playlistName }) };
    const changed = result.added > 0 || result.swapped > 0 || result.detached > 0;
    const counts = { name: playlistName, count: result.added, detached: result.detached };
    const text = result.added > 0
        ? t(result.detached > 0 ? 'foliaTransfer.refreshedAddedDetached' : 'foliaTransfer.refreshedAdded', counts)
        : t(result.detached > 0 ? 'foliaTransfer.refreshedNoNewDetached' : 'foliaTransfer.refreshedNoNew', counts);
    return {
        type: changed ? 'success' : 'info',
        text,
        note: joinNotes([
            playVia && Boolean(result.playViaFailed) && t('foliaTransfer.playViaPartlyFailedNote', { source: getFoliaSourceLabel(playVia, t), count: result.playViaFailed ?? 0 }),
            playVia && result.swapped > 0 && t('foliaTransfer.swappedNote', { source: getFoliaSourceLabel(playVia, t), count: result.swapped }),
            playViaAskedNote(playVia, result.playViaUnavailable, t),
            result.rejected > 0 && t('foliaPlaylist.rejectedNote', { count: result.rejected }),
        ]),
    };
};

/** 集合裡的歌一首都放不進歌單（全是舞臺歌）：沒有建歌單，照實說有幾首不收。 */
export const describeFoliaNothingSavable = (error: FoliaNothingToSaveError, t: TFunction): FoliaTransferMessage => ({
    type: 'error',
    text: t('foliaTransfer.nothingSavable', { count: error.rejected }),
    note: t('foliaTransfer.noPlaylistCreated'),
});

/** 讀不到原歌單時的提示：來源不在的說來源，讀失敗的帶上能說清的原因（沒登入、歌單不存在之類由音源的錯給）。 */
export const describeFoliaOriginUnreadable = (error: unknown, sourceId: string, t: TFunction): FoliaTransferMessage => {
    const source = getFoliaSourceLabel(sourceId, t);
    if (error instanceof FoliaOriginUnreadableError) {
        if (error.reason === 'source-missing') return { type: 'error', text: t('foliaTransfer.originSourceMissing', { source }), note: t('foliaTransfer.nothingWritten') };
        if (error.reason === 'source-off') return { type: 'error', text: t('foliaTransfer.originSourceOff', { source }), note: t('foliaTransfer.nothingWritten') };
        if (error.reason === 'navidrome-unconfigured') return { type: 'error', text: t('foliaPlaylist.navidromeUnconfigured'), note: t('foliaTransfer.nothingWritten') };
        return {
            type: 'error',
            text: onlineMutationFailureText(error.cause, t('foliaTransfer.originReadFailed', { source }), t),
            note: t('foliaTransfer.originReadFailedNote'),
        };
    }
    return { type: 'error', text: t('foliaTransfer.failed'), note: t('foliaTransfer.nothingWritten') };
};
