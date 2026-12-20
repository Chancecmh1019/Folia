import type { SongResult } from '../../types';
import { getSongResourceCacheKey } from '../onlineMusic/resourceKeys';

// src/services/playbackRecovery/mediaCacheGuard.ts
// 媒體快取的寫入守衛與會話內“不信任”標記：錯誤頁、JSON 報錯和截斷的下載不能當成音訊存進快取；
// 快取 blob 解碼失敗後，本會話內繞過它並允許重寫。

export const MIN_CACHEABLE_AUDIO_BYTES = 16 * 1024;

// 用黑名單而不用白名單：部分 CDN 的 Content-Type 不規範（例如 binary/octet-stream）。
const NON_AUDIO_CONTENT_TYPE = /^(text\/|application\/(json|xml|xhtml))|html/i;

/** 下載結果是否像一段可以快取的音訊：HTTP 成功、不是文本 / JSON / HTML、且不小於 16 KiB。 */
export const isCacheableAudioResponse = (
    response: { ok: boolean; headers?: { get(name: string): string | null } },
    blob: { size: number; type?: string },
): boolean => {
    if (!response.ok) return false;
    const contentType = response.headers?.get('content-type') || blob.type || '';
    if (NON_AUDIO_CONTENT_TYPE.test(contentType)) return false;
    return blob.size >= MIN_CACHEABLE_AUDIO_BYTES;
};

const distrustedAudioKeys = new Set<string>();

/** 標記這首歌的快取音訊不可信（會話內有效）：之後的載入繞過快取，快取寫入允許覆蓋。 */
export const distrustCachedSongAudio = (song: SongResult): void => {
    distrustedAudioKeys.add(getSongResourceCacheKey('audio', song));
};

export const isCachedSongAudioDistrusted = (song: SongResult): boolean => (
    distrustedAudioKeys.has(getSongResourceCacheKey('audio', song))
);

/** 快取被合格的新下載重寫後清除標記。 */
export const clearCachedSongAudioDistrust = (song: SongResult): void => {
    distrustedAudioKeys.delete(getSongResourceCacheKey('audio', song));
};
