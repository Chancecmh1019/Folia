import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// 釘住 main.cjs 裡 HiFi 跟著視窗走的幾處：主頁面一去不回（視窗關了、頁面程序沒了又不過載）時停下 mpv，
// 視窗重建時不停（新頁面接手）；啟動後清一次下載殘留，只在拿到單例項鎖的那個例項裡清；PipeWire 探測器拿到的
// 自家程序號是主程序加 app.getAppMetrics() 列出的全部，並交給 HiFi 的 IPC。
//
// main.cjs 不能 require（會把整個應用拉起來）。兩個視窗事件的處理函式從原始碼裡原樣取出來，把它用到的名字
// 當引數傳進去執行，測的是產品程式碼本身的分支；處理函式新用了一個名字時這裡會報 ReferenceError，照樣補上。

const rootDir = path.resolve(__dirname, '../../../');
const mainCjs = readFileSync(path.join(rootDir, 'electron/main.cjs'), 'utf8');

type Deps = Record<string, unknown>;

// 把一段處理函式的函式體按給定的名字包成可呼叫的函式。
const compileHandler = (body: string, names: string[], params: string) => (deps: Deps) => {
    for (const name of names) {
        if (!(name in deps)) throw new Error(`test is missing ${name}`);
    }
    const factory = new Function(...names, `return (${params}) => {\n${body}\n};`);
    return factory(...names.map(name => deps[name])) as (...args: unknown[]) => void;
};

const renderGoneBody = mainCjs.match(/win\.webContents\.on\('render-process-gone', \(_event, details\) => \{\n([\s\S]*?)\n {2}\}\);\n/)?.[1] ?? '';
const closedBody = mainCjs.match(/win\.on\('closed', \(\) => \{\n( {4}if \(mainWindow === win\) \{[\s\S]*?\n {4}\}\n) {2}\}\);/)?.[1] ?? '';

const RENDER_GONE_NAMES = [
    'win',
    'mainWindow',
    'noteWindowNotStuck',
    'modSystem',
    'wallpaperWatchdog',
    'shouldReloadMainRenderer',
    'useWindowsWallpaper',
    'process',
    'isMacWallpaperMode',
    'hifiSession',
];

const CLOSED_NAMES = [
    'win',
    'macDockMenu',
    'mainWindow',
    'process',
    'modSystem',
    'isMacWallpaperActive',
    'exitMacWallpaperMode',
    'displaySleepBlocker',
    'hifiSession',
    'mainWindowClickThroughUnlockHover',
    'stopMainWindowClickThroughUnlockHoverMonitor',
    'remoteControlWindow',
    'ytmSandbox',
    'perfCheckHost',
    'refreshTrayMenu',
    'nativeSmtc',
];

const createWin = () => ({
    __reopeningWithoutMods: false,
    __rendererCrashReloads: [] as number[],
    isDestroyed: () => false,
    webContents: { reload: vi.fn() },
});

