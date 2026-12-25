// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalSongMetadataMatchDialog } from '@/components/modal/LocalSongMetadataMatchDialog';
import i18n from '@/i18n/config';
import { searchManualOnlineMetadata, type OnlineMetadataCandidate } from '@/services/onlineMetadataSearchService';
import type * as OnlineMetadataSearchService from '@/services/onlineMetadataSearchService';
import type { LocalSong, SongResult } from '@/types';
import { buildLyricSearchQuery } from '@/utils/lyrics/searchQuery';

// test/unit/localSongEdit/metadataMatchDialogSearch.test.ts
// The metadata match window searches once as it opens, with the search text it starts from and against what the song
// shows (or without it, when that cannot be read), and again when it moves to another source: its tab chosen, or the
// source shown gone away. Moving drops what the source before found, and its answer when it comes late. Typing in the
// box searches nothing until it is sent; choosing the tab already shown searches nothing and keeps the results. Once a
// search has ended, an empty list says whether it found nothing or failed, not "search".

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
    resolveShown: null as ((value: unknown) => void) | null,
    rejectShown: null as ((error: unknown) => void) | null,
    ready: ['qq', 'kugou'] as string[],
}));

vi.mock('@/hooks/useCrossSourceParticipants', () => ({
    useCrossSourceParticipants: () => ({ ready: state.ready, routes: {} }),
}));
vi.mock('@/services/localSongShownMetadata', () => ({
    loadLocalSongShownMetadata: () => new Promise((resolve, reject) => {
        state.resolveShown = resolve;
        state.rejectShown = reject;
    }),
}));
vi.mock('@/services/onlineMetadataSearchService', async (importOriginal) => ({
    ...await importOriginal<typeof OnlineMetadataSearchService>(),
    searchManualOnlineMetadata: vi.fn(async () => []),
}));
const persistDraft = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('@/services/localLibraryCatalogService', async importOriginal => ({
    ...await importOriginal<typeof import('@/services/localLibraryCatalogService')>(),
    applyManualLibraryDraft: persistDraft,
}));
vi.mock('@/services/onlineMusic/omni', () => ({ omni: { getProviderLabel: (id: string) => id } }));

const song = {
    id: 'a',
    fileName: 'Someone - Song.flac',
    filePath: 'Library/Someone - Song.flac',
    title: 'Song',
    titleOrigin: 'import',
    importedMetadata: { title: 'Song', titleSource: 'embedded', artistNames: ['Someone'], artistSource: 'embedded', albumName: 'Album' },
    duration: 200000,
    fileSize: 1,
    mimeType: 'audio/flac',
    addedAt: 1,
} as LocalSong;

const SHOWN = { title: 'Song', artists: ['Someone'], album: 'Album', usesOnlineMetadata: false, usesOnlineCover: false };

const candidate = (source: string, title: string): OnlineMetadataCandidate => ({
    source, songId: title, title, artists: [{ name: 'Someone' }], album: { name: 'Album' }, durationMs: 200000,
    score: 90, titleMatched: true, artistMatched: true, albumMatched: true, durationMatched: true, raw: {} as SongResult,
});

let root: Root | null = null;
let host: HTMLElement | null = null;

const render = () => act(() => root!.render(React.createElement(LocalSongMetadataMatchDialog, {
    song, isDaylight: false, onClose: () => {}, onChanged: async () => {},
})));
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const showRead = async () => {
    await act(async () => { state.resolveShown!(SHOWN); });
    await settle();
};
const searches = () => vi.mocked(searchManualOnlineMetadata).mock.calls.map(([source, target, customQuery]) => ({ source, query: customQuery ?? buildLyricSearchQuery(target.title, target.artist, target.album), artist: target.artist }));
const button = (label: string) => [...host!.querySelectorAll('button')].find(node => node.textContent === label)!;
/** The titles in the result list. */
const shownTitles = () => [...host!.querySelectorAll('button span.block.truncate.font-bold')].map(node => node.textContent);
const text = () => host!.textContent ?? '';

