// Linux graphical runner only. Use local generated MP3s, a private temporary profile,
// and real native file selection; never pass a renderer-supplied path to production IPC.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { _electron } from 'playwright';

if (process.platform !== 'linux' || !process.env.DISPLAY || process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Run only in the dedicated Linux graphical CI job');
}

const dir = await mkdtemp(join(tmpdir(), 'folia-id3-native-'));
const fixtureHome = join(dir, 'fixtures');
const file = join(fixtureHome, 'chosen.mp3');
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
        env: { ...process.env, HOME: fixtureHome, XDG_CONFIG_HOME: join(dir, 'config'), XDG_CACHE_HOME: join(dir, 'cache'),
            ELECTRON_DEV: 'false', GTK_USE_PORTAL: '0', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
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
            const expected = fileName.endsWith('.bak') ? '.bak' : '.mp3';
            const visibleFixture = (await readdir(fixtureHome)).filter(name => name.endsWith(expected));
            assert.deepEqual(visibleFixture, [fileName.split('/').at(-1)], 'The selected dialog has exactly one permitted fixture');
            try {
                // The previous isolated runner screenshot showed that GTK had already selected
                // the sole file in Home. Activate the chooser's real default Open control;
                // returned filename, folder, disk fields and bytes remain asserted below.
                native('windowactivate', '--sync', focus);
                assert.equal(native('getwindowfocus').trim(), focus, 'The native dialog must be focused');
                // GTK can leave keyboard focus on another child even with the
                // correct row highlighted. The failed-run screenshot showed the
                // native Open button at the bottom right of this fixed Xvfb layout.
                const geometry = Object.fromEntries(native('getwindowgeometry', '--shell', focus)
                    .trim().split('\n').map(line => line.split('=')));
                const width = Number(geometry.WIDTH);
                const height = Number(geometry.HEIGHT);
                assert(width >= 1000 && width <= 1280 && height >= 650 && height <= 800,
                    'Unexpected isolated chooser geometry; refuse to guess the native button position');
                console.log('[desktop-id3] click native Open for the sole fixture');
                native('mousemove', '--window', focus, String(width - 48), String(height - 27), 'click', '1');
                for (let sample = 0; sample < 30; sample += 1) {
                    await sleep(150);
                    try {
                        if (native('getwindowfocus').trim() !== focus ||
                            !/^Open(?: File)?$/i.test(native('getwindowname', focus).trim())) return focus;
                    } catch { return focus; }
                }
                throw new Error('The actual native fixture row did not close the Open dialog');
            } catch (error) {
                try {
                    const image = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-video_size', '1280x800',
                        '-i', process.env.DISPLAY, '-frames:v', '1', '-vf', 'scale=640:-1', '-q:v', '8', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'],
                        { timeout: 8000, maxBuffer: 180_000 });
                    console.log('[desktop-id3] isolated fixture chooser image (jpeg/base64): ' + image.toString('base64'));
                } catch { console.log('[desktop-id3] isolated chooser screenshot unavailable'); }
                throw error;
            }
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
    await mkdir(fixtureHome);
    exec('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=523:sample_rate=44100', '-t', '3',
        '-c:a', 'libmp3lame', '-id3v2_version', '3', '-metadata', 'title=Disk A', '-metadata', 'track=3/12', file]);
    const original = await readFile(file);
    await start();
    const cancelled = await nativePreview('cancel MP3 chooser without file writes', () => window.electron.previewId3Writeback({ title: 'Never write' }), [{ cancel: true }]);
    assert.equal(cancelled, null);
    assert.deepEqual(await readFile(file), original);
    const preview = await nativePreview('choose fixture and read disk preview', () => window.electron.previewId3Writeback({ title: '曲名 B・제목' }), [{ name: file }]);
    assert.equal(preview.displayName, 'chosen.mp3');
    assert.equal(preview.displayFolder, fixtureHome);
    assert.deepEqual(preview.changes, [{ field: 'title', before: 'Disk A', after: '曲名 B・제목' }]);
    assert.deepEqual(await readFile(file), original);
    const applied = await phase('confirm the write and wait for the backup', 12_000, () => window.evaluate(token => window.electron.applyId3Writeback(token), preview.token));
    assert.equal(tags().title, '曲名 B・제목');
    assert.equal(tags().track, '3/12');
    const backup = join(fixtureHome, applied.backupName);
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