describe('main.cjs: mpv stops when the page driving it is gone for good', () => {
    it('finds both handlers in main.cjs', () => {
        expect(renderGoneBody, 'render-process-gone handler').not.toBe('');
        expect(closedBody, 'closed handler of the main window').not.toBe('');
    });

    const renderGone = (overrides: Deps = {}) => {
        const win = createWin();
        const hifiSession = { stop: vi.fn(async () => {}) };
        const deps: Deps = {
            win,
            mainWindow: win,
            noteWindowNotStuck: () => {},
            modSystem: null,
            wallpaperWatchdog: { handleRendererGone: () => false },
            shouldReloadMainRenderer: () => false,
            useWindowsWallpaper: false,
            process: { platform: 'linux' },
            isMacWallpaperMode: () => false,
            hifiSession,
            ...overrides,
        };
        const handler = compileHandler(renderGoneBody, RENDER_GONE_NAMES, '_event, details');
        return { run: (details: Deps) => handler(deps)(null, details), win: deps.win as ReturnType<typeof createWin>, hifiSession };
    };

    it('render-process-gone: stops mpv when the main page is not loaded again (killed, oom, crashed past the reload limit)', () => {
        for (const reason of ['killed', 'oom', 'crashed', 'launch-failed']) {
            const { run, hifiSession, win } = renderGone();
            run({ reason });
            expect(hifiSession.stop, reason).toHaveBeenCalledTimes(1);
            expect(win.webContents.reload, reason).not.toHaveBeenCalled();
        }
    });

    it('render-process-gone: leaves mpv alone when the page is reloaded (the new page adopts it) or is not the main one', () => {
        const reloaded = renderGone({ shouldReloadMainRenderer: () => true });
        reloaded.run({ reason: 'crashed' });
        expect(reloaded.win.webContents.reload).toHaveBeenCalledTimes(1);
        expect(reloaded.hifiSession.stop).not.toHaveBeenCalled();

        const windowsWallpaper = renderGone({ useWindowsWallpaper: true });
        windowsWallpaper.run({ reason: 'crashed' });
        expect(windowsWallpaper.win.webContents.reload).toHaveBeenCalledTimes(1);
        expect(windowsWallpaper.hifiSession.stop).not.toHaveBeenCalled();

        const reopening = renderGone();
        reopening.win.__reopeningWithoutMods = true;
        reopening.run({ reason: 'killed' });
        expect(reopening.hifiSession.stop).not.toHaveBeenCalled();

        const otherWindow = renderGone({ mainWindow: createWin() });
        otherWindow.run({ reason: 'killed' });
        expect(otherWindow.hifiSession.stop).not.toHaveBeenCalled();
    });

    const closed = (overrides: Deps = {}) => {
        const win = createWin();
        const hifiSession = { stop: vi.fn(async () => {}) };
        const nativeSmtc = { suspend: vi.fn() };
        const deps: Deps = {
            win,
            mainWindow: win,
            nativeSmtc,
            process: { platform: 'darwin' },
            modSystem: null,
            isMacWallpaperActive: false,
            exitMacWallpaperMode: () => {},
            displaySleepBlocker: { stop: () => {} },
            hifiSession,
            mainWindowClickThroughUnlockHover: false,
            stopMainWindowClickThroughUnlockHoverMonitor: () => {},
            remoteControlWindow: null,
            ytmSandbox: { destroy: () => {} },
            perfCheckHost: { close: () => {} },
            refreshTrayMenu: () => {},
            macDockMenu: { reset: () => {} },
            ...overrides,
        };
        const handler = compileHandler(closedBody, CLOSED_NAMES, '');
        return { run: () => handler(deps)(), hifiSession, nativeSmtc };
    };

    it('closed: the main window closing for good stops mpv (macOS keeps the app running) and takes Folia\'s own SMTC session down', () => {
        const { run, hifiSession, nativeSmtc } = closed();
        run();
        expect(hifiSession.stop).toHaveBeenCalledTimes(1);
        expect(nativeSmtc.suspend).toHaveBeenCalledTimes(1);
    });

    it('closed: the old window of a rebuild does not stop mpv, since mainWindow already points at the new one', () => {
        const { run, hifiSession, nativeSmtc } = closed({ mainWindow: createWin() });
        run();
        expect(hifiSession.stop).not.toHaveBeenCalled();
        expect(nativeSmtc.suspend).not.toHaveBeenCalled();
    });
});

