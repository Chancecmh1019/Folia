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

const shaHex = async file => (await hash(file, 0)).toString('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

const validBackupPath = (file, backup) =>
    typeof backup === 'string' && path.dirname(backup) === path.dirname(file)
    && path.basename(backup).startsWith(path.basename(file) + '.folia-')
    && /^[a-f0-9-]{36}\.bak$/.test(path.basename(backup).slice(path.basename(file).length + 7));

async function createRecoveryRecord(backup, originalSha256, appliedSha256) {
    const handle = await fs.open(backup + '.json', 'wx', 0o600);
    try {
        await handle.writeFile(JSON.stringify({ version: 1, originalSha256, appliedSha256 }));
        await handle.sync();
    } finally { await handle.close(); }
}

async function readRecoveryRecord(backup) {
    const name = backup + '.json';
    const stat = await fs.lstat(name);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 1 || stat.size > 1024) throw new Error('Invalid recovery record');
    const handle = await fs.open(name, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try {
        const current = await handle.stat();
        if (current.ino !== stat.ino || current.dev !== stat.dev || current.size !== stat.size) throw new Error('Recovery record changed');
        const bytes = Buffer.alloc(stat.size + 1);
        const read = await handle.read(bytes, 0, bytes.length, 0);
        if (read.bytesRead !== stat.size) throw new Error('Recovery record changed');
        const row = JSON.parse(bytes.subarray(0, read.bytesRead).toString('utf8'));
        if (row?.version !== 1 || !digest(row.originalSha256) || !digest(row.appliedSha256)) throw new Error('Invalid recovery record');
        return row;
    } finally { await handle.close(); }
}

/** Verify both selected files against the receipt before issuing a restart-safe restore authorization. */
async function prepareMp3Recovery(file, backup) {
    if (!validBackupPath(file, backup)) throw new Error('Select a Folia backup beside this MP3');
    const current = await inspectMp3(file);
    const saved = await fs.lstat(backup);
    if (!saved.isFile() || saved.nlink !== 1) throw new Error('Invalid backup');
    const record = await readRecoveryRecord(backup);
    if (await shaHex(file) !== record.appliedSha256 || await shaHex(backup) !== record.originalSha256) {
        throw new Error('The MP3 or backup no longer matches this recovery record');
    }
    await inspectMp3(file, current.fingerprint);
    return { backup, originalSha256: record.originalSha256, appliedSha256: record.appliedSha256, appliedFingerprint: current.fingerprint };
}

/** Transactional MP3 writeback using validated local file grants. */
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
        const appliedSha256 = await shaHex(temp);
        await createRecoveryRecord(backup, original.toString('hex'), appliedSha256);
        await inspectMp3(file, expectedFingerprint);
        // Same-directory rename. Never unlink the input to get around a sharing/locking error.
        await fs.rename(temp, file);
        return { backup, originalSha256: original.toString('hex'), appliedSha256, appliedFingerprint: (await inspectMp3(file)).fingerprint, unchangedAudioSha256: audio.toString('hex') };
    } catch (error) {
        if (tempMade) await fs.unlink(temp).catch(() => {});
        if (backupReady) error.backup = backup;
        throw error;
    }
}

async function restoreMp3Tags(file, receipt, confirmed) {
    if (confirmed !== true || !receipt || !/^[a-f0-9]{64}$/.test(receipt.originalSha256)
        || !/^[a-f0-9]{64}$/.test(receipt.appliedFingerprint)
        || !validBackupPath(file, receipt.backup)) throw new Error('Confirm the exact rollback');
    const current = await inspectMp3(file, receipt.appliedFingerprint);
    if (receipt.appliedSha256 !== undefined && (!digest(receipt.appliedSha256) || await shaHex(file) !== receipt.appliedSha256)) {
        throw new Error('The MP3 has changed since the verified write');
    }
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

module.exports = { prepareMp3Recovery, replaceMp3Tags, restoreMp3Tags };
