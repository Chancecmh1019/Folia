import { omni } from '../services/onlineMusic/omni';
import type { SongResult } from '../types';
import { getPlaybackSourceRef } from './appPlaybackGuards';

// src/utils/foliaHeart.ts
// 紅心歸誰管（Folia 聚合歌單規格 §7、§11 第 4 條），只有這一份判斷：
// - 本地歌：進出 Folia 的「我喜歡的音樂」；
// - 線上音源沒有賬號收藏能力（看能力宣告，不認音源 id）：同樣進出「我喜歡的音樂」，點亮狀態也取自它；
// - 線上音源有賬號收藏能力：紅心只反映平臺賬號（哪怕這首歌經收藏框進過 Folia 的「我喜歡的音樂」）；
// - Navidrome：星標。
// 音源此刻沒登記（模組停用、卸下、還沒起來）時沒有能力宣告可讀，說不出它有沒有收藏能力：不進 Folia，紅心照舊置灰，
// 免得把本該點給平臺賬號的紅心記到 Folia 裡。
// 「這首歌點不了紅心」另有原因時（音源有收藏能力、但這一條是影片之類）不算進 Folia：按鈕照舊置灰。

/** 這首歌的紅心進出 Folia 的「我喜歡的音樂」。 */
export const likesGoToFolia = (song: SongResult | null | undefined): boolean => {
    if (!song) return false;
    const source = getPlaybackSourceRef(song);
    if (source.kind === 'local') return true;
    return source.kind === 'online'
        && omni.getProviderNaming(source.providerId) !== null
        && !omni.sourceHasLikes(source.providerId);
};
