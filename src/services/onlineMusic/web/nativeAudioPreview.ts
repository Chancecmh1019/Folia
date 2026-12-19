import type { FoliumSourceDef, FoliumSourceSong } from '../../../mods/folium/sources/contract';
import { registerFoliumWebSource } from './foliumWebSource';

export const NATIVE_AUDIO_QA_ID = 'folia-native-audio-qa';
const QA_ORIGIN = 'https://folia-native-audio-qa.folia-one.pages.dev';
const PR123_ORIGIN = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
const RECORDING_ID = 'original-sync-demo-v1';

const track: FoliumSourceSong = {
    id: RECORDING_ID,
    title: 'Folia Sync Demo',
    artists: [{ id: 'folia-qa', name: 'Folia QA', ref: false }],
    album: { id: 'folia-qa-sync-demo', name: 'Original audio fixture', ref: false },
    durationMs: 20_000,
    aliases: ['同步測試', '動態歌詞測試'],
};

const timingCues = [
    '[00:00.00]原創測試音訊，非 ytify 音源',
    '[00:05.00]第二段：歌詞應跟著播放進度前進',
    '[00:10.00]第三段：暫停時，這行應一起停住',
    '[00:15.00]第四段：拖曳進度，歌詞應跟著跳轉',
].join('\n');

export function createNativeAudioPreviewSource(origin: string): FoliumSourceDef {
    const name = 'Folia QA · 原創音源測試';
    const audio = new URL('/folia-native-qa/sync-demo.mp3', origin).href;
    return {
        id: NATIVE_AUDIO_QA_ID,
        displayName: name,
        mark: { letter: 'F', color: '#437f70' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const words = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
                    const names = [track.title, ...track.artists.map(artist => artist.name), ...(track.aliases ?? [])].join(' ').toLowerCase();
                    const found = words.length > 0 && words.every(word => names.includes(word));
                    return { items: found && offset === 0 && limit > 0 ? [track] : [], hasMore: false };
                },
            },
            'songs@1': { async getSong(id) { return id === RECORDING_ID ? track : null; } },
            'playback.audio@1': {
                audioQualityLevels: ['standard'],
                async getAudioSource(song) { return song.id === RECORDING_ID ? { url: audio, quality: 'standard' } : null; },
            },
            'lyrics@1': {
                access: 'anonymous',
                async getLyrics(song) { return song.id === RECORDING_ID ? { main: { format: 'lrc', text: timingCues } } : null; },
            },
        },
    };
}

export function registerNativeAudioPreviewSource(): boolean {
    if (typeof window === 'undefined' || ![QA_ORIGIN, PR123_ORIGIN].includes(window.location.origin)) return false;
    const name = 'Folia QA · 原創音源測試';
    registerFoliumWebSource({
        package: { manifest: { id: NATIVE_AUDIO_QA_ID, name, version: '1.0.0',
            sources: [{ id: NATIVE_AUDIO_QA_ID, name, requires: ['search@1', 'songs@1', 'playback.audio@1', 'lyrics@1'] }] }, locales: {} },
        create: () => createNativeAudioPreviewSource(window.location.origin),
    });
    return true;
}
