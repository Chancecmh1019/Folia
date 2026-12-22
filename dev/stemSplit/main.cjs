const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mnn = require('../../electron/analysis/mnn.cjs');

// dev/stemSplit/main.cjs
// 全曲人聲/伴奏分離的獨立原型：用應用已有的 htdemucs（models/htdemucs-wgsl.bin）把一首歌整首分成
// 四個音源（另存人聲和伴奏 = drums + bass + other），兩種引擎都能跑——CPU 走主程序裡的 MNN（electron/analysis/mnn.cjs），
// GPU 走頁面裡的 WebGPU 執行時（src/services/analysis/htdemucsWgsl）——並給出解碼、載入、每段推理、
// 拼接、寫盤的耗時和即時倍率。不碰應用自己的配置目錄：userData 是臨時目錄。
//
//   node dev/stemSplit/run.mjs [音訊檔案]
//
// 無介面跑一遍再退出（列印結果）：
//
//   STEM_AUTO=cpu,gpu-f16 STEM_FILE=song.flac node dev/stemSplit/run.mjs
//
// 引擎名：cpu（STEM_THREADS 執行緒，預設 4，應用裡 automix 用的數）、gpu（f32）、gpu-f16。
// 結果寫到 系統臨時目錄/folia-stem-split/<歌名>-<引擎>/：drums / bass / other / vocals.wav、instrumental.wav、mix.wav（16 位）、timing.json。
// 介面裡的調音臺把四軌各接一個 0.0–2.0× 的強度滑塊即時試聽（dev/stemSplit/mixer.ts）。

const outDir = process.env.STEM_OUT_DIR;
if (!outDir) {
    console.error('用 node dev/stemSplit/run.mjs 啟動（它先打包頁面再設好 STEM_OUT_DIR）');
    process.exit(2);
}
const repoRoot = path.join(__dirname, '..', '..');
const weightsFile = path.join(repoRoot, 'models', 'htdemucs-wgsl.bin');
const ffmpegCandidates = [path.join(repoRoot, 'build', 'ffmpeg', `${process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux'}-${process.arch}`, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), 'ffmpeg'];

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'folia-stem-split-userdata-')));

/** CPU 上的 htdemucs：執行緒數變了就重建（MNN 建圖時定死執行緒數）。 */
let cpu = null;

ipcMain.handle('stem-config', () => ({
    weights: weightsFile,
    ffmpeg: ffmpegCandidates.find(file => file === 'ffmpeg' || fs.existsSync(file)),
    results: path.join(os.tmpdir(), 'folia-stem-split'),
    auto: (process.env.STEM_AUTO || '').split(',').filter(Boolean),
    file: process.env.STEM_FILE || process.argv.find(arg => /\.(mp3|flac|wav|m4a|ogg|opus|aac|ape|wma|dsf|dff)$/i.test(arg)) || '',
    threads: Number(process.env.STEM_THREADS || 4),
    cores: os.cpus().length,
    cpuModel: os.cpus()[0]?.model ?? '',
}));

ipcMain.handle('stem-pick', async () => {
    const picked = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: '音訊', extensions: ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'opus', 'aac', 'ape', 'wma', 'dsf', 'dff'] }] });
    return picked.canceled ? '' : picked.filePaths[0];
});

ipcMain.handle('stem-open', (_event, target) => shell.openPath(target));

ipcMain.handle('cpu-load', (_event, threads) => {
    if (cpu?.threads === threads) return { cached: true, ms: 0, threads, isa: mnn.isa(), fastCores: cpu.fastCores };
    cpu?.model.release();
    cpu = null;
    const fastCores = mnn.preferFastCores();
    const started = performance.now();
    const model = mnn.loadHtdemucs(weightsFile, { threads, scratchDir: app.getPath('temp') });
    const ms = performance.now() - started;
    cpu = { model, threads, fastCores };
    console.log(`[stemSplit] CPU htdemucs 載入 ${ms.toFixed(0)} ms，${threads} 執行緒，${mnn.isa()}，rss ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
    return { cached: false, ms, threads, isa: mnn.isa(), fastCores };
});

/** 一段 [2, 172032] 進，四個音源 [4, 2, 172032] 出，附上純推理時間。 */
ipcMain.handle('cpu-run', async (_event, input) => {
    if (!cpu) throw new Error('CPU 模型還沒載入');
    const segment = cpu.model.inputShape(0)[2];
    const started = performance.now();
    const [{ data }] = await cpu.model.run([{ data: input, dims: [1, 2, segment] }]);
    return { data, ms: performance.now() - started, rssMb: process.memoryUsage().rss / 1048576 };
});

ipcMain.handle('cpu-release', () => {
    cpu?.model.release();
    cpu = null;
});

ipcMain.on('stem-log', (_event, line) => console.log(line));
ipcMain.on('stem-done', (_event, code) => app.exit(code));

app.whenReady().then(() => {
    const auto = Boolean(process.env.STEM_AUTO);
    const win = new BrowserWindow({
        show: !auto,
        width: 1100,
        height: 860,
        title: 'htdemucs 全曲分離原型',
        webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false },
    });
    win.setMenuBarVisibility(false);
    win.webContents.on('console-message', (event) => {
        if (event.level === 'error' || event.level === 'warning') console.log(`[renderer] ${event.message}`);
    });
    win.webContents.on('render-process-gone', (_event, details) => {
        console.error('renderer gone', details);
        app.exit(3);
    });
    win.loadFile(path.join(outDir, 'index.html'));
});

app.on('window-all-closed', () => app.quit());
