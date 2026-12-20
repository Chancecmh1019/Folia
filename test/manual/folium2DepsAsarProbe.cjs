#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');

// test/manual/folium2DepsAsarProbe.cjs
// Folium 2.0 方案 §6.2 / §13 的前提驗證：模組目錄裡的 deps.asar 能不能在 Electron 主程序裡被
// createRequire 和 worker_threads 讀到。用法（儲存庫根目錄）：
//
//   node test/manual/folium2DepsAsarProbe.cjs
//
// 指令碼先用 @electron/asar 把一個小 CommonJS 包打成 deps.asar，再用儲存庫自己的 Electron 把本檔案當主程序
// 跑一遍（隔離的 --user-data-dir，不開視窗，關硬體加速）。兩個位置各驗一遍：
//   in-app   模組目錄在應用目錄裡面（test-results/ 下臨時搭的一個應用目錄，模擬隨包的內建模組）
//   outside  模組目錄在應用目錄外面（系統臨時目錄裡的 userData/mods/，模擬使用者模組目錄）
// 每個位置三項必驗：createRequire 載入、從 asar 裡的路徑起 Worker、清 require.cache 後重新載入；
// outside 那一遍通過就是「應用目錄之外同樣可以」那一項。另有四項不在方案前提裡的補充觀察：
// Worker 入口在磁碟上、依賴在 asar 裡；主程序的 fs 把 deps.asar 看成什麼；deps.asar 在原路徑被換成
// 新內容之後再載入；同樣的新內容換一個檔名再載入。
// 退出碼 0 表示必驗的各項都通過；補充項不影響退出碼。

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const IS_ELECTRON_MAIN = Boolean(process.versions.electron) && process.type === 'browser';
const PACKAGE_NAME = 'folium-probe-dep';

// ---- 樣例包：多個檔案、帶子目錄、用 require 讀自己目錄下的別的檔案 ----

const fixtureFiles = (version) => ({
    'node_modules/folium-probe-dep/package.json': JSON.stringify({ name: PACKAGE_NAME, version: `${version}.0.0`, main: 'index.js' }),
    // 入口：相對 require、按目錄掃 module/（有的上游庫就是這樣載入介面的）、讀資料檔案、再往裡一層的依賴。
    'node_modules/folium-probe-dep/index.js': [
        "'use strict';",
        "const fs = require('fs');",
        "const path = require('path');",
        "const { add } = require('./lib/math');",
        "const inner = require('folium-probe-inner');",
        "const moduleDir = path.join(__dirname, 'module');",
        'const modules = {};',
        "for (const file of fs.readdirSync(moduleDir).filter(name => name.endsWith('.js')).sort()) {",
        "    modules[path.basename(file, '.js')] = require(path.join(moduleDir, file));",
        '}',
        "const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'table.json'), 'utf8'));",
        'module.exports = {',
        `    version: ${version},`,
        '    // 每加载一次换一个值：用它分辨是缓存里的旧实例还是重新加载的。',
        '    instance: `${Date.now()}-${Math.random()}`,',
        '    sum: add(2, 3),',
        '    modules: Object.fromEntries(Object.entries(modules).map(([name, run]) => [name, run()])),',
        '    data,',
        '    inner: inner.name,',
        "    stat: fs.statSync(path.join(__dirname, 'lib', 'math.js')).isFile(),",
        "    exists: fs.existsSync(path.join(__dirname, 'data', 'table.json')),",
        '    filename: __filename,',
        '};',
        '',
    ].join('\n'),
    'node_modules/folium-probe-dep/lib/math.js': "'use strict';\nexports.add = (a, b) => a + b;\n",
    'node_modules/folium-probe-dep/module/alpha.js': "'use strict';\nmodule.exports = () => 'alpha';\n",
    'node_modules/folium-probe-dep/module/beta.js': "'use strict';\nconst { add } = require('../lib/math');\nmodule.exports = () => `beta:${add(20, 22)}`;\n",
    'node_modules/folium-probe-dep/data/table.json': JSON.stringify({ rows: [1, 2, 3], version }),
    // Worker 入口在 asar 裡：同樣 require 自己目錄下的檔案和裡一層的依賴。
    'node_modules/folium-probe-dep/worker.js': [
        "'use strict';",
        "const { parentPort, workerData } = require('worker_threads');",
        "const dep = require('./index.js');",
        'parentPort.postMessage({ sum: dep.sum, modules: dep.modules, inner: dep.inner, version: dep.version, echo: workerData, filename: __filename });',
        '',
    ].join('\n'),
    'node_modules/folium-probe-inner/package.json': JSON.stringify({ name: 'folium-probe-inner', version: '1.0.0', main: 'index.js' }),
    'node_modules/folium-probe-inner/index.js': "'use strict';\nexports.name = 'inner-dep';\n",
    // 第二版多一個檔案、一個檔案變長：歸檔裡各檔案的位置都變了，讀到舊的檔案表就會出錯或讀到舊內容。
    ...(version >= 2 ? {
        'node_modules/folium-probe-dep/module/gamma.js': `'use strict';\n// ${'padding '.repeat(200)}\nmodule.exports = () => 'gamma';\n`,
        'node_modules/folium-probe-dep/lib/math.js': `'use strict';\n// ${'longer '.repeat(300)}\nexports.add = (a, b) => a + b;\n`,
    } : {}),
});

