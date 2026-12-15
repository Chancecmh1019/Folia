import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalSong } from '@/types';
import { appDatabase } from '@/services/appDatabase';
import { applyLocalLyricDraft, isEditableLineLrc, localLyricDraftSnapshot, undoLocalLyricDraft } from '@/services/localLibraryLyricDraft';
import { resolveLocalSongLyrics } from '@/utils/lyrics/localSongLyrics';

// This Node test uses the actual LRC parser without the browser worker transport.
vi.mock('@/utils/lyrics/workerClient', async () => {
    const { parseLRC } = await import('@/utils/lyrics/parserCore');
    return { parseLyricsAsync: async (_format: string, text: string, translation?: string) => parseLRC(text, translation) };
});

const original: LocalSong = {
    id: 'fixture', fileName: 'fixture.mp3', filePath: 'Library/fixture.mp3', title: 'Track', titleOrigin: 'import',
    importedMetadata: { title: 'Track', titleSource: 'filename', artistNames: [] },
    fileSize: 1, mimeType: 'audio/mpeg', duration: 20_000, addedAt: 1,
    hasEmbeddedLyrics: true, embeddedLyricsContent: '[00:00.000]File original',
    hasEmbeddedTranslationLyrics: true, embeddedTranslationLyricsContent: '[00:00.000]檔案翻譯',
    hasLocalTranslationLyrics: true, localTranslationLyricsContent: '[00:00.000]曲庫翻譯', localTranslationLyricsOrigin: 'upload',
    lyricsSource: 'embedded',
};
const lrc = '[ti:Track]\r\n[00:00.000]첫 줄\r\n[00:01.250]第二行';

describe('local library LRC draft', () => {
    beforeEach(async () => { await appDatabase.delete(); await appDatabase.open(); await appDatabase.local_music.put(original); });
    afterEach(() => appDatabase.delete());

    it('preserves line timestamps and pinned embedded data while making only the explicit library copy active', async () => {
        const receipt = await applyLocalLyricDraft(original.id, lrc, localLyricDraftSnapshot(original));
        appDatabase.close();
        await appDatabase.open();
        const saved = (await appDatabase.local_music.get(original.id))!;
        expect(saved).toMatchObject({
            filePath: original.filePath, embeddedLyricsContent: original.embeddedLyricsContent,
            embeddedTranslationLyricsContent: original.embeddedTranslationLyricsContent,
            localTranslationLyricsContent: original.localTranslationLyricsContent,
            localLyricsContent: lrc, lyricsSource: 'local', localLyricsOrigin: 'upload',
        });
        const playback = await resolveLocalSongLyrics(saved, 'online');
        expect(playback.source).toBe('local');
        expect(playback.lyrics?.lines.map(line => line.startTime)).toEqual([0, 1.25]);
        await undoLocalLyricDraft(receipt);
        const restored = (await appDatabase.local_music.get(original.id))!;
        expect(localLyricDraftSnapshot(restored)).toEqual(localLyricDraftSnapshot(original));
        expect(await resolveLocalSongLyrics(restored, 'online')).toMatchObject({ source: 'embedded' });
    });

    it('rejects malformed, untimed, word-timed and stale inputs, preserving the current version', async () => {
        for (const bad of ['plain text', '[00:62.001]bad', '[00:00.00]<00:00.010>text', '[00:00.00]\n']) {
            expect(isEditableLineLrc(bad)).toBe(false);
            expect(() => applyLocalLyricDraft(original.id, bad, localLyricDraftSnapshot(original))).toThrow('standard');
        }
        const advanced = { ...original, localLyricsContent: '[0,1000](0,100,0)Text', hasLocalLyrics: true, localLyricsFormat: 'qrc' as const };
        await appDatabase.local_music.put(advanced);
        await expect(applyLocalLyricDraft(original.id, lrc, localLyricDraftSnapshot(original))).rejects.toThrow('changed');
        await expect(applyLocalLyricDraft(original.id, lrc, localLyricDraftSnapshot(advanced))).rejects.toThrow('different format');
        expect(await appDatabase.local_music.get(original.id)).toEqual(advanced);
    });
});
