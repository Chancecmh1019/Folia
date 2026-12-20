import { getPlaybackSourceRef } from './appPlaybackGuards';
import { likesGoToFolia } from './foliaHeart';
import { omni } from '../services/onlineMusic/omni';
import type { SongResult } from '../types';

// src/utils/playerLikeAvailability.ts
// 「喜愛」這個動作能不能用，只有這一份判斷。
//
// 側邊面板的喜愛按鈕和進度條膠囊上的喜愛槽位必須給出同一個答案，
// 否則會出現一邊置灰、另一邊能點出面板不允許的狀態。
// 返回 i18n key 而不是文案，這樣它不依賴任何元件的 t()。

export type LikeAvailability = {
    disabled: boolean;
    /** 置灰原因；可用時為 null。 */
    reason: { key: string; params?: Record<string, string>; } | null;
};

export const resolveLikeAvailability = (
    currentSong: SongResult | null,
    /** 播放控制整體不可用（混音過渡中、無音源等）。 */
    playbackControlsDisabled: boolean,
    /** 當前由外部 Stage 播放，喜愛狀態不歸本機管。 */
    isStage: boolean,
): LikeAvailability => {
    if (!currentSong) {
        return { disabled: true, reason: null };
    }

    if (playbackControlsDisabled || isStage) {
        return { disabled: true, reason: { key: 'status.stageLikeUnavailable' } };
    }

    const sourceRef = getPlaybackSourceRef(currentSong);
    // 沒有賬號收藏能力的音源：紅心進 Folia 的「我喜歡的音樂」，可用。
    if (sourceRef.kind === 'online' && !likesGoToFolia(currentSong) && !omni.canLikeSong(currentSong)) {
        return {
            disabled: true,
            reason: {
                key: 'status.providerLikeUnavailable',
                params: { provider: omni.getProviderLabel(sourceRef.providerId) },
            },
        };
    }

    return { disabled: false, reason: null };
};

/**
 * 私人 FM 的「不喜歡」能不能用：只有 provider 真有 dislikeSong 才行。沒有時（波點）垃圾桶置灰，
 * 不再假裝記下了「不喜歡」、實際只切到下一首。
 */
export const canDislikeCurrentSong = (currentSong: SongResult | null): boolean => (
    Boolean(currentSong)
    && getPlaybackSourceRef(currentSong as SongResult).kind === 'online'
    && omni.canDislikeSong(currentSong as SongResult)
);