const writeFixture = (directory, version) => {
    fs.rmSync(directory, { recursive: true, force: true });
    for (const [relative, content] of Object.entries(fixtureFiles(version))) {
        const file = path.join(directory, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
};

// 模組目錄的佈局：<modDir>/deps.asar（依賴閉包）、<modDir>/worker.cjs（磁碟上的 Worker 入口）。
const packMod = async (modDir, stagingDir, version) => {
    const asar = require('@electron/asar');
    writeFixture(stagingDir, version);
    fs.mkdirSync(modDir, { recursive: true });
    await asar.createPackage(stagingDir, path.join(modDir, 'deps.asar'));
    fs.writeFileSync(path.join(modDir, 'worker.cjs'), [
        "'use strict';",
        "const path = require('node:path');",
        "const { createRequire } = require('node:module');",
        "const { parentPort, workerData } = require('node:worker_threads');",
        "const requireDep = createRequire(path.join(__dirname, 'deps.asar', 'node_modules', '_'));",
        `const dep = requireDep('${PACKAGE_NAME}');`,
        'parentPort.postMessage({ sum: dep.sum, modules: dep.modules, inner: dep.inner, version: dep.version, echo: workerData });',
        '',
    ].join('\n'));
};

// ---- 外層：普通 Node 裡準備目錄、打包、拉起 Electron ----

const runOuter = async () => {
    const electronPath = require('electron');
    if (typeof electronPath !== 'string' || !fs.existsSync(electronPath)) {
        console.error('找不到 Electron 二进制；先跑 `node node_modules/electron/install.js`。');
        process.exit(2);
    }
    // 應用目錄：只有一個轉到本檔案的入口，內建模組放在它下面。
    const inAppRoot = path.join(REPO_ROOT, 'test-results', 'folium2-deps-asar');
    const appDir = path.join(inAppRoot, 'app');
    const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'folium2-deps-asar-'));
    const userData = path.join(outsideRoot, 'userData');
    const locations = {
        'in-app': path.join(appDir, 'builtin-mods', 'probe'),
        outside: path.join(userData, 'mods', 'probe'),
    };
    try {
        fs.rmSync(inAppRoot, { recursive: true, force: true });
        fs.mkdirSync(appDir, { recursive: true });
        fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ name: 'folium2-deps-asar-probe', main: 'main.cjs' }));
        fs.writeFileSync(path.join(appDir, 'main.cjs'), `require(${JSON.stringify(__filename)});
`);
        for (const [name, modDir] of Object.entries(locations)) {
            await packMod(modDir, path.join(outsideRoot, `staging-${name}`), 1);
        }
        // 「換成新內容」那一項用的第二版，先打好放在旁邊，Electron 裡只做替換。
        const nextAsar = path.join(outsideRoot, 'next', 'deps.asar');
        await packMod(path.dirname(nextAsar), path.join(outsideRoot, 'staging-next'), 2);

        const env = { ...process.env, FOLIUM2_PROBE_LOCATIONS: JSON.stringify(locations), FOLIUM2_PROBE_NEXT_ASAR: nextAsar };
        delete env.ELECTRON_RUN_AS_NODE;
        const child = spawnSync(electronPath, [`--user-data-dir=${userData}`, appDir], {
            cwd: REPO_ROOT, env, encoding: 'utf8', timeout: 120000,
        });
        process.stdout.write(child.stdout || '');
        if (child.stderr) process.stderr.write(child.stderr);
        if (child.error) console.error('Electron 没有跑起来：', child.error);
        process.exitCode = child.status === null ? 2 : child.status;
    } finally {
        fs.rmSync(inAppRoot, { recursive: true, force: true });
        try {
            fs.rmSync(outsideRoot, { recursive: true, force: true });
        } catch (error) {
            console.warn(`临时目录没有删干净：${outsideRoot}`, error.message);
        }
    }
};

