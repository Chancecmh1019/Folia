import type { TFunction } from 'i18next';
import type { SongResult, UnifiedSong } from '../../types';
import { getNavidromeConfig } from '../navidromeService';
import { omni } from '../onlineMusic/omni';
import { getSongUnavailableLabel, isSongUnavailable } from '../onlineMusic/songAvailability';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import type { FoliaEntryAvailability, FoliaEntryAvailabilityDeps } from '../../library/core/foliaPlaylist/foliaPlaylist.contract';
import { resolveFoliaEntryAvailability } from '../../library/core/foliaPlaylist/foliaPlaylistAvailability';

// src/services/foliaPlaylist/trackSourceState.ts
// 一首歌的來源此刻在不在，以及一行歌該不該畫成「現在播不了」。Folia 聚合歌單裡混著各個來源的歌：音源被停用、
// 模組被解除安裝、Navidrome 沒配置時，那幾行留在歌單裡但置灰，整張播放時跳過（集合頁的「可播放曲目」按這裡的判斷篩）。
// 別的集合頁也走這裡：它們的歌都來自正開著的來源，判斷恆為可用，行為不變。
// 判斷讀的是此刻的狀態；音源增減或開關變化後要重新判斷，用 subscribeTrackSources / readTrackSourcesVersion 訂閱。

// 集合頁裡的本地行都是從曲庫裡解析出來的（歌單讀的時候已經把曲庫裡沒有的行刪了），所以這裡不再查曲庫。
const DEPS: FoliaEntryAvailabilityDeps = {
    hasLocalSong: () => true,
    isSourceRegistered: sourceId => omni.getProviderNaming(sourceId) !== null,
    isSourceSwitchedOn: sourceId => omni.isSourceSwitchedOn(sourceId),
    isNavidromeConfigured: () => getNavidromeConfig() !== null,
};

/** 這首歌的來源現在的狀態（規則在 foliaPlaylistAvailability）。 */
export const resolveTrackSourceAvailability = (track: SongResult): FoliaEntryAvailability => (
    resolveFoliaEntryAvailability({ song: track }, DEPS)
);

export const isTrackSourceUnavailable = (track: SongResult): boolean => (
    resolveTrackSourceAvailability(track).state !== 'available'
);

/** 一行歌現在播不了：這首歌本身下架了（平臺說的），或者它的來源不在。 */
export const isTrackShownUnplayable = (track: SongResult): boolean => (
    isSongUnavailable(track) || isTrackSourceUnavailable(track)
);

const SOURCE_REASON_KEYS: Record<Exclude<FoliaEntryAvailability['state'], 'available'>, string> = {
    'source-off': 'foliaPlaylist.sourceOff',
    'source-missing': 'foliaPlaylist.sourceMissing',
    'local-missing': 'foliaPlaylist.localMissing',
    'navidrome-unconfigured': 'foliaPlaylist.navidromeUnconfigured',
};

/** 一行歌播不了的原因（行上的小標籤）；播得了是 ''。 */
export const getTrackUnplayableLabel = (track: SongResult, t: TFunction, unavailableFallback: string): string => {
    const availability = resolveTrackSourceAvailability(track);
    if (availability.state !== 'available') return t(SOURCE_REASON_KEYS[availability.state]);
    return isSongUnavailable(track) ? getSongUnavailableLabel(track, unavailableFallback) : '';
};

/** 來源的稱呼（混合來源的歌單裡每行標一下）：音源的名字、Navidrome、本地。只是字，不用平臺的商標。 */
export const getTrackSourceLabel = (track: SongResult, t: TFunction): string => {
    const source = getPlaybackSourceRef(track);
    if (source.kind === 'online') return omni.getProviderLabel(source.providerId);
    if (source.kind === 'navidrome') return t('navidrome.title');
    return t('scratchpad.sourceLocal');
};

/**
 * 這一行是不是換過來源（轉存時「改由某個音源播放」換的），換過的話原來是哪個來源的歌：一句懸停說明；沒換過是 ''。
 * 原來那首的 key 是 `online:<音源>:<id>`、`navidrome:<id>`、`local:<id>`。
 */
export const getTrackSwappedFromLabel = (track: SongResult, t: TFunction): string => {
    const originalKey = (track as UnifiedSong).foliaOriginalKey;
    if (!originalKey) return '';
    const [kind, sourceId] = originalKey.split(':');
    const source = kind === 'online' && sourceId
        ? omni.getProviderLabel(sourceId)
        : kind === 'navidrome' ? t('navidrome.title') : kind === 'local' ? t('scratchpad.sourceLocal') : '';
    return source ? t('foliaTransfer.swappedFrom', { source }) : t('foliaTransfer.swappedFromUnknown');
};

/** 換過來源的行上的小記號（只是一個字元，說明在懸停裡）。 */
export const TRACK_SWAPPED_MARK = '\u21C4';

/** 來源的身份（給標籤上色用，同一個來源同一種顏色）。 */
export const getTrackSourceKey = (track: SongResult): string => {
    const source = getPlaybackSourceRef(track);
    return source.kind === 'online' ? `online:${source.providerId}` : source.kind;
};

/** 來源標籤的色相（0–359）：由來源身份算出來，穩定，不取自任何平臺的品牌色。 */
export const trackSourceHue = (sourceKey: string): number => {
    let hash = 0;
    for (let index = 0; index < sourceKey.length; index += 1) {
        hash = (hash * 31 + sourceKey.charCodeAt(index)) % 360;
    }
    return hash;
};

export const subscribeTrackSources = (listener: () => void): (() => void) => omni.subscribeProviders(listener);
export const readTrackSourcesVersion = (): number => omni.getProviderRegistryVersion();
