'use strict';
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { inspectMp3, planId3Changes } = require('./id3Mp3Preflight.cjs');
const { prepareMp3Recovery, replaceMp3Tags, restoreMp3Tags } = require('./id3Mp3WriteCandidate.cjs');

function createId3WritebackSession({ chooseFile, chooseBackup, now = Date.now }) {
    const live = new Map();
    const writing = new Set();
    const listening = new WeakSet();
    const keyOf = owner => owner.id;
    const ticket = (owner, token, kind) => {
        const found = live.get(keyOf(owner));
        if (!found || found.token !== token || found.kind !== kind || found.expires <= now()) {
            throw new Error('The file authorization expired; open the preview again');
        }
        return found;
    };
    const exclusive = async (name, operation) => {
        if (writing.has(name)) throw new Error('This file already has a write in progress');
        writing.add(name);
        try { return await operation(); } finally { writing.delete(name); }
    };
    const set = (owner, record) => {
        const token = randomUUID();
        const id = keyOf(owner);
        live.set(id, { ...record, token, expires: now() + (record.kind === 'restore' ? 30 : 5) * 60_000 });
        if (!listening.has(owner)) {
            listening.add(owner);
            owner.once('destroyed', () => live.delete(id));
        }
        return token;
    };
    return {
        async preview(owner, patch) {
            const name = await chooseFile(owner);
            if (!name) return null;
            if (owner.isDestroyed()) throw new Error('Editor closed');
            const descriptor = await inspectMp3(name);
            const changes = planId3Changes(descriptor, patch);
            if (owner.isDestroyed()) throw new Error('Editor closed');
            const token = set(owner, { kind: 'preview', name, patch, fingerprint: descriptor.fingerprint });
            return { token, displayName: path.basename(name), displayFolder: path.dirname(name), changes };
        },
        async apply(owner, token) {
            const p = ticket(owner, token, 'preview');
            live.delete(keyOf(owner));
            const receipt = await exclusive(p.name, () => replaceMp3Tags(p.name, p.patch, p.fingerprint, true));
            if (owner.isDestroyed()) return { backupName: path.basename(receipt.backup) };
            const restoreToken = set(owner, { kind: 'restore', name: p.name, receipt });
            return { backupName: path.basename(receipt.backup), restoreToken };
        },
        async previewRecovery(owner) {
            if (!chooseBackup) return null;
            const name = await chooseFile(owner);
            if (!name || owner.isDestroyed()) return null;
            const backup = await chooseBackup(owner, name);
            if (!backup || owner.isDestroyed()) return null;
            const receipt = await prepareMp3Recovery(name, backup);
            if (owner.isDestroyed()) return null;
            const restoreToken = set(owner, { kind: 'restore', name, receipt });
            return { restoreToken, displayName: path.basename(name), displayFolder: path.dirname(name), backupName: path.basename(backup) };
        },
        async restore(owner, token) {
            const p = ticket(owner, token, 'restore');
            await exclusive(p.name, () => restoreMp3Tags(p.name, p.receipt, true));
            live.delete(keyOf(owner));
        },
        discard(owner, token) {
            const p = live.get(keyOf(owner));
            if (p?.token === token && (p.kind === 'preview' || p.kind === 'restore')) live.delete(keyOf(owner));
        },
    };
}
module.exports = { createId3WritebackSession };