// ---- 裡層：Electron 主程序裡的檢查 ----

const runWorker = (file, workerData) => new Promise((resolve, reject) => {
    const { Worker } = require('node:worker_threads');
    const worker = new Worker(file, { workerData });
    const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error('worker 10 秒没有回答'));
    }, 10000);
    worker.once('message', (message) => {
        clearTimeout(timer);
        void worker.terminate();
        resolve(message);
    });
    worker.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
    });
});

// 和 modSystem 的 purgeModuleCache 同一個做法：按目錄字首刪 require.cache。
const purgeModuleCache = (directory) => {
    const prefix = directory.endsWith(path.sep) ? directory : directory + path.sep;
    let removed = 0;
    for (const key of Object.keys(require.cache)) {
        if (key.startsWith(prefix)) {
            delete require.cache[key];
            removed += 1;
        }
    }
    return removed;
};

const expectDep = (dep, version) => {
    const problems = [];
    if (dep.sum !== 5) problems.push(`sum=${dep.sum}`);
    if (dep.modules?.alpha !== 'alpha' || dep.modules?.beta !== 'beta:42') problems.push(`modules=${JSON.stringify(dep.modules)}`);
    if ((dep.modules?.gamma === 'gamma') !== (version >= 2)) problems.push(`gamma=${dep.modules?.gamma}`);
    if (dep.inner !== 'inner-dep') problems.push(`inner=${dep.inner}`);
    if (dep.version !== version) problems.push(`version=${dep.version}, 应为 ${version}`);
    if (dep.data && (dep.data.rows?.length !== 3 || dep.data.version !== version)) problems.push(`data=${JSON.stringify(dep.data)}`);
    if (dep.stat === false || dep.exists === false) problems.push(`stat=${dep.stat} exists=${dep.exists}`);
    if (problems.length) throw new Error(`加载到的内容不对：${problems.join('; ')}`);
};

const probeLocation = async (name, modDir, nextAsar) => {
    const results = [];
    const step = async (id, required, run) => {
        try {
            results.push({ location: name, id, required, ok: true, detail: await run() });
        } catch (error) {
            results.push({ location: name, id, required, ok: false, detail: `${error?.code ? `${error.code}: ` : ''}${error?.message ?? error}` });
        }
    };
    const depsRoot = path.join(modDir, 'deps.asar', 'node_modules');
    const requireDep = () => createRequire(path.join(depsRoot, '_'))(PACKAGE_NAME);
    let first = null;

    await step('createRequire', true, () => {
        first = requireDep();
        expectDep(first, 1);
        const cached = Object.keys(require.cache).filter(key => key.startsWith(modDir + path.sep)).length;
        return `加载自 ${path.relative(modDir, first.filename)}；require.cache 里这个目录下 ${cached} 条`;
    });
    await step('worker-in-asar', true, async () => {
        const message = await runWorker(path.join(depsRoot, PACKAGE_NAME, 'worker.js'), { ping: name });
        expectDep(message, 1);
        if (message.echo?.ping !== name) throw new Error(`workerData 没有传到：${JSON.stringify(message.echo)}`);
        return `Worker 入口 ${path.relative(modDir, message.filename)}，回答 sum=${message.sum} modules=${JSON.stringify(message.modules)}`;
    });
    await step('worker-on-disk', false, async () => {
        const message = await runWorker(path.join(modDir, 'worker.cjs'), { ping: name });
        expectDep(message, 1);
        return `磁盘上的 worker.cjs 经 createRequire 读到 asar 里的依赖，sum=${message.sum}`;
    });
    await step('purge-reload', true, () => {
        if (!first) throw new Error('第一次加载没有成功，无从比较');
        const again = requireDep();
        if (again.instance !== first.instance) throw new Error('没清缓存就拿到了新实例');
        const removed = purgeModuleCache(modDir);
        const fresh = requireDep();
        expectDep(fresh, 1);
        if (fresh.instance === first.instance) throw new Error('清了缓存，拿到的还是旧实例');
        return `清掉 ${removed} 条后重新加载，得到新实例`;
    });
    await step('asar-seen-by-fs', false, () => {
        // 主程序裡打過補丁的 fs 把 .asar 當目錄：掃模組目錄的程式碼（摘要、佔用、安裝）會走進去。
        const patched = fs.statSync(path.join(modDir, 'deps.asar'));
        const original = require('original-fs').statSync(path.join(modDir, 'deps.asar'));
        const inside = fs.readdirSync(path.join(modDir, 'deps.asar', 'node_modules')).sort().join(',');
        // 模組系統算摘要、裝 zip 時的兩步：列模組目錄，再把每個檔案整個讀進來。
        const listed = fs.readdirSync(modDir, { withFileTypes: true }).find(entry => entry.name === 'deps.asar');
        let whole;
        try {
            whole = `读到 ${fs.readFileSync(path.join(modDir, 'deps.asar')).length} 字节`;
        } catch (error) {
            whole = `抛错 ${error.code ?? ''} ${String(error.message).split(' in ')[0].trim()}`;
        }
        const wholeOriginal = require('original-fs').readFileSync(path.join(modDir, 'deps.asar')).length;
        return `fs.statSync: isDirectory=${patched.isDirectory()} isFile=${patched.isFile()}；original-fs.statSync: isFile=${original.isFile()} size=${original.size}；`
            + `fs.readdirSync(deps.asar/node_modules)=${inside}；fs.readdirSync(模组目录) 里它 isDirectory=${listed?.isDirectory()} isFile=${listed?.isFile()}；`
            + `fs.readFileSync(deps.asar) ${whole}；original-fs.readFileSync 读到 ${wholeOriginal} 字节`;
    });
    await step('replace-reload', false, () => {
        // 覆蓋副本、開發時重建都會把 deps.asar 換成新內容。這裡原地替換檔案，再清快取、重新載入。
        // 複製 .asar 檔案本身要用 original-fs：打過補丁的 fs 會把源路徑當成歸檔裡的路徑。
        require('original-fs').copyFileSync(nextAsar, path.join(modDir, 'deps.asar'));
        const removed = purgeModuleCache(modDir);
        const replaced = requireDep();
        expectDep(replaced, 2);
        return `替换文件、清掉 ${removed} 条后读到新内容（version ${replaced.version}，module/ 下 ${Object.keys(replaced.modules).join(',')}）`;
    });
    await step('new-name-reload', false, () => {
        // 同一份新內容換一個檔名：Electron 沒讀過這個路徑，不會用到舊歸檔的檔案表。
        require('original-fs').copyFileSync(nextAsar, path.join(modDir, 'deps.v2.asar'));
        const renamed = createRequire(path.join(modDir, 'deps.v2.asar', 'node_modules', '_'))(PACKAGE_NAME);
        expectDep(renamed, 2);
        return `新内容放在 deps.v2.asar 里能读到（version ${renamed.version}，module/ 下 ${Object.keys(renamed.modules).join(',')}）`;
    });
    return results;
};

