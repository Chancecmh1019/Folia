import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { inspectMp3, planId3Changes } = require('../../../electron/id3Mp3Preflight.cjs');
const { replaceMp3Tags, restoreMp3Tags } = require('../../../electron/id3Mp3WriteCandidate.cjs');

const { createId3WritebackSession } = require('../../../electron/id3WritebackSession.cjs');

const fixture = (version: number) => {
    const unrelated = Buffer.from('opaque artwork and lyrics fixture', 'utf8');
    const frame = Buffer.alloc(10);
    frame.write('APIC');
    frame[7] = unrelated.length; // under 128 in both encodings
    const text = (id: string, value: string) => {
        const bytes = Buffer.from('\0' + value, 'latin1');
        const h = Buffer.alloc(10);
        h.write(id);
        h[7] = bytes.length;
        return Buffer.concat([h, bytes]);
    };
    const payload = Buffer.concat([frame, unrelated, text('TIT2', 'Disk title A'), text('TRCK', '4/10'), text('TPOS', '1/2')]);
    const tag = Buffer.from([73, 68, 51, version, 0, 0, 0, 0, 0, payload.length]);
    const audio = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(4096, 42)]);
    return { original: Buffer.concat([tag, payload, audio]), audio, untouchedFrame: Buffer.concat([frame, unrelated]) };

};

describe('MP3 ID3 verified write and rollback', () => {
    it.each([3, 4])('preserves exact audio and unrelated frames on ID3v2.%s, and restores the exact original', async version => {
        const dir = await mkdtemp(join(tmpdir(), 'folia-id3-test-'));
        const file = join(dir, 'fixture.mp3');
        try {
            const { original, audio, untouchedFrame } = fixture(version);
            await writeFile(file, original);
            const pre = await inspectMp3(file);
            await expect(replaceMp3Tags(file, { title: 'New' }, pre.fingerprint, false)).rejects.toThrow('Confirm');
            expect(await readFile(file)).toEqual(original);
            const receipt = await replaceMp3Tags(file, { title: '夜明け', artist: 'AC/DC', track: '2' }, pre.fingerprint, true);
            const post = await inspectMp3(file);
            expect(await readFile(receipt.backup)).toEqual(original);
            expect((await readFile(file)).subarray(post.offset)).toEqual(audio);
            expect(planId3Changes(post, { track: '3' })).toEqual([{ field: 'track', before: '2/10', after: '3/10' }]);
            expect(() => planId3Changes(post, { disc: '3' })).toThrow('existing total');
            expect(post.frames.find((frame: { id: string }) => frame.id === 'APIC').raw).toEqual(untouchedFrame);
            await expect(replaceMp3Tags(file, { title: 'Stale' }, pre.fingerprint, true)).rejects.toThrow('changed');
            await expect(restoreMp3Tags(file, { ...receipt, originalSha256: '0'.repeat(64) }, true)).rejects.toThrow('checksum');
            await restoreMp3Tags(file, receipt, true);
            expect(await readFile(file)).toEqual(original);
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
    it('recovers a verified backup after restarting, rejecting mismatches without modifying either selection', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'folia-id3-restart-'));
        const file = join(dir, 'session.mp3');
        const owner = Object.assign(new EventEmitter(), { id: 10, isDestroyed: () => false });
        const nextOwner = Object.assign(new EventEmitter(), { id: 11, isDestroyed: () => false });
        const { original } = fixture(4);
        try {
            await writeFile(file, original);
            const writeSession = createId3WritebackSession({ chooseFile: async () => file });
            const proposal = await writeSession.preview(owner, { title: 'Later edit' });
            const receipt = await writeSession.apply(owner, proposal.token);
            const backup = join(dir, receipt.backupName);
            const written = await readFile(file);
            owner.emit('destroyed');
            let choice: string | null = null;
            const next = createId3WritebackSession({ chooseFile: async () => file, chooseBackup: async () => choice });
            expect(await next.previewRecovery(nextOwner)).toBeNull();
            choice = file;
            await expect(next.previewRecovery(nextOwner)).rejects.toThrow('beside this MP3');
            choice = backup;
            const recovery = await next.previewRecovery(nextOwner);
            expect(recovery).toMatchObject({ displayName: 'session.mp3', backupName: receipt.backupName });
            expect(await readFile(file)).toEqual(written);
            await expect(next.restore(owner, recovery.restoreToken)).rejects.toThrow('expired');
            await writeFile(backup, Buffer.from('changed backup'));
            await expect(next.previewRecovery(nextOwner)).rejects.toThrow('no longer matches');
            await expect(next.restore(nextOwner, recovery.restoreToken)).rejects.toThrow('checksum');
            expect(await readFile(file)).toEqual(written);
            await writeFile(backup, original);
            await next.restore(nextOwner, recovery.restoreToken);
            expect(await readFile(file)).toEqual(original);
            await expect(next.previewRecovery(nextOwner)).rejects.toThrow('no longer matches');
        } finally { await rm(dir, { recursive: true, force: true }); }
    });

    it('previews embedded tags rather than a library override, and limits write/restore to the chooser window', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'folia-id3-session-'));
        const file = join(dir, 'native-choice.mp3');
        const owner = Object.assign(new EventEmitter(), { id: 1, isDestroyed: () => false });
        const other = Object.assign(new EventEmitter(), { id: 2, isDestroyed: () => false });
        let clock = 0;
        const session = createId3WritebackSession({ chooseFile: async () => file, now: () => clock });
        const { original } = fixture(4);
        try {
            await writeFile(file, original);
            const expired = await session.preview(owner, { title: 'Draft C' });
            clock = 300_001;
            await expect(session.apply(owner, expired.token)).rejects.toThrow('expired');
            const current = await session.preview(owner, { title: 'Draft C', track: '5' });
            expect(current.changes).toEqual([
                { field: 'title', before: 'Disk title A', after: 'Draft C' },
                { field: 'track', before: '4/10', after: '5/10' },
            ]);
            expect(await readFile(file)).toEqual(original);
            await expect(session.apply(other, current.token)).rejects.toThrow('expired');
            const receipt = await session.apply(owner, current.token);
            await expect(session.apply(owner, current.token)).rejects.toThrow('expired');
            await expect(session.restore(other, receipt.restoreToken)).rejects.toThrow('expired');
            await session.restore(owner, receipt.restoreToken);
            expect(await readFile(file)).toEqual(original);
        } finally { await rm(dir, { recursive: true, force: true }); }
    });
});
