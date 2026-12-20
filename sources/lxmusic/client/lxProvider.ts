import type {
    FoliumSourceAudio, FoliumSourceCollection, FoliumSourceDef, FoliumSourcePage, FoliumSourceSong, FoliumText,
} from '@folia/folium';
import { counterpartSourcesOf, counterpartsOf, LX_PLATFORM_OF_SOURCE } from './lxCounterparts';
import type { LxTransport } from './lxTransport';

// sources/lxmusic/client/lxProvider.ts
// 洛雪音源的定義（folium.sources.register 收的那份）。它是一家不用登入的音源：搜歌、歌單、專輯、榜單來自 main
// 入口請求的公開介面，播放地址來自使用者匯入的自定義源指令碼（跑在 main 入口的沙箱裡）。歌都是它自己的，
// 不接管別家音源的歌。沒匯入指令碼時 getAvailability 答「沒配好」，宿主就不來問別的。

/** main 入口給的歌詞。 */
interface LxLyric {
    lyric: string;
    translation?: string;
    romanization?: string;
}

export interface LxSourceEnv {
    transport: LxTransport;
    text(key: string, params?: Record<string, string | number>): FoliumText;
    /** 有沒有匯入指令碼；同步，宿主畫行時問。 */
    isConfigured(): boolean;
    /** 當前搜的平臺鍵（榜單區塊的標題裡要它的名字）。 */
    platform(): string | null;
    /** 當前指令碼支援的平臺鍵；沒有指令碼時是空的。「對應歌曲」只答這些平臺的。 */
    platforms(): readonly string[];
}

const songPage = (transport: LxTransport, operation: string, params: Record<string, unknown>) => (
    transport.request<FoliumSourcePage<FoliumSourceSong>>('catalog', operation, params)
);
const collectionPage = (transport: LxTransport, operation: string, params: Record<string, unknown>) => (
    transport.request<FoliumSourcePage<FoliumSourceCollection>>('catalog', operation, params)
);

/** 清單 `sources[0]`（id `lxmusic`）的音源。 */
export const createLxSource = (env: LxSourceEnv): FoliumSourceDef => {
    const { transport } = env;
    return {
        id: 'lxmusic',
        displayName: env.text('name.full'),
        shortName: env.text('name.short'),
        // 記號只用字和顏色。
        mark: { letter: '洛', color: '#2f9e6e' },
        getAvailability: () => (env.isConfigured()
            ? { configured: true }
            : { configured: false, reason: 'not-configured', message: env.text('availability.noScript') }),
        capabilities: {
            'search@1': {
                searchSongs: (query, limit, offset) => songPage(transport, 'searchSongs', { query, limit, offset }),
                searchPlaylists: (query, limit, offset) => collectionPage(transport, 'searchPlaylists', { query, limit, offset }),
                searchAlbums: (query, limit, offset) => collectionPage(transport, 'searchAlbums', { query, limit, offset }),
            },
            'songs@1': {
                getSong: id => transport.request<FoliumSourceSong | null>('catalog', 'song', { id }),
                // 「對應歌曲」：網易雲、QQ、酷狗的歌只憑 id 換成洛雪的歌（lxCounterparts.ts），不發請求。
                // 能答哪幾家跟著當前指令碼支援的平臺變，所以是 getter；指令碼換了由 index.ts 調 handle.changed()。
                // 還沒匯入指令碼時三家都報：宿主看到「沒配好」不會來問，介面上能提示去匯入指令碼。
                get counterpartSources() {
                    return env.isConfigured() ? counterpartSourcesOf(env.platforms()) : Object.keys(LX_PLATFORM_OF_SOURCE);
                },
                getCounterparts: songs => Promise.resolve(counterpartsOf(songs, env.platforms())),
            },
            'playback.audio@1': {
                // 洛雪的四檔：128k、320k、flac、flac24bit。指令碼沒有的檔由 main 入口落到最近的一檔，答裡寫明實際的檔。
                audioQualityLevels: ['standard', 'high', 'lossless', 'hires'],
                getAudioSource: (song, quality) => transport.request<FoliumSourceAudio>('audio', song, quality),
            },
            'lyrics@1': {
                async getLyrics(song) {
                    const lyric = await transport.request<LxLyric | null>('lyric', song);
                    if (!lyric) return null;
                    return {
                        main: {
                            format: 'lrc',
                            text: lyric.lyric,
                            ...(lyric.translation ? { translationText: lyric.translation } : {}),
                            ...(lyric.romanization ? { romanizationText: lyric.romanization } : {}),
                        },
                    };
                },
            },
            'catalog@1': {
                // 歌帶著自己專輯的 id（能開的那幾家）；歌手沒有頁面。
                canResolveSongCatalogRefs: () => true,
                resolveSongCatalogRefs: song => Promise.resolve(song),
                getPlaylistTracks: (id, limit, offset) => songPage(transport, 'tracks', { id, limit, offset }),
                getPlaylistDetail: (_id, collection) => Promise.resolve(collection ?? null),
                getAlbumTracks: (id, limit = 50, offset = 0) => songPage(transport, 'tracks', { id, limit, offset }),
                getAlbumDetail: (_id, collection) => Promise.resolve(collection ?? null),
            },
            'explore@1': {
                async getFeed(cursor) {
                    if (cursor) return { sections: [] };
                    const charts = await transport.request<FoliumSourceCollection[]>('catalog', 'charts', {});
                    if (charts.length === 0) return { sections: [] };
                    return {
                        sections: [{
                            id: 'charts',
                            title: env.text(`explore.charts.${env.platform() ?? 'other'}`),
                            items: charts.map(collection => ({ kind: 'collection', collection })),
                        }],
                    };
                },
            },
        },
    };
};
