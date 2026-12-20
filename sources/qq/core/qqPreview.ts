import type { FoliumSourceAudio } from '@folia/folium';
import { requestQq } from './qqTransport';

// sources/qq/core/qqPreview.ts
// QQ 音樂的試聽片段：完整的歌拿不到連結時（有檔連不上的話，要標準音質也回了空連結），qqProvider.getAudioSource 來這裡多要一次試聽檔案。

/**
 * 後端給的播放連結：只留第一條（有的回答在後面用逗號接著備用連結，宿主的 toSafePlaybackUrl 以前也這樣截），
 * 只認 http(s)，別的寫法當沒給。
 */
export const qqPlaybackUrl = (value: string): string => {
    const first = value.split(/,\s*(?=https?:\/\/)/i)[0]?.trim() || '';
    return /^https?:\/\//i.test(first) ? first : '';
};

/**
 * 所有音質都沒給連結時，多要一次試聽檔案（`preview=1`，qq-music-api 3.3.0 起有）。拿到就交出試聽片段，
 * 共用的播放器照播、給提示、不當成整首存下來；拿不到就當沒要過。
 * 是不是試聽看後端在這一條上標的 `preview: true`；沒標的連結（不認 `preview=1` 的後端）是整首，照整首交出。
 */
export const requestQqPreviewSource = async (songmid: string, mediaId: string): Promise<FoliumSourceAudio | null> => {
    try {
        const response = await requestQq<any>('music_play', { songmid, ...(mediaId ? { mediaId } : {}), preview: 1 });
        const playUrl = response?.data?.playUrl;
        const playUrlMap = playUrl && typeof playUrl === 'object' ? playUrl : {};
        // 只認這首自己的條目，別的條目是別首歌。
        const entry = playUrlMap[songmid] as any;
        const url = qqPlaybackUrl(String(entry?.url || ''));
        const preview = entry?.preview === true;
        console.info('[QQProvider] playback:preview', { gotUrl: Boolean(url), preview });
        return url ? { url, quality: 'standard' as const, ...(preview ? { preview: true } : {}) } : null;
    } catch (error) {
        console.warn('[QQProvider] playback:preview-failed', error);
        return null;
    }
};