beforeEach(() => {
    state.ready = ['qq', 'kugou'];
    vi.mocked(searchManualOnlineMetadata).mockReset();
    vi.mocked(searchManualOnlineMetadata).mockResolvedValue([]);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    render();
});

afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    state.resolveShown = null;
    state.rejectShown = null;
});

describe('the metadata match window searches by itself', () => {
    it('searches the first source as it opens, once what the song shows is read', async () => {
        await settle();
        // The scores are counted against what the song shows: not before it is read.
        expect(searches()).toEqual([]);
        await act(async () => { state.resolveShown!({ ...SHOWN, artists: ['Someone Shown'] }); });
        await settle();
        expect(searches()).toEqual([{ source: 'qq', query: 'Song - Someone Shown - Album', artist: 'Someone Shown' }]);
    });

    it('still searches as it opens when what the song shows cannot be read', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await act(async () => { state.rejectShown!(new Error('broken')); });
        await settle();
        expect(searches()).toEqual([{ source: 'qq', query: 'Song - Someone - Album', artist: 'Someone' }]);
        warn.mockRestore();
    });

    it('searches another source when its tab is chosen, and not for typing', async () => {
        await showRead();
        expect(searches()).toHaveLength(1);

        const input = host!.querySelector('input[type="search"]')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Other text');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await settle();
        expect(searches()).toHaveLength(1);

        act(() => button(i18n.t('localMusic.kugouSource')).click());
        await settle();
        expect(searches().at(-1)).toEqual({ source: 'kugou', query: 'Other text', artist: 'Someone' });
        expect(searches()).toHaveLength(2);
    });

    it('keeps the results and searches nothing when the tab already shown is chosen', async () => {
        vi.mocked(searchManualOnlineMetadata).mockResolvedValue([candidate('qq', 'Song from QQ')]);
        await showRead();
        expect(shownTitles()).toEqual(['Song from QQ']);

        act(() => button(i18n.t('localMusic.qqSource')).click());
        await settle();
        expect(searches()).toHaveLength(1);
        expect(shownTitles()).toEqual(['Song from QQ']);
    });

    it('drops a pending result when all sources disappear and searches again when one returns', async () => {
        let answerDisconnected: (value: OnlineMetadataCandidate[]) => void = () => {};
        vi.mocked(searchManualOnlineMetadata)
            .mockImplementationOnce(() => new Promise(resolve => { answerDisconnected = resolve; }))
            .mockResolvedValueOnce([candidate('qq', 'Current source result')]);
        await showRead();
        expect(searches()).toHaveLength(1);

        state.ready = [];
        render();
        await act(async () => answerDisconnected([candidate('qq', 'Stale disconnected result')]));
        await settle();
        expect(shownTitles()).toEqual([]);

        state.ready = ['qq'];
        render();
        await settle();
        expect(searches()).toHaveLength(2);
        expect(shownTitles()).toEqual(['Current source result']);
    });

    it('drops what the source before found when it answers after the tab was changed', async () => {
        let answerQq: (value: OnlineMetadataCandidate[]) => void = () => {};
        vi.mocked(searchManualOnlineMetadata).mockImplementation(source => (source === 'qq'
            ? new Promise((resolve) => { answerQq = resolve; })
            : Promise.resolve([candidate('kugou', 'Song from KuGou')])));
        await showRead();

        act(() => button(i18n.t('localMusic.kugouSource')).click());
        await settle();
        expect(shownTitles()).toEqual(['Song from KuGou']);

        await act(async () => { answerQq([candidate('qq', 'Late song from QQ')]); });
        await settle();
        expect(shownTitles()).toEqual(['Song from KuGou']);
    });

    it('clears the results and searches the next source when the one shown goes away', async () => {
        let answerKugou: (value: OnlineMetadataCandidate[]) => void = () => {};
        vi.mocked(searchManualOnlineMetadata).mockImplementation(source => (source === 'qq'
            ? Promise.resolve([candidate('qq', 'Song from QQ')])
            : new Promise((resolve) => { answerKugou = resolve; })));
        await showRead();
        expect(shownTitles()).toEqual(['Song from QQ']);

        state.ready = ['kugou'];
        render();
        await settle();
        // The KuGou search is under way: what QQ found is not left standing as if it were KuGou's.
        expect(searches().at(-1)?.source).toBe('kugou');
        expect(shownTitles()).toEqual([]);

        await act(async () => { answerKugou([candidate('kugou', 'Song from KuGou')]); });
        await settle();
        expect(shownTitles()).toEqual(['Song from KuGou']);
    });
});

