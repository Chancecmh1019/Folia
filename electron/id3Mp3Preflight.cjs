'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const MAX_TAG_BYTES = 4 * 1024 * 1024;
const MAX_TEXT_BYTES = 4096;
const IDS = Object.freeze({ title: 'TIT2', artist: 'TPE1', album: 'TALB', albumArtist: 'TPE2', track: 'TRCK', disc: 'TPOS', genre: 'TCON' });
const sameFile = (a,b) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
const syncSafe = n => Buffer.from([(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127]);
const readSafe = b => {
    if (b.length !== 4 || b.some(x => x >= 128)) throw new Error('Invalid ID3 syncsafe size');
    return b.reduce((n, byte) => (n << 7) | byte, 0);
};
const readAt = async (file, count, position) => {
    const out = Buffer.alloc(count);
    let done = 0;
    while (done < count) {
        const { bytesRead } = await file.read(out, done, count - done, position + done);
        if (!bytesRead) throw new Error('Truncated MP3');
        done += bytesRead;
    }
    return out;
};
const signature = (stat, tag) => createHash('sha256').update([stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')).update(tag).digest('hex');
const layer3 = head => head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x18) !== 0x08
    && (head[1] & 6) === 2 && (head[2] & 0xf0) !== 0xf0 && (head[2] & 0x0c) !== 0x0c;

async function readDescriptor(file, stat) {
    const size = Number(stat.size);
    if (!Number.isSafeInteger(size) || size < 14) throw new Error('MP3 too small or too large');
    const header = await readAt(file, 10, 0);
    let version = 3, tag = Buffer.alloc(0), offset = 0;
    if (header.subarray(0,3).toString('ascii') === 'ID3') {
        version = header[3];
        if ((version !== 3 && version !== 4) || header[4] !== 0 || header[5] !== 0) {
            throw new Error('Unsupported ID3 tag version or flags');
        }
        const length = readSafe(header.subarray(6,10));
        offset = 10 + length;
        if (length > MAX_TAG_BYTES || offset + 4 > size) throw new Error('Unsupported ID3 tag length');
        tag = await readAt(file, offset, 0);
    }
    if (!layer3(await readAt(file, 4, offset))) throw new Error('No MPEG Layer III audio header');
    const frames = [];
    let pos = 10;
    while (pos < tag.length) {
        if (tag[pos] === 0) {
            if (tag.subarray(pos).some(x => x !== 0)) throw new Error('Malformed ID3 padding');
            break;
        }
        if (tag.length - pos < 10) throw new Error('Truncated ID3 frame');
        const frameId = tag.toString('ascii',pos,pos+4);
        if (!/^[A-Z0-9]{4}$/.test(frameId)) throw new Error('Unsupported ID3 frame identifier');
        const n = version === 4 ? readSafe(tag.subarray(pos+4,pos+8)) : tag.readUInt32BE(pos+4);
        if (!n || pos + 10 + n > tag.length) throw new Error('Malformed ID3 frame');
        frames.push({ id: frameId, flags: tag.readUInt16BE(pos+8), raw: tag.subarray(pos,pos+10+n) });
        pos += 10 + n;
    }
    return { version, offset, frames, fingerprint: signature(stat, tag) };
}

/** Opens read-only and rejects symlinks/hardlinks; does not write or expose paths to the renderer. */
async function inspectMp3(fileName, expectedFingerprint) {
    if (typeof fileName !== 'string' || !path.isAbsolute(fileName) || !/\.mp3$/i.test(fileName)) throw new Error('Select an MP3 file');
    const initial = await fs.lstat(fileName, { bigint: true });
    if (!initial.isFile() || initial.nlink !== 1n) throw new Error('Use an ordinary MP3 file with one filesystem link');
    const file = await fs.open(fileName, 'r');
    try {
        const stat = await file.stat({ bigint: true });
        if (!sameFile(initial, stat)) throw new Error('The file changed while it was opened');
        const result = await readDescriptor(file, stat);
        if (!sameFile(stat, await fs.lstat(fileName, { bigint: true })) || (expectedFingerprint && expectedFingerprint !== result.fingerprint)) {
            throw new Error('The MP3 changed; reopen the preview');
        }
        return result;
    } finally { await file.close(); }
}

function readTextFrame(frame) {
    if (!frame || frame.flags) return undefined;
    const data = frame.raw.subarray(10);
    try {
        switch (data[0]) {
        case 0: return data.subarray(1).toString('latin1').replace(/\0+$/g, '');
        case 1: {
            const mark = data.readUInt16BE(1);
            if (mark !== 0xfffe && mark !== 0xfeff || (data.length - 3) % 2) return undefined;
            const bytes = Buffer.from(data.subarray(3));
            if (mark === 0xfeff) bytes.swap16();
            return bytes.toString('utf16le').replace(/\0+$/g, '');
        }
        case 2:
            return (data.length - 1) % 2 ? undefined : Buffer.from(data.subarray(1)).swap16().toString('utf16le').replace(/\0+$/g, '');
        case 3: return new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(1)).replace(/\0+$/g, '');
        default: return undefined;
        }
    } catch { return undefined; }
}

function planId3Changes(descriptor, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid ID3 changes');
    return Object.entries(patch).flatMap(([field, value]) => {
        if (!Object.hasOwn(IDS, field) || (value !== null && (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value) > MAX_TEXT_BYTES))) {
            throw new Error('Unsupported ID3 field');
        }
        const frames = descriptor.frames.filter(frame => frame.id === IDS[field]);
        const before = readTextFrame(frames[0]);
        if (frames.length > 1 || (frames.length && before === undefined)) throw new Error('The existing ID3 field cannot be edited safely');
        let after = value?.trim() || null;
        if (field === 'track' || field === 'disc') {
            const existing = before?.match(/^([0-9]+)(?:\/([0-9]+))?$/);
            if (before && !existing) throw new Error('Unsupported track or disc format');
            const total = existing?.[2];
            if (after !== null && !/^[1-9][0-9]{0,3}$/.test(after)) throw new Error('Invalid track or disc number');
            if (total && (after === null || Number(after) > Number(total))) throw new Error('The change would discard or conflict with the existing total');
            if (total && after !== null) after = `${after}/${total}`;
        }
        return (before ?? null) === after ? [] : [{ field, before: before ?? null, after }];
    });
}

