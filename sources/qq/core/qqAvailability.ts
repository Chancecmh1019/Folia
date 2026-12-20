import type { FoliumSourceSong, FoliumSourceSongAvailability } from '@folia/folium';
import { isQqError } from './qqEnv';
import { normalizeQqSong, qqSongMidOf } from './qqNormalize';
import { hasUsableQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqAvailability.ts
// QQ 歌曲的靜態可用性（songs@1.getAvailability）與下架歌的替代版本（songs@1.getReplacement）。會員、地區這些限制
// 照舊在播放時才知道，這裡一律 unknown；一次播放失敗也不回寫到這裡。

const fieldOf = (value: unknown, key: string): unknown => (
    value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined
);

/**
 * songs@1.getAvailability。下架只認 QQ 歌曲條目的 `action.switch` bit 27（`0x8000000`，qqNormalize 記成 data.takenDown）：
 * 官方各端都放不了（下架，多數只剩 MV）的歌才有，可播的歌都沒有。每次交回同樣的物件：宿主畫行時就問（熱路徑），每個物件只轉一次形狀。
 */
function qqSongAvailabilityOf(): (song: FoliumSourceSong) => FoliumSourceSongAvailability {
    const takenDown = Object.freeze({ state: 'unavailable', reason: 'taken-down' } as const);
    const unknown = Object.freeze({ state: 'unknown' } as const);
    return song => (song.data?.takenDown === true ? takenDown : unknown);
}

export const qqSongAvailability = qqSongAvailabilityOf();

const MID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

/**
 * 下架的歌找一個能放的其他版本（後端 `/song/replacement`，3.3.6 起有，要會話；3.3.9 起下架的歌也會找）。後端以真拿到
 * 連結為準，回包不帶連結，播放照常走 getAudioSource。沒會話、舊後端（404）、沒有能放的版本都回 null；其他失敗照拋，
 * 宿主據此說「查不到替代」，而不是「沒有替代」。
 */
export const getQqSongReplacement = async (
    song: FoliumSourceSong,
): Promise<{ song: FoliumSourceSong; label?: string } | null> => {
    const mid = qqSongMidOf(song);
    if (!MID_PATTERN.test(mid) || !hasUsableQqSession()) return null;
    let response: unknown;
    try {
        response = await requestQq('song_replacement', { mid });
    } catch (error) {
        if (isQqError(error, 'unsupported')) return null;
        throw error;
    }
    const replacement = fieldOf(response, 'song');
    if (!replacement || typeof replacement !== 'object') {
        const reason = fieldOf(response, 'reason');
        console.info('[QQProvider] replacement:none', { reason: typeof reason === 'string' ? reason : undefined });
        return null;
    }
    const found = normalizeQqSong(replacement);
    // 後端跳過了原曲；回來的還是同一首就當沒有。
    if (!qqSongMidOf(found) || qqSongMidOf(found) === mid) return null;
    const rawLabel = fieldOf(response, 'label');
    const label = typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : undefined;
    console.info('[QQProvider] replacement:found', { labeled: Boolean(label) });
    return { song: found, ...(label ? { label } : {}) };
};
