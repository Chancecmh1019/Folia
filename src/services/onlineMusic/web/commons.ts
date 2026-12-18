import type { FoliumSourceDef } from '../../../mods/folium/sources/contract';
import { approvedCommonsRecording, searchApprovedCommonsRecordings, type CommonsRecording } from './commonsRecordings';
import { registerFoliumWebSource } from './foliumWebSource';

export const COMMONS_PROVIDER = 'wikimedia-commons';

const song = (recording: CommonsRecording) => ({
    id: recording.id, title: recording.title,
    artists: [{ id: recording.performer, name: recording.performer, ref: false as const }],
});

export function createCommonsSource(): FoliumSourceDef {
    return {
        id: COMMONS_PROVIDER, displayName: 'Wikimedia Commons', mark: { letter: 'W', color: '#286c83' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const items = searchApprovedCommonsRecordings(query);
                    const start = Math.max(0, offset);
                    const end = Math.min(items.length, start + Math.max(1, limit));
                    return { items: items.slice(start, end).map(song), hasMore: end < items.length, nextOffset: Math.max(start, end) };
                },
            },
            'songs@1': {
                async getSong(id) {
                    const recording = approvedCommonsRecording(id);
                    return recording ? song(recording) : null;
                },
                getPageUrl: track => approvedCommonsRecording(track.id)?.pageUrl ?? null,
            },
        },
    };
}

export function registerCommonsWebSource(): boolean {
    if (typeof window === 'undefined' || window.__FOLIA_RUNTIME_CONFIG__?.commonsRecordingsGuest !== true) return false;
    if (!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"')) return false;
    const name = 'Wikimedia Commons';
    registerFoliumWebSource({
        package: { manifest: { id: COMMONS_PROVIDER, name, version: '1.0.0',
            sources: [{ id: COMMONS_PROVIDER, name, requires: ['search@1', 'songs@1'] }] }, locales: {} },
        create: createCommonsSource,
    });
    return true;
}