const runInner = async () => {
    const { app } = require('electron');
    app.disableHardwareAcceleration();
    await app.whenReady();
    const locations = JSON.parse(process.env.FOLIUM2_PROBE_LOCATIONS || '{}');
    const nextAsar = process.env.FOLIUM2_PROBE_NEXT_ASAR;
    const appPath = app.getAppPath();
    console.log(`Electron ${process.versions.electron} / Node ${process.versions.node} / ${process.platform}-${process.arch}`);
    console.log(`应用目录 ${appPath}`);
    console.log(`userData ${app.getPath('userData')}`);
    const all = [];
    for (const [name, modDir] of Object.entries(locations)) {
        const insideApp = !path.relative(appPath, modDir).startsWith('..') && !path.isAbsolute(path.relative(appPath, modDir));
        console.log(`\n[${name}] 模组目录 ${modDir}（${insideApp ? '在应用目录里面' : '在应用目录外面'}）`);
        if ((name === 'outside') === insideApp) {
            all.push({ location: name, id: 'location', required: true, ok: false, detail: '目录位置和这一遍要验的不符' });
            console.log('  FAIL location: 目录位置和这一遍要验的不符');
        }
        for (const result of await probeLocation(name, modDir, nextAsar)) {
            all.push(result);
            console.log(`  ${result.ok ? 'PASS' : 'FAIL'} ${result.id}${result.required ? '' : '（补充）'}: ${result.detail}`);
        }
    }
    const failedRequired = all.filter(result => result.required && !result.ok);
    console.log(`\n必验项 ${all.filter(result => result.required).length} 条，未通过 ${failedRequired.length} 条；补充项未通过 ${all.filter(result => !result.required && !result.ok).length} 条`);
    console.log(`RESULT_JSON ${JSON.stringify(all)}`);
    app.exit(failedRequired.length ? 1 : 0);
};

(IS_ELECTRON_MAIN ? runInner() : runOuter()).catch((error) => {
    console.error(error);
    if (IS_ELECTRON_MAIN) require('electron').app.exit(2);
    else process.exitCode = 2;
});
