import { describe, expect, it } from 'vitest';
import { MAX_LOCAL_SONG_COVER_BYTES, prepareLocalSongCover } from '@/services/localSongCoverSelection';

const png = () => Uint8Array.from(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFElEQVR4nGPUD8hjgAEmBiSAwgEAIp4A877FOpwAAAAASUVORK5CYII=', 'base64',
));
const jpegHeader = (width: number, height: number) => Uint8Array.of(
    0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0,
);

describe('local song cover file preflight', () => {
    it('recognizes bounded image headers independently of the filename and declared MIME', async () => {
        const image = png();
        const result = await prepareLocalSongCover(new Blob([image], { type: 'application/octet-stream' }));
        expect(result.type).toBe('image/png');
        expect(new Uint8Array(await result.arrayBuffer())).toEqual(image);
        const jpeg = await prepareLocalSongCover(new Blob([jpegHeader(640, 480)]));
        expect(jpeg.type).toBe('image/jpeg'); // Header preflight only, not actual JPEG decode.
    });

    it('rejects markup, undersized JPEG headers, zero sizes and oversized decoded dimensions', async () => {
        const largePng = png();
        new DataView(largePng.buffer).setUint32(16, 100_000);
        for (const bad of [
            new Blob(['<svg><script/></svg>'], { type: 'image/png' }), new Blob([jpegHeader(800, 800).slice(0, 10)]),
            new Blob([jpegHeader(0, 100)]), new Blob([jpegHeader(9000, 9000)]), new Blob([largePng]),
        ]) await expect(prepareLocalSongCover(bad)).rejects.toThrow('format or dimensions');
    });

    it('rejects oversized inputs without reading their payload', async () => {
        const tooLarge = new Blob([new Uint8Array(MAX_LOCAL_SONG_COVER_BYTES + 1)]);
        await expect(prepareLocalSongCover(tooLarge)).rejects.toThrow('size');
    });
});
