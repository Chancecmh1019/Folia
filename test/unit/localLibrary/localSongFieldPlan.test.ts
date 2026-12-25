import { describe, expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import type { LocalLibraryAssignment } from '@/types/localLibrary';
import {
    buildLocalSongFieldTargets,
    getLocalSongFieldsToFill,
    resolveLocalSongFieldPlan,
} from '@/utils/localSongFieldPlan';
import { buildImportedMetadataSnapshot, EMBEDDED_METADATA_VERSION } from '@/utils/localSongMetadata';

// test/unit/localLibrary/localSongFieldPlan.test.ts
// Which layer each shown field of a local song comes from: manual > the file's tags > online (switch on) > file name > nothing.

const ALL_ON = { autoMatchTitle: true, autoMatchArtists: true, autoMatchAlbum: true, autoMatchCover: true };
const ALL_OFF = { autoMatchTitle: false, autoMatchArtists: false, autoMatchAlbum: false, autoMatchCover: false };

const online = {
    source: 'qq' as const,
    songId: 'mid',
    title: 'Online Title',
    artists: [{ name: 'Online Artist' }],
    album: { name: 'Online Album' },
    coverUrl: 'https://example.test/cover.jpg',
    matchMode: 'strict' as const,
    matchedAt: 1,
    fileSignature: 'sig-1',
};

const song = (patch: Partial<LocalSong> = {}): LocalSong => ({
    id: 'song',
    fileName: 'Artist - Title.flac',
    filePath: 'Library/Artist - Title.flac',
    title: 'Tag Title',
    titleOrigin: 'import',
    importedMetadata: { title: 'Tag Title', titleSource: 'embedded', artistNames: ['Tag Artist'], artistSource: 'embedded', albumName: 'Tag Album' },
    onlineMetadata: online,
    duration: 1,
    fileSize: 1,
    fileSignature: 'sig-1',
    mimeType: 'audio/flac',
    addedAt: 1,
    embeddedMetadataVersion: EMBEDDED_METADATA_VERSION,
    ...patch,
});

const fromFileName = (patch: Partial<LocalSong> = {}) => song({
    title: 'Title',
    importedMetadata: { title: 'Title', titleSource: 'filename', artistNames: ['Artist'], artistSource: 'filename' },
    ...patch,
});

const assignment = (patch: Partial<LocalLibraryAssignment> = {}): LocalLibraryAssignment => ({
    songId: 'song', artistEntityIds: [], artistOrigin: 'import', albumOrigin: 'import', updatedAt: 1, ...patch,
});

describe('resolveLocalSongFieldPlan', () => {
    it('never lets an online value over a tag', () => {
        expect(resolveLocalSongFieldPlan(song({ localCoverAssetId: 'sha256:a' }), assignment(), ALL_ON)).toEqual({
            title: 'import', artists: 'import', album: 'import', cover: 'import',
        });
    });

    it('fills values read off the file name and missing ones from the online match', () => {
        expect(resolveLocalSongFieldPlan(fromFileName(), assignment(), ALL_ON)).toEqual({
            title: 'online', artists: 'online', album: 'online', cover: 'online',
        });
    });

    it('keeps the file-name values and gaps when the switches are off', () => {
        expect(resolveLocalSongFieldPlan(fromFileName(), assignment(), ALL_OFF)).toEqual({
            title: 'filename', artists: 'filename', album: 'empty', cover: 'empty',
        });
        expect(resolveLocalSongFieldPlan(fromFileName(), assignment(), { ...ALL_ON, autoMatchAlbum: false }).album).toBe('empty');
    });

    it('keeps manual fields whatever the other layers say', () => {
        const plan = resolveLocalSongFieldPlan(
            fromFileName({ titleOrigin: 'manual-match' }),
            assignment({ artistOrigin: 'split', albumOrigin: 'manual' }),
            ALL_ON,
        );
        expect(plan).toMatchObject({ title: 'manual', artists: 'manual', album: 'manual' });
    });

    it('takes no online value for a song set to its own data, or from a candidate picked by hand', () => {
        expect(resolveLocalSongFieldPlan(fromFileName({ noAutoMatch: true }), assignment(), ALL_ON)).toEqual({
            title: 'filename', artists: 'filename', album: 'empty', cover: 'empty',
        });
        const declined = fromFileName({ onlineMetadata: { ...online, matchMode: 'manual' } });
        expect(resolveLocalSongFieldPlan(declined, assignment(), ALL_ON)).toMatchObject({
            title: 'filename', artists: 'filename', album: 'empty', cover: 'manual',
        });
    });

    it('counts a local cover still being migrated as there', () => {
        expect(resolveLocalSongFieldPlan(fromFileName({ localCoverNeedsAssetMigration: true }), assignment(), ALL_ON).cover).toBe('import');
    });

    it('reads a record scanned before artistSource existed as tagged', () => {
        const legacy = fromFileName({ importedMetadata: { title: 'Title', titleSource: 'filename', artistNames: ['Artist'] } });
        expect(resolveLocalSongFieldPlan(legacy, assignment(), ALL_ON).artists).toBe('import');
        const noArtist = fromFileName({ importedMetadata: { title: 'Title', titleSource: 'filename', artistNames: [] } });
        expect(resolveLocalSongFieldPlan(noArtist, assignment(), ALL_ON).artists).toBe('online');
    });
});

describe('which online matches may fill', () => {
    // 維護者定：只有新流程嚴格採納的結果能補缺；舊的寬鬆匹配（auto）和 v8 遷移來的（legacy）都不算。
    it('fills only from a strict match, not from an older loose or migrated one', () => {
        const nothingOnline = { title: 'filename', artists: 'filename', album: 'empty', cover: 'empty' };
        expect(resolveLocalSongFieldPlan(fromFileName({ onlineMetadata: { ...online, matchMode: 'auto' } }), assignment(), ALL_ON)).toEqual(nothingOnline);
        expect(resolveLocalSongFieldPlan(fromFileName({ onlineMetadata: { ...online, matchMode: 'legacy' } }), assignment(), ALL_ON)).toEqual(nothingOnline);
        expect(getLocalSongFieldsToFill(fromFileName({ onlineMetadata: { ...online, matchMode: 'auto' } }), assignment(), ALL_ON))
            .toEqual(['title', 'artists', 'album', 'cover']);
    });

    // 同一路徑換了一首歌（檔案簽名變了）：給舊檔案找的匹配不再算。
    it('fills nothing from a strict match taken for an earlier file at the same path', () => {
        const replaced = fromFileName({ fileSignature: 'sig-2' });
        expect(resolveLocalSongFieldPlan(replaced, assignment(), ALL_ON)).toEqual({
            title: 'filename', artists: 'filename', album: 'empty', cover: 'empty',
        });
        expect(getLocalSongFieldsToFill(replaced, assignment(), ALL_ON)).toEqual(['title', 'artists', 'album', 'cover']);
    });

    it('keeps an online cover shown since before the v8 migration like a picked one', () => {
        const migrated = fromFileName({ onlineMetadata: { ...online, matchMode: 'legacy' }, useOnlineCover: true });
        expect(resolveLocalSongFieldPlan(migrated, assignment(), ALL_OFF).cover).toBe('manual');
        expect(resolveLocalSongFieldPlan({ ...migrated, useOnlineCover: false }, assignment(), ALL_ON).cover).toBe('empty');
    });
});

describe('getLocalSongFieldsToFill', () => {
    // 掃描快速階段的半成品（還沒讀標籤）不能當成“標籤裡沒有”。
    it('lists nothing for a record whose tags are not read yet', () => {
        const quickPass = fromFileName({ onlineMetadata: undefined, embeddedMetadataVersion: undefined });
        expect(getLocalSongFieldsToFill(quickPass, assignment(), ALL_ON)).toEqual([]);
    });

    // 第二輪中-1：上一版（版本 7）掃過的記錄標籤已經讀過，升級後不用等重掃就參與計劃；沒有 artistSource 的歌手按標籤算。
    it('plans a record the previous release scanned without waiting for a re-read', () => {
        const previous = fromFileName({
            onlineMetadata: undefined,
            embeddedMetadataVersion: 7,
            importedMetadata: { title: 'Title', titleSource: 'filename', artistNames: ['Artist'] },
        });
        expect(getLocalSongFieldsToFill(previous, assignment(), ALL_ON)).toEqual(['title', 'album', 'cover']);
        expect(getLocalSongFieldsToFill({ ...previous, embeddedMetadataVersion: 6 }, assignment(), ALL_ON)).toEqual([]);
    });

    it('lists switched-on fields that are missing or from the file name once stored matches are counted', () => {
        const unmatched = fromFileName({ onlineMetadata: undefined });
        expect(getLocalSongFieldsToFill(unmatched, assignment(), ALL_ON)).toEqual(['title', 'artists', 'album', 'cover']);
        expect(getLocalSongFieldsToFill(unmatched, assignment(), { ...ALL_OFF, autoMatchAlbum: true })).toEqual(['album']);
        expect(getLocalSongFieldsToFill(fromFileName(), assignment(), ALL_ON)).toEqual([]);
        expect(getLocalSongFieldsToFill(song({ onlineMetadata: undefined, localCoverAssetId: 'sha256:a' }), assignment(), ALL_ON)).toEqual([]);
    });

    it('lists nothing for songs that must not be matched automatically', () => {
        const unmatched = { onlineMetadata: undefined };
        expect(getLocalSongFieldsToFill(fromFileName({ ...unmatched, markedPureMusic: true }), assignment(), ALL_ON)).toEqual([]);
        expect(getLocalSongFieldsToFill(fromFileName({ ...unmatched, noAutoMatch: true }), assignment(), ALL_ON)).toEqual([]);
    });
});

describe('a match let replace the file\'s cover', () => {
    const tagged = (patch: Partial<LocalSong> = {}) => song({ localCoverAssetId: 'sha256:a', localCoverSource: 'embedded', ...patch });

    it('shows the online cover over the file\'s while the cover switch is on', () => {
        const replacing = tagged({ onlineMetadata: { ...online, replacesLocalCover: true } });
        expect(resolveLocalSongFieldPlan(replacing, assignment(), ALL_ON).cover).toBe('online');
        expect(resolveLocalSongFieldPlan(replacing, assignment(), { ...ALL_ON, autoMatchCover: false }).cover).toBe('import');
        expect(resolveLocalSongFieldPlan(tagged(), assignment(), ALL_ON).cover).toBe('import');
    });

    it('replaces nothing from a match without a cover, a stale one or a song set to its own data', () => {
        const flagged = { ...online, replacesLocalCover: true };
        expect(resolveLocalSongFieldPlan(tagged({ onlineMetadata: { ...flagged, coverUrl: undefined } }), assignment(), ALL_ON).cover).toBe('import');
        expect(resolveLocalSongFieldPlan(tagged({ onlineMetadata: flagged, fileSignature: 'sig-2' }), assignment(), ALL_ON).cover).toBe('import');
        expect(resolveLocalSongFieldPlan(tagged({ onlineMetadata: flagged, noAutoMatch: true }), assignment(), ALL_ON).cover).toBe('import');
    });

    it('counts the file\'s cover as one to fill only when asked, and not once it is replaced', () => {
        const unmatched = tagged({ onlineMetadata: undefined });
        expect(getLocalSongFieldsToFill(unmatched, assignment(), ALL_ON)).toEqual([]);
        expect(getLocalSongFieldsToFill(unmatched, assignment(), ALL_ON, { replaceLocalCover: true })).toEqual(['cover']);
        expect(getLocalSongFieldsToFill(unmatched, assignment(), { ...ALL_ON, autoMatchCover: false }, { replaceLocalCover: true })).toEqual([]);
        const replaced = tagged({ onlineMetadata: { ...online, replacesLocalCover: true } });
        expect(getLocalSongFieldsToFill(replaced, assignment(), ALL_ON, { replaceLocalCover: true })).toEqual([]);
    });
});

describe('buildLocalSongFieldTargets', () => {
    it('writes online values as auto-match and the file\'s own as import, and leaves manual fields out', () => {
        const filled = fromFileName();
        const targets = buildLocalSongFieldTargets(
            filled,
            resolveLocalSongFieldPlan(filled, assignment({ albumOrigin: 'manual' }), ALL_ON),
        );
        expect(targets).toEqual({
            title: { value: 'Online Title', origin: 'auto-match' },
            artists: { names: ['Online Artist'], origin: 'auto-match' },
            useOnlineCover: true,
        });
        const restored = buildLocalSongFieldTargets(filled, resolveLocalSongFieldPlan(filled, assignment(), ALL_OFF), ['title', 'album']);
        expect(restored).toEqual({
            title: { value: 'Title', origin: 'import' },
            album: { name: undefined, origin: 'import' },
        });
    });
});

describe('buildImportedMetadataSnapshot artistSource', () => {
    it('says where the artist came from', () => {
        expect(buildImportedMetadataSnapshot({ fileName: 'a.flac', embeddedArtists: ['Tag'] }).artistSource).toBe('embedded');
        expect(buildImportedMetadataSnapshot({ fileName: 'a.flac', embeddedArtist: 'Tag', fallbackArtist: 'Name' })).toMatchObject({
            artistNames: ['Tag'], artistSource: 'embedded',
        });
        expect(buildImportedMetadataSnapshot({ fileName: 'a.flac', fallbackArtist: 'Name' })).toMatchObject({
            artistNames: ['Name'], artistSource: 'filename',
        });
        expect(buildImportedMetadataSnapshot({ fileName: 'a.flac' })).toMatchObject({ artistNames: [], artistSource: 'none' });
    });
});
