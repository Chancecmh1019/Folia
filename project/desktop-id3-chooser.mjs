// Linux graphical runner only. Use local generated MP3s, a private temporary profile,
// and real native file selection; never pass a renderer-supplied path to production IPC.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { _electron } from 'playwright';

if (process.platform !== 'linux' || !process.env.DISPLAY || process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Run only in the dedicated Linux graphical CI job');
}

const dir = await mkdtemp(join(tmpdir(), 'folia-id3-native-'));
const file = join(dir, 'chosen.mp3');
const exec = (name, args) => execFileSync(name, args, { encoding: 'utf8', timeout: 15_000 });
const native = (...args) => execFileSync('xdotool', args, { encoding: 'utf8', timeout: 1500 });
async function phase(label, ms, operation) {
    console.log(`[desktop-id3] ${label}`);
    let timer;
    try {
        return await Promise.race([
            Promise.resolve().then(operation),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out: ${label}`)), ms); }),
        ]);
    } finally { clearTimeout(timer); }
}
const tags = () => JSON.parse(exec('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', file])).format.tags;
let app;
let window;
async function start() {
    app = await phase('launch real Electron', 50_000, () => _electron.launch({
        args: ['.', '--disable-gpu', `--user-data-dir=${join(dir, 'profile')}`],
        env: { ...process.env, HOME: dir, XDG_CONFIG_HOME: join(dir, 'config'), XDG_CACHE_HOME: join(dir, 'cache'),
            ELECTRON_DEV: 'false', GTK_USE_PORTAL: '0', NO_AT_BRIDGE: '0', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
        timeout: 35_000,
    }));
    window = await phase('open Folia application window', 35_000, () => app.firstWindow({ timeout: 30_000 }));
    await window.waitForFunction(() => typeof window.electron?.previewId3Writeback === 'function', undefined, { timeout: 30_000 });
    await phase('focus the isolated Folia window', 5000, () => window.bringToFront());
}

async function completeChooser(fileName, { cancel = false, ignoreWindows } = {}) {
    const deadline = Date.now() + 12_000;
    const observed = new Set();
    while (Date.now() < deadline) {
        await sleep(125);
        let focus;
        let title;
        try {
            focus = native('getwindowfocus').trim();
            title = native('getwindowname', focus).trim();
            if (title) observed.add(title);
        } catch { continue; }
        if (!ignoreWindows.has(focus) && /^Open(?: File)?$/i.test(title)) {
            console.log('[desktop-id3] focused the Open dialog');
            if (cancel) { native('key', '--clearmodifiers', 'Escape'); return focus; }
            native('windowactivate', '--sync', focus);
            try {
                const output = exec('/usr/bin/python3', ['project/desktop-id3-gtk-select.py', fileName]);
                console.log(output.trim());
            } catch (error) {
                if (error.stdout) console.log(error.stdout.trim());
                try {
                    // Only the isolated CI display, running with a throwaway profile and generated fixture.
                    const image = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-video_size', '1280x800',
                        '-i', process.env.DISPLAY, '-frames:v', '1', '-vf', 'scale=640:-1', '-q:v', '8', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'],
                        { timeout: 8000, maxBuffer: 180_000 });
                    console.log('[desktop-id3] isolated fixture chooser image (jpeg/base64): ' + image.toString('base64'));
                } catch { console.log('[desktop-id3] isolated chooser screenshot unavailable'); }
                throw error;
            }
            for (let sample = 0; sample < 30; sample += 1) {
                await sleep(150);
                try {
                    if (native('getwindowfocus').trim() !== focus ||
                        !/^Open(?: File)?$/i.test(native('getwindowname', focus).trim())) return focus;
                } catch { return focus; }
            }
            throw new Error('The GTK chooser stayed open after its accessibility Open action');
        }
    }
    throw new Error(`The isolated GTK Open dialog did not become active; focused titles: ${[...observed].join(', ').slice(0, 300) || '(none)'}`);
}

async function nativePreview(label, operation, entries) {
    return phase(label, 30_000, async () => {
    const appWindow = native('getwindowfocus').trim();
    const result = window.evaluate(operation);
    // Attach a rejection handler while driving the OS dialog.
    void result.catch(() => {});
    const ignoreWindows = new Set([appWindow]);
    for (const entry of entries) ignoreWindows.add(await completeChooser(entry.name, { ...entry, ignoreWindows }));
    return result;
    });
}

async function stop() {
    if (!app) return;
    const active = app;
    app = null;
    try { await phase('close the isolated Folia process', 8_000, () => active.close()); }
    catch (error) { active.process().kill(); throw error; }
}

try {
    for (const gtk of ['gtk-3.0', 'gtk-4.0']) {
        const config = join(dir, 'config', gtk);
        await mkdir(config, { recursive: true });
        await writeFile(join(config, 'bookmarks'), `${pathToFileURL(dir)} Folia ID3 fixture\n`);
    }
    exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=523:sample_rate=44100', '-t', '3',
        '-c:a', 'libmp3lame', '-id3v2_version', '3', '-metadata', 'title=Disk A', '-metadata', 'track=3/12', file]);
    const original = await readFile(file);
    await start();
    const cancelled = await nativePreview('cancel MP3 chooser without file writes', () => window.electron.previewId3Writeback({ title: 'Never write' }), [{ cancel: true }]);
    assert.equal(cancelled, null);
    assert.deepEqual(await readFile(file), original);
    const preview = await nativePreview('choose fixture and read disk preview', () => window.electron.previewId3Writeback({ title: '曲名 B・제목' }), [{ name: file }]);
    assert.equal(preview.displayName, 'chosen.mp3');
    assert.equal(preview.displayFolder, dir);
    assert.deepEqual(preview.changes, [{ field: 'title', before: 'Disk A', after: '曲名 B・제목' }]);
    assert.deepEqual(await readFile(file), original);
    const applied = await phase('confirm the write and wait for the backup', 12_000, () => window.evaluate(token => window.electron.applyId3Writeback(token), preview.token));
    assert.equal(tags().title, '曲名 B・제목');
    assert.equal(tags().track, '3/12');
    const backup = join(dir, applied.backupName);
    assert.deepEqual(await readFile(backup), original);
    await stop();
    await start();
    const recovery = await nativePreview('choose exact MP3 and backup after restart', () => window.electron.previewId3Recovery(), [{ name: file }, { name: backup }]);
    assert.equal(recovery.backupName, applied.backupName);
    assert.equal(tags().title, '曲名 B・제목');
    await phase('confirm exact restoration', 12_000, () => window.evaluate(token => window.electron.restoreId3Writeback(token), recovery.restoreToken));
    assert.deepEqual(await readFile(file), original);
    console.log('Linux native chooser: cancel, verified preview, explicit write, restart, exact restore');
} finally {
    await stop().catch(error => console.error(error.message));
    await rm(dir, { recursive: true, force: true });
}
