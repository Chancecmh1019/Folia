// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { SongResult } from '@/types';
import {
    canOpenPlaylistPickerFor,
    readLastAddToPlaylistPane,
    readLastFoliaPlaylistId,
    rememberAddToPlaylistPane,
    rememberLastFoliaPlaylistId,
    useAddToPlaylistStore,
} from '@/stores/useAddToPlaylistStore';

// test/unit/stores/addToPlaylistStore.test.ts
// 「收藏到歌單」能不能開啟：收藏框的 Folia 欄收任何來源的歌，所以有來源的歌都能開，只有舞臺歌不行。
// 以及選擇器的開合帶不帶歌、帶不帶「誰要的」，和兩次開啟之間記住的兩樣東西（上次那一欄、上次那張 Folia 歌單）。

const local = { id: 'l1', name: 'L', isLocal: true, localRef: { songId: 'l1' } } as unknown as SongResult;
const navidrome = { id: 'n1', name: 'N', isNavidrome: true, navidromeData: { id: 'n1' } } as unknown as SongResult;
const online = { id: 7, name: 'O', ar: [], al: { name: '' }, sourceRef: { kind: 'online', providerId: 'netease', mediaId: '7' } } as unknown as SongResult;
const stage = { id: 9, name: 'S', ar: [], al: { name: '' }, isStage: true, sourceRef: { kind: 'stage', mediaId: '9' } } as unknown as SongResult;

describe('canOpenPlaylistPickerFor', () => {
    it('takes a song of any source', () => {
        expect(canOpenPlaylistPickerFor(local)).toBe(true);
        expect(canOpenPlaylistPickerFor(navidrome)).toBe(true);
        expect(canOpenPlaylistPickerFor(online)).toBe(true);
    });

    it('refuses a stage song, which belongs to no source', () => {
        expect(canOpenPlaylistPickerFor(stage)).toBe(false);
    });
});

describe('useAddToPlaylistStore', () => {
    it('opens for the given songs, or for the shown song when given none, and forgets them on close', () => {
        const store = useAddToPlaylistStore.getState();
        store.open([local, navidrome]);
        expect(useAddToPlaylistStore.getState()).toMatchObject({ isOpen: true, songs: [local, navidrome], origin: null });
        store.close();
        expect(useAddToPlaylistStore.getState()).toMatchObject({ isOpen: false, songs: null });
        store.open([]);
        expect(useAddToPlaylistStore.getState().songs).toBeNull();
        store.close();
    });

    it('keeps who asked while it is open, and only with songs of its own', () => {
        const store = useAddToPlaylistStore.getState();
        store.open([local, online], 'scratchpad');
        expect(useAddToPlaylistStore.getState().origin).toBe('scratchpad');
        store.close();
        expect(useAddToPlaylistStore.getState().origin).toBeNull();
        store.open([], 'scratchpad');
        expect(useAddToPlaylistStore.getState().origin).toBeNull();
        store.close();
    });
});

describe('what the picker remembers', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('starts on the Folia pane and with no playlist', () => {
        expect(readLastAddToPlaylistPane()).toBe('folia');
        expect(readLastFoliaPlaylistId()).toBeNull();
    });

    it('remembers the pane and the Folia playlist used last', () => {
        rememberAddToPlaylistPane('source');
        rememberLastFoliaPlaylistId('playlist-1');
        expect(readLastAddToPlaylistPane()).toBe('source');
        expect(readLastFoliaPlaylistId()).toBe('playlist-1');
        rememberAddToPlaylistPane('folia');
        expect(readLastAddToPlaylistPane()).toBe('folia');
    });

    it('reads a value it does not know as the Folia pane', () => {
        localStorage.setItem('add_to_playlist_last_pane', 'elsewhere');
        expect(readLastAddToPlaylistPane()).toBe('folia');
    });
});