/** Builds a replacement ID3 tag in memory; unrelated frames retain their exact bytes and original encoding. */
function planId3Tag(descriptor, patch) {
    const selected = new Map();
    for (const [name, value] of Object.entries(patch)) {
        if (!Object.hasOwn(IDS, name) || (value !== null && (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value) > MAX_TEXT_BYTES))) {
            throw new Error('Unsupported ID3 field');
        }
        selected.set(IDS[name], value);
    }
    const kept = [];
    for (const frame of descriptor.frames) {
        if (!selected.has(frame.id)) kept.push(frame.raw);
        else if (frame.flags) throw new Error('Cannot safely edit a flagged ID3 frame');
    }
    for (const [id, value] of selected) {
        if (value === null || !value.trim()) continue;
        const payload = descriptor.version === 4
            ? Buffer.concat([Buffer.from([3]), Buffer.from(value, 'utf8')])
            : Buffer.concat([Buffer.from([1, 255, 254]), Buffer.from(value, 'utf16le')]);
        const header = Buffer.alloc(10);
        header.write(id, 0, 4, 'ascii');
        if (descriptor.version === 4) syncSafe(payload.length).copy(header, 4);
        else header.writeUInt32BE(payload.length, 4);
        kept.push(header, payload);
    }
    const body = Buffer.concat(kept);
    if (body.length > MAX_TAG_BYTES) throw new Error('Proposed ID3 tag is too large');
    return Buffer.concat([Buffer.from([73,68,51,descriptor.version,0,0]),syncSafe(body.length),body]);
}
module.exports = { inspectMp3, planId3Tag, planId3Changes };
