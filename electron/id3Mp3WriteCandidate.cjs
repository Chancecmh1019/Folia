'use strict';
const fs = require('node:fs/promises');
const { constants, createReadStream } = require('node:fs');
const { createHash, randomUUID, timingSafeEqual } = require('node:crypto');
const path = require('node:path');
const { inspectMp3, planId3Tag, planId3Changes } = require('./id3Mp3Preflight.cjs');

const hash = async (file, start) => {
    const h = createHash('sha256');
    for await (const part of createReadStream(file, { start })) h.update(part);
    return h.digest();
};

/** Transactional MP3 backend. Keep detached from IPC until native grants and platform qualification are in place. */
async function replaceMp3Tags(file, patch, expectedFingerprint, confirmed) {
    if (confirmed !== true || typeof expectedFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(expectedFingerprint)) {
        throw new Error('Confirm the exact preview before writing');
    }
    const before = await inspectMp3(file, expectedFingerprint);
    const changes = planId3Changes(before, patch);
    if (!changes.length) throw new Error('There are no ID3 changes');
    const tag = planId3Tag(before, Object.fromEntries(changes.map(({ field, after }) => [field, after])));
    const audio = await hash(file, before.offset);
    const original = await hash(file, 0);
    await inspectMp3(file, expectedFingerprint);
    const nonce = randomUUID();
    const dir = path.dirname(file);
    const temp = path.join(dir, `.folia-id3-${nonce}.mp3`);
    const backup = path.join(dir, `${path.basename(file)}.folia-${nonce}.bak`);
    let backupReady = false;
    let tempMade = false;
    try {
        await fs.copyFile(file, backup, constants.COPYFILE_EXCL);
        backupReady = true;
        if (!timingSafeEqual(original, await hash(backup, 0))) throw new Error('Backup does not match the original');
        const backupHandle = await fs.open(backup, 'r+');
        try { await backupHandle.sync(); } finally { await backupHandle.close(); }
        const stat = await fs.stat(file);
        const output = await fs.open(temp, 'wx', stat.mode & 0o777);
        tempMade = true;
        try {
            await output.writeFile(tag);
            for await (const chunk of createReadStream(backup, { start: before.offset })) await output.writeFile(chunk);
            await output.chmod(stat.mode & 0o777);
            await output.sync();
        } finally { await output.close(); }
        const candidate = await inspectMp3(temp);
        if (candidate.offset !== tag.length || !timingSafeEqual(audio, await hash(temp, candidate.offset))) {
            throw new Error('MP3 audio payload is not identical; source left untouched');
        }
        await inspectMp3(file, expectedFingerprint);
        // Same-directory rename. Never unlink the input to get around a sharing/locking error.
        await fs.rename(temp, file);
        return { backup, originalSha256: original.toString('hex'), appliedFingerprint: (await inspectMp3(file)).fingerprint, unchangedAudioSha256: audio.toString('hex') };
    } catch (error) {
        if (tempMade) await fs.unlink(temp).catch(() => {});
        if (backupReady) error.backup = backup;
        throw error;
    }
}

async function restoreMp3Tags(file, receipt, confirmed) {
    if (confirmed !== true || !receipt || !/^[a-f0-9]{64}$/.test(receipt.originalSha256)
        || !/^[a-f0-9]{64}$/.test(receipt.appliedFingerprint)
        || typeof receipt.backup !== 'string'
        || path.dirname(receipt.backup) !== path.dirname(file)
        || !path.basename(receipt.backup).startsWith(path.basename(file) + '.folia-')
        || !receipt.backup.endsWith('.bak')) throw new Error('Confirm the exact rollback');
    const current = await inspectMp3(file, receipt.appliedFingerprint);
    const tmp = path.join(path.dirname(file), `.folia-restore-${randomUUID()}.mp3`);
    let made = false;
    try {
        const backupState = await fs.lstat(receipt.backup);
        if (!backupState.isFile() || backupState.nlink !== 1) throw new Error('Invalid backup');
        await fs.copyFile(receipt.backup, tmp, constants.COPYFILE_EXCL);
        made = true;
        if ((await hash(tmp, 0)).toString('hex') !== receipt.originalSha256) throw new Error('Backup checksum mismatch');
        const candidate = await inspectMp3(tmp);
        if (!timingSafeEqual(await hash(file, current.offset), await hash(tmp, candidate.offset))) throw new Error('Rollback audio does not match');
        const handle = await fs.open(tmp, 'r+');
        try { await handle.sync(); } finally { await handle.close(); }
        await inspectMp3(file, receipt.appliedFingerprint);
        await fs.rename(tmp, file);
    } finally { if (made) await fs.unlink(tmp).catch(() => {}); }
}

module.exports = { replaceMp3Tags, restoreMp3Tags };
