// Linux graphical runner only. Use local generated MP3s, a private temporary profile,
// and real native file selection; never pass a renderer-supplied path to production IPC.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { _electron } from 'playwright';

if (process.platform !== 'linux' || !process.env.DISPLAY || process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Run only in the dedicated Linux graphical CI job');
}

const dir = await mkdtemp(join(tmpdir(), 'folia-id3-native-'));
const file = join(dir, 'chosen.mp3');
const exec = (name, args) => execFileSync(name, args, { encoding: 'utf8', timeout: 15_000 });
const native = (...args) => exec('xdotool', args);
const tags = () => JSON.parse(exec('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', file])).format.tags;
let app;
let window;
async function start() {
    app = await _electron.launch({
        args: ['.', '--disable-gpu', `--user-data-dir=${join(dir, 'profile')}`],
        env: { ...process.env, HOME: dir, XDG_CONFIG_HOME: join(dir, 'config'), XDG_CACHE_HOME: join(dir, 'cache'),
            ELECTRON_DEV: 'false', GTK_USE_PORTAL: '0', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
        timeout: 45_000,
    });
    window = await app.firstWindow({ timeout: 45_000 });
    await window.waitForFunction(() => typeof window.electron?.previewId3Writeback === 'function', undefined, { timeout: 30_000 });
    await window.bringToFront();
}

async function completeChooser(fileName, { cancel = false, ignoreWindows } = {}) {
    for (let count = 0; count < 80; count += 1) {
        await sleep(125);
        let focus;
        let title;
        try {
            focus = native('getwindowfocus').trim();
            title = native('getwindowname', focus).trim();
        } catch { continue; }
        if (!ignoreWindows.has(focus) && /^Open(?: File)?$/i.test(title)) {
            if (cancel) { native('key', '--clearmodifiers', 'Escape'); return focus; }
            native('key', '--clearmodifiers', 'ctrl+l');
            await sleep(150);
            native('type', '--clearmodifiers', '--', fileName);
            native('key', '--clearmodifiers', 'Return');
            await sleep(300);
            return focus;
        }
    }
    throw new Error('The isolated GTK Open dialog did not become active');
}

async function nativePreview(operation, entries) {
    const appWindow = native('getwindowfocus').trim();
    const result = window.evaluate(operation);
    // Attach a rejection handler while driving the OS dialog.
    void result.catch(() => {});
    const ignoreWindows = new Set([appWindow]);
    for (const entry of entries) ignoreWindows.add(await completeChooser(entry.name, { ...entry, ignoreWindows }));
    return result;
}

try {
    exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=523:sample_rate=44100', '-t', '3',
        '-c:a', 'libmp3lame', '-id3v2_version', '3', '-metadata', 'title=Disk A', '-metadata', 'track=3/12', file]);
    const original = await readFile(file);
    await start();
    const cancelled = await nativePreview(() => window.electron.previewId3Writeback({ title: 'Never write' }), [{ cancel: true }]);
    assert.equal(cancelled, null);
    assert.deepEqual(await readFile(file), original);
    const preview = await nativePreview(() => window.electron.previewId3Writeback({ title: '曲名 B・제목' }), [{ name: file }]);
    assert.equal(preview.displayName, 'chosen.mp3');
    assert.equal(preview.displayFolder, dir);
    assert.deepEqual(preview.changes, [{ field: 'title', before: 'Disk A', after: '曲名 B・제목' }]);
    assert.deepEqual(await readFile(file), original);
    const applied = await window.evaluate(token => window.electron.applyId3Writeback(token), preview.token);
    assert.equal(tags().title, '曲名 B・제목');
    assert.equal(tags().track, '3/12');
    const backup = join(dir, applied.backupName);
    assert.deepEqual(await readFile(backup), original);
    await app.close();
    app = null;
    await start();
    const recovery = await nativePreview(() => window.electron.previewId3Recovery(), [{ name: file }, { name: backup }]);
    assert.equal(recovery.backupName, applied.backupName);
    assert.equal(tags().title, '曲名 B・제목');
    await window.evaluate(token => window.electron.restoreId3Writeback(token), recovery.restoreToken);
    assert.deepEqual(await readFile(file), original);
    console.log('Linux native chooser: cancel, verified preview, explicit write, restart, exact restore');
} finally {
    if (app) await app.close().catch(() => {});
    await rm(dir, { recursive: true, force: true });
}