describe('main.cjs: the PipeWire output probe', () => {
    const require = createRequire(import.meta.url);
    const { collectOwnPids } = require(path.join(rootDir, 'electron/hifi/pipewireProbe.cjs')) as {
        collectOwnPids: (mainPid: unknown, appMetrics: unknown) => number[];
    };
    const site = mainCjs.match(/const hifiOutputProbe = (createPipewireProbe\(\{\n[\s\S]*?\n\}\));\n/)?.[1] ?? '';

    it('marks streams of main and every Electron child process as Folia\'s own', () => {
        expect(site, 'no createPipewireProbe call').not.toBe('');
        let options: { getOwnPids?: () => number[] } = {};
        const createPipewireProbe = (received: typeof options) => {
            options = received;
            return { probe: async () => null };
        };
        const appMetrics = [{ pid: 4000, type: 'Browser' }, { pid: 4001, type: 'GPU' }, { pid: 4002, type: 'Utility', serviceName: 'audio.mojom.AudioService' }];
        const app = { getAppMetrics: vi.fn(() => appMetrics) };
        new Function('createPipewireProbe', 'collectOwnPids', 'process', 'app', `return ${site};`)(
            createPipewireProbe,
            collectOwnPids,
            { pid: 4000 },
            app,
        );
        // 程序會來會走：每次探測時再列，不在啟動時拍一張。
        expect(app.getAppMetrics).not.toHaveBeenCalled();
        expect(options.getOwnPids?.()).toEqual([4000, 4001, 4002]);
        expect(app.getAppMetrics).toHaveBeenCalledTimes(1);
    });

    it('hands the probe it created to the HiFi IPC', () => {
        const registration = mainCjs.match(/\nhifiIpc = (registerHifiIpc\(\{\n[\s\S]*?\n\}\));\n/)?.[1] ?? '';
        expect(registration, 'no registerHifiIpc call').not.toBe('');
        const probe = { probe: async () => null };
        let received: { outputProbe?: unknown } = {};
        // 建立和登記兩句接著執行：登記拿到的就是剛建立的那一個。選項裡的箭頭函式不會被呼叫，它們用到的名字不用給。
        new Function(
            'createPipewireProbe', 'registerHifiIpc', 'ipcMain', 'hifiSession', 'hifiRuntime', 'hifiInstaller', 'dialog',
            `const hifiOutputProbe = ${site};\n${registration};`,
        )(() => probe, (options: typeof received) => { received = options; }, {}, {}, {}, {}, {});
        expect(received.outputProbe).toBe(probe);
    });
});

describe('main.cjs: leftover mpv downloads', () => {
    // 應用啟動的那個 ready 處理函式，從開頭取到清殘留的那一句為止：先等單例項鎖的結果，重複啟動的例項在這裡就走了。
    // 清殘留的那一句往後挪了，這一段裡會多出別的名字，執行時報 ReferenceError：把它挪回單例項判斷後面緊跟著，或者補名字。
    const readyHead = mainCjs.match(/\napp\.whenReady\(\)\.then\(async \(\) => \{\n([\s\S]*?hifiInstaller\.pruneLeftovers\(\)\n[^\n]*;\n)/)?.[1] ?? '';

    const start = async (startupResult: string, pruneLeftovers: () => Promise<void> = async () => {}) => {
        const app = { quit: vi.fn() };
        const hifiInstaller = { pruneLeftovers: vi.fn(pruneLeftovers) };
        const warn = vi.fn();
        const ready = new Function(
            'applyTileMemoryBudget', 'app', 'screen', 'mainProcessStartupPromise', 'hifiInstaller', 'console',
            `return async () => {\n${readyHead}\n};`,
        )(() => {}, app, {}, Promise.resolve(startupResult), hifiInstaller, { warn }) as () => Promise<void>;
        await ready();
        // 清殘留不等它完成，失敗在下一輪才記下來。
        await new Promise(resolve => setImmediate(resolve));
        return { app, hifiInstaller, warn };
    };

    it('finds the start of the ready handler in main.cjs', () => {
        expect(readyHead).not.toBe('');
    });

    it('sweeps them once in the instance that holds the single-instance lock', async () => {
        const { app, hifiInstaller, warn } = await start('ready');
        expect(hifiInstaller.pruneLeftovers).toHaveBeenCalledTimes(1);
        expect(app.quit).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
    });

    it('does not sweep in a second launch on its way out: it would delete the download the first one is writing', async () => {
        const duplicate = await start('duplicate');
        expect(duplicate.hifiInstaller.pruneLeftovers).not.toHaveBeenCalled();
        expect(duplicate.app.quit).toHaveBeenCalledTimes(1);

        const spawned = await start('spawned');
        expect(spawned.hifiInstaller.pruneLeftovers).not.toHaveBeenCalled();
    });

    it('logs a failed sweep instead of throwing', async () => {
        const { warn } = await start('ready', async () => { throw new Error('EPERM'); });
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
