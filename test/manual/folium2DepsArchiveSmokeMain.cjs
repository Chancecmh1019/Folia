const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app } = require('electron');

// test/manual/folium2DepsArchiveSmokeMain.cjs
// 依賴歸檔冒煙的 Electron 主程序（folium2DepsArchiveSmoke.mjs 把它打進 resources/app.asar，像安裝版的宿主程式碼一樣
// 在 asar 裡跑）。逐個載入 resources/builtin-mods/ 下的樣例模組的 index.cjs，用一個只有樣例用到的幾個成員的
// 替身 api 調 activate，再調它的 rpc `smoke`：樣例從自己目錄裡的 deps.<指紋>.asar 載入上游庫、起後端、發一個不需要
// 登入的請求。結果寫進 FOLIA_DEPS_SMOKE_REPORT 指的檔案。不開視窗；userData 放在系統臨時目錄裡一個新建的目錄，
// 跑完刪掉。

const SMOKE_TIMEOUT_MS = 150000;
const reportFile = process.env.FOLIA_DEPS_SMOKE_REPORT;
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-deps-smoke-'));
app.setPath('userData', userData);
app.disableHardwareAcceleration();

const withTimeout = (work, ms, label) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    Promise.resolve(work).then(
        (value) => { clearTimeout(timer); resolve(value); },
        (error) => { clearTimeout(timer); reject(error); },
    );
});

/** 樣例用到的 api 成員：log、onDispose、rpc.handle、cache.dir。其餘成員不在，樣例用到就會拋錯、在報告裡看得到。 */
const createApi = (modId) => {
    const handlers = new Map();
    const disposers = [];
    const cacheDir = path.join(userData, 'mods-cache', modId);
    const line = (level) => (...args) => console.log(`[${modId}] ${level}`, ...args);
    const api = {
        log: { info: line('info'), warn: line('warn'), error: line('error'), debug: line('debug') },
        onDispose: (disposer) => { disposers.push(disposer); },
        rpc: { handle: (name, handler) => { handlers.set(name, handler); } },
        cache: { dir: () => { fs.mkdirSync(cacheDir, { recursive: true }); return cacheDir; } },
    };
    const dispose = () => {
        for (const disposer of disposers.splice(0)) {
            try {
                disposer();
            } catch (error) {
                console.warn(`[${modId}] dispose failed`, error);
            }
        }
    };
    return { api, handlers, dispose };
};

const errorText = (error) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

const smokeOne = async (dir) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'mod.json'), 'utf8'));
    const archive = fs.readdirSync(dir).find((name) => /^deps\.[0-9a-f]+\.asar$/.test(name)) ?? null;
    const result = { dir: path.basename(dir), modId: manifest.id, archive, entryMs: null, totalMs: null, report: null, error: null };
    const startedAt = performance.now();
    const { api, handlers, dispose } = createApi(manifest.id);
    try {
        const entryStartedAt = performance.now();
        const loaded = require(path.join(dir, 'index.cjs'));
        const activate = loaded.default ?? loaded;
        activate(api);
        result.entryMs = Math.round(performance.now() - entryStartedAt);
        const smoke = handlers.get('smoke');
        if (!smoke) throw new Error('the sample did not register rpc "smoke"');
        result.report = await withTimeout(smoke(), SMOKE_TIMEOUT_MS, 'smoke');
    } catch (error) {
        result.error = errorText(error);
    } finally {
        result.totalMs = Math.round(performance.now() - startedAt);
        dispose();
    }
    return result;
};

const run = async () => {
    const modsDir = path.join(process.resourcesPath, 'builtin-mods');
    const dirs = fs.readdirSync(modsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(modsDir, entry.name, 'mod.json')))
        .map((entry) => path.join(modsDir, entry.name))
        .sort();
    const results = [];
    for (const dir of dirs) {
        console.log(`[smoke] ${path.basename(dir)}: start`);
        const result = await smokeOne(dir);
        console.log(`[smoke] ${path.basename(dir)}: ${JSON.stringify(result)}`);
        results.push(result);
    }
    return {
        platform: process.platform,
        arch: process.arch,
        electron: process.versions.electron,
        node: process.versions.node,
        isPackaged: app.isPackaged,
        appPath: app.getAppPath(),
        resourcesPath: process.resourcesPath,
        results,
    };
};

// 不管哪一步拋錯（包括寫報告本身），最後都要 app.exit：沒有視窗，程序不會自己退。
const finish = async () => {
    let code = 0;
    try {
        const report = await app.whenReady().then(run);
        if (reportFile) fs.writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);
    } catch (error) {
        console.error('[smoke] failed', error);
        code = 2;
        try {
            if (reportFile) fs.writeFileSync(reportFile, `${JSON.stringify({ error: errorText(error) }, null, 2)}\n`);
        } catch (writeError) {
            console.error('[smoke] could not write the report', writeError);
        }
    } finally {
        try {
            fs.rmSync(userData, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
        } catch {
            // 還有檔案開著（Windows）：留給系統清理臨時目錄。
        }
        app.exit(code);
    }
};
void finish();

// 沒有視窗：別讓「所有視窗都關了」之類的預設行為提前退出。
app.on('window-all-closed', () => {});
