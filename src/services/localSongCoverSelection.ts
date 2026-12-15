import { isBlob } from '../utils/blobGuards';
import type { CoverArtArchiveSelection } from './musicBrainzMetadataSearch';

export type LocalSongCoverSelection = { source: 'local-image'; image: Blob };
export type LibraryCoverSelection = CoverArtArchiveSelection | LocalSongCoverSelection;

export const MAX_LOCAL_SONG_COVER_BYTES = 1_048_576;
export const MAX_LOCAL_SONG_COVER_EDGE = 2048;
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2]);

function dimensions(bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length >= 33 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)
        && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
        return { mime: 'image/png', width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (bytes[0] !== 255 || bytes[1] !== 216) return;
    // Validate the size before passing user bytes to an image decoder.
    for (let offset = 2; offset + 4 <= bytes.length;) {
        if (bytes[offset++] !== 255) return;
        while (bytes[offset] === 255) offset++;
        const marker = bytes[offset++];
        if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return;
        const length = view.getUint16(offset);
        if (length < 2 || offset + length > bytes.length) return;
        if (JPEG_SOF.has(marker) && length >= 8) {
            return { mime: 'image/jpeg', width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
        }
        offset += length;
    }
}

export async function prepareLocalSongCover(image: Blob): Promise<Blob> {
    if (!isBlob(image) || !image.size || image.size > MAX_LOCAL_SONG_COVER_BYTES) throw new Error('Invalid local cover size');
    const bytes = new Uint8Array(await image.arrayBuffer());
    const metadata = dimensions(bytes);
    if (!metadata || !metadata.width || !metadata.height
        || metadata.width > MAX_LOCAL_SONG_COVER_EDGE || metadata.height > MAX_LOCAL_SONG_COVER_EDGE) {
        throw new Error('Invalid local cover format or dimensions');
    }
    return new Blob([bytes], { type: metadata.mime });
}

/** Reject corrupt images before they can become a persistent library override. */
export async function validateLocalSongCover(image: Blob): Promise<Blob> {
    const normalized = await prepareLocalSongCover(image);
    if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(normalized);
        try {
            if (!bitmap.width || !bitmap.height || bitmap.width > MAX_LOCAL_SONG_COVER_EDGE
                || bitmap.height > MAX_LOCAL_SONG_COVER_EDGE) throw new Error('Invalid decoded cover dimensions');
        } finally { bitmap.close(); }
    } else {
        const url = URL.createObjectURL(normalized);
        try {
            const preview = new Image();
            preview.src = url;
            await preview.decode();
            if (!preview.naturalWidth || !preview.naturalHeight || preview.naturalWidth > MAX_LOCAL_SONG_COVER_EDGE
                || preview.naturalHeight > MAX_LOCAL_SONG_COVER_EDGE) throw new Error('Invalid decoded cover dimensions');
        } finally { URL.revokeObjectURL(url); }
    }
    return normalized;
}
