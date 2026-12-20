import i18n from '../../i18n/config';
import type { AmllDbPlatform, LyricProviderSource, SongResult } from '../../types';
import { getLyricSource, getPlatformLyricSource, isLyricProviderSource } from './lyricSources';

// src/utils/lyrics/lyricSourceLabels.ts

// A lyric choice stored before sources had names is NetEase's. A stored name that no registered source has
// is shown the same way (a missing entry keeps its stored name; this is only what is shown for it).
const UNNAMED_CHOICE_SOURCE: LyricProviderSource = 'netease';

const getSourceName = (source: LyricProviderSource | undefined): string => {
    const entry = getLyricSource(isLyricProviderSource(source) ? source : UNNAMED_CHOICE_SOURCE);
    return entry ? i18n.t(entry.labelKey) : '';
};

export const getAmllDbPlatformLabel = (platform?: AmllDbPlatform | null): string => (
    getSourceName(platform === 'qq' ? 'qq' : 'netease')
);

export const getLyricProviderLabel = (
    source: LyricProviderSource | undefined,
    platform?: AmllDbPlatform | null,
): string => {
    if (source === 'amll' && platform) {
        // The platform's name comes from its source: without that source installed there is none to add.
        const platformLabel = getAmllDbPlatformLabel(platform);
        return platformLabel ? `${getSourceName(source)} · ${platformLabel}` : getSourceName(source);
    }
    return getSourceName(source);
};

export const getLyricProviderPreferenceLabel = (source: LyricProviderSource): string => getSourceName(source);

export const getSongNativeLyricProviderSource = (
    song?: Pick<SongResult, 'sourceRef'> | null,
): LyricProviderSource | undefined => (
    getPlatformLyricSource(song?.sourceRef?.kind === 'online' ? song.sourceRef.providerId : undefined)?.id
);

// 線上歌曲「線上」歌詞的來源名：存了匹配就是匹配到的來源；沒有匹配時就是歌曲所在平臺自己的歌詞，
// 平臺不在歌詞來源列表裡（波點、YouTube Music）則用呼叫方給的平臺名。
export const getOnlineLyricSourceLabel = (
    song: Pick<SongResult, 'sourceRef'> | null | undefined,
    matched: { matchedLyricsSource?: LyricProviderSource; matchedLyricsProviderPlatform?: AmllDbPlatform | null } | null | undefined,
    providerLabel: string,
): string => {
    const source = matched?.matchedLyricsSource ?? getSongNativeLyricProviderSource(song);
    return source ? getLyricProviderLabel(source, matched?.matchedLyricsProviderPlatform) : providerLabel;
};
