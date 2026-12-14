import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFoliaPlaylistFile } from '@/services/foliaPlaylist/foliaPlaylistFile';
import { readSongNotesFileText } from '@/components/song-notes/songNotesFile';

const readExample = (name: string) => readFileSync(new URL(`../../docs/examples/${name}`, import.meta.url), 'utf8');

describe('portable documentation examples', () => {
    it('parses the playlist example without dropping its sample track', () => {
        const parsed = parseFoliaPlaylistFile(readExample('example.folia-playlist.json'));
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.file.entries).toHaveLength(1);
            expect(parsed.file.invalidCount).toBe(0);
            expect(parsed.file.mismatchedIdCount).toBe(0);
        }
    });

    it('parses the notes example and keeps its fractional playback timestamp', () => {
        const parsed = readSongNotesFileText(readExample('example.folia-notes.json'));
        expect(parsed.kind).toBe('folia');
        if (parsed.kind === 'folia') {
            expect(parsed.data.songs).toHaveLength(1);
            expect(parsed.data.songs[0].comments[0].at).toBe(61.5);
            expect(parsed.data.invalidCount).toBe(0);
        }
    });
});
