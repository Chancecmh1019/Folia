import type { FoliumSourceLyrics, FoliumSourceSong } from '../../../mods/folium/sources/contract';

const trackId = 'discipline-the-slip';
const title = 'Discipline';
const artist = 'Nine Inch Nails';
const album = 'The Slip';
const durationMs = 259_187;
const lyricId = 84345;

/** A fixed, version-matched reference; no lyric text is bundled or proxied. */
export function guestPreviewLyrics(fetcher: typeof fetch): FoliumSourceLyrics {
    return {
        access: 'anonymous',
        async getLyrics(song: FoliumSourceSong) {
            if (song.id !== trackId || song.title !== title || song.artists[0]?.name !== artist || song.durationMs !== durationMs) return null;
            try {
                const response = await fetcher('https://lrclib.net/api/get/' + lyricId, {
                    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(3500),
                });
                if (!response.ok) return null;
                const data = await response.json();
                if (!data || data.id !== lyricId || data.trackName !== title || data.artistName !== artist ||
                    data.albumName !== album || typeof data.duration !== 'number' || Math.abs(data.duration * 1000 - durationMs) > 1000 ||
                    typeof data.syncedLyrics !== 'string' || data.syncedLyrics.length > 24_000 ||
                    !/^\[\d{2}:\d{2}\.\d{2,3}\]/mu.test(data.syncedLyrics)) return null;
                return { main: { format: 'lrc', text: data.syncedLyrics } };
            } catch {
                return null;
            }
        },
    };
}