describe('the metadata match window says how a search ended', () => {
    it('asks for a search before there was one, then says it found nothing', async () => {
        expect(text()).toContain(i18n.t('localMusic.enterMetadataSearch'));
        await showRead();
        expect(text()).toContain(i18n.t('localMusic.noResults'));
        expect(text()).not.toContain(i18n.t('localMusic.enterMetadataSearch'));
    });

    it('says the search failed when it did', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(searchManualOnlineMetadata).mockRejectedValue(new Error('offline'));
        await showRead();
        expect(text()).toContain(i18n.t('search.error'));
        expect(text()).not.toContain(i18n.t('localMusic.enterMetadataSearch'));
        error.mockRestore();
    });
});

it('lets a user pick an edition, import its draft, keep a manual title and approve its cover separately', async () => {
    const recording = 'fedcba98-7654-4321-abcd-123456789abc';
    const release = '12345678-1234-4321-abcd-123456789abc';
    const otherRelease = '2b3c4d5e-1234-4321-abcd-123456789abc';
    const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTbcAAAAASUVORK5CYII=';
    const api = vi.fn(async (_: string, input: { operation: string; id?: string }) => {
        if (input.operation === 'recording-search') return { recordings: [{
            id: recording, title: '夜明け', 'artist-credit': [{ name: '가수' }],
            releases: [{ id: release, title: 'Original 1999' }, { id: otherRelease, title: 'Remaster 2026' }],
        }] };
        if (input.operation === 'release') return { id: input.id, media: [{ position: 2, tracks: [{ position: 4, recording: { id: recording } }] }] };
        if (input.id === otherRelease) return { mime: 'image/png', base64 };
        return null;
    });
    await i18n.changeLanguage('en');
    vi.stubGlobal('electron', { musicBrainzMetadata: api, cancelMusicBrainzMetadata: async () => {} });
    persistDraft.mockClear();
    const click = async (part: string) => {
        const match = [...host!.querySelectorAll('button')].find(node => node.textContent?.includes(part))!;
        expect(match, part).toBeTruthy();
        await act(async () => match.click());
    };
    try {
        render();
        await showRead();
        await act(async () => button('MusicBrainz').click());
        await click('Search · MusicBrainz');
        await click('Original 1999');
        await click('Preview front cover');
        expect(text()).toContain('No front cover for this edition.');
        await click('Remaster 2026');
        await click('Import selected result into draft');
        const title = host!.querySelector('input:not([type="search"])')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Manual title');
            title.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click('Preview front cover');
        expect(button('Use this cover in the library')).toBeTruthy();
        expect(persistDraft).not.toHaveBeenCalled();
        await click('Use this cover in the library');
        await click('Apply to Folia library');
        expect(persistDraft).toHaveBeenCalledExactlyOnceWith(song.id, {
            title: 'Manual title', artists: ['가수'], album: 'Remaster 2026', trackNumber: 4, discNumber: 2,
            libraryCover: { releaseId: otherRelease, url: `data:image/png;base64,${base64}` },
        });
    } finally { vi.unstubAllGlobals(); }
});
