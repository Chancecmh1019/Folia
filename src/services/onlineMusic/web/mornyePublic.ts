import { registerFoliumWebSource } from './foliumWebSource';
import type { FoliumSourceSong } from '../../../mods/folium/sources/contract';

const api = '/api/public-library';
const names = { en: 'Public Library', 'zh-TW': '公共曲庫', ja: '公開ライブラリ', ko: '공개 음악 라이브러리' };
const onDemandNames = { en: 'Mornye', 'zh-TW': 'Mornye', ja: 'Mornye', ko: 'Mornye' };
const idPattern = /^(?!sp-)[A-Za-z0-9_-]{1,128}$/;
type Row = { id: string; title: string; artist?: string; album?: string; durationMs?: number };
const asSong = (row: Row): FoliumSourceSong => ({
    id: row.id, title: row.title,
    artists: row.artist ? [{ id: row.artist, name: row.artist, ref: false }] : [],
    ...(row.album ? { album: { id: row.album, name: row.album, ref: false } } : {}),
    durationMs: row.durationMs,
});

export function registerMornyePublicSource(): boolean {
    if (typeof window === 'undefined' || window.__FOLIA_RUNTIME_CONFIG__?.mornyePublicLibrary !== true) return false;
    const onDemand = window.__FOLIA_RUNTIME_CONFIG__?.mornyeOnDemand === true;
    const labels = onDemand ? onDemandNames : names;
    const acceptsId = (id: string) => onDemand ? /^sp-[A-Za-z0-9]{22}$/.test(id) : idPattern.test(id);
    const get = async (path: string, params: Record<string, string>) => {
        const response = await fetch(`${api}/${path}?${new URLSearchParams(params)}`, {
            signal: AbortSignal.timeout(7500), credentials: 'omit', redirect: 'error',
        });
        if (path === 'song' && response.status === 404) return null;
        if (!response.ok) throw new Error(`Public library unavailable (HTTP ${response.status})`);
        return response.json();
    };
    const lookup = async (id: string) => {
        if (!acceptsId(id)) return null;
        const data = await get('song', { id });
        return data?.song?.id === id ? asSong(data.song) : null;
    };
    registerFoliumWebSource({
        package: { manifest: { id: 'mornye-public', name: 'Public Library', version: '1.0.0', sources: [
            { id: 'mornye-public', name: labels, requires: ['search@1', 'songs@1', 'playback.audio@1'] },
        ] }, locales: {} },
        create: () => ({
            id: 'mornye-public', displayName: labels, mark: { letter: 'F', color: '#367870' },
            capabilities: {
                'search@1': {
                    access: 'anonymous',
                    async searchSongs(query, limit, offset) {
                        const q = query.trim().slice(0, 100);
                        if (!q) return { items: [], hasMore: false, nextOffset: offset };
                        const { items: rows }: { items: Row[] } = await get('search', { q });
                        const items = rows.slice(offset, offset + limit).map(asSong);
                        return { items, hasMore: offset + items.length < rows.length, nextOffset: offset + items.length };
                    },
                },
                'songs@1': { getSong: lookup, getAvailability: () => ({ state: 'playable' }) },
                'playback.audio@1': {
                    audioQualityLevels: ['standard'],
                    async getAudioSource(song) {
                        if (!await lookup(song.id)) return null;
                        return { url: new URL(`${api}/audio?${new URLSearchParams({ id: song.id })}`, window.location.origin).href, quality: 'standard' };
                    },
                },
            },
        }),
    });
    return true;
}
