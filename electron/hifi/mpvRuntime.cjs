'use strict';

const os = require('os');
const path = require('path');

// 找 mpv 並探測版本：手動路徑、應用下載的執行時、FOLIA_MPV_PATH、PATH、常見安裝位置，結果是 HifiRuntimeStatus。

const PROBE_TIMEOUT_MS = 8000;
/** 一個候選路徑的 stat / access 最多等這麼久；斷開的網路盤、卡住的 NFS 掛載點不能拖住檢測。 */
const CHECK_TIMEOUT_MS = 2000;
const ENV_OVERRIDE_KEY = 'FOLIA_MPV_PATH';
/** 下載的執行時放在 <userData>/hifi-runtime/mpv/<version>/，安裝器和檢測共用這個佈局。 */
const RUNTIME_DIR_SEGMENTS = Object.freeze(['hifi-runtime', 'mpv']);
/** WASAPI 上的 DoP（--audio-spdif=dsd）是 0.41.0 之后才有的。 */
const DOP_AFTER_VERSION = '0.41.0';
/** 啟動引數裡的 --media-controls 是 0.39.0 才有的（帶位置的五元素 loadfile 要 0.38.0），更舊的 mpv 起不來。 */
const MIN_MPV_VERSION = '0.39.0';

// `mpv v0.41.0 Copyright …`、`mpv 0.41.0-123-gabcdef0 Copyright …`、`mpv v0.40.0-dirty`、官方 CI 的 `mpv v0.41.0-dev-g41f6a6450`。
const VERSION_LINE_PATTERN = /^mpv\s+v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+~-]+)?)(?:\s|$)/;
const VERSION_KEY_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+](.*))?$/;
const GIT_DESCRIBE_SUFFIX_PATTERN = /^(\d+)-g[0-9a-f]+/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

const pathFor = platform => (platform === 'win32' ? path.win32 : path.posix);

const buildKeyOf = (platform, arch) => `${platform}-${arch}`;

/** `mpv --version` 輸出的第一行裡的版本號；認不出時為 null。 */
const parseMpvVersion = stdout => {
    if (stdout === null || stdout === undefined) return null;
    const raw = String(stdout).replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).find(Boolean);
    if (!raw) return null;
    const match = VERSION_LINE_PATTERN.exec(raw);
    return match ? { version: match[1], raw } : null;
};

// 比較用的鍵：x.y.z 加 git describe 的提交數（`-N-g<hash>` 排在 x.y.z 之後）。`-dev-g<hash>` 是 mpv 建置在
// git describe 找不到標籤時的寫法，0.41.0 正式版和其後的 master CI 建置都印 0.41.0-dev-g…，只能當 x.y.z 本身；
// `-dirty` 不影響順序。
const versionKey = version => {
    if (typeof version !== 'string') return null;
    const match = VERSION_KEY_PATTERN.exec(version.trim());
    if (!match) return null;
    const commits = GIT_DESCRIBE_SUFFIX_PATTERN.exec(match[4] ?? '');
    return [Number(match[1]), Number(match[2]), Number(match[3]), commits ? Number(commits[1]) : 0];
};

/** 升序比較兩個 mpv 版本號，返回 -1 / 0 / 1；認不出的版本排在最前。 */
const compareMpvVersions = (a, b) => {
    const left = versionKey(a);
    const right = versionKey(b);
    if (!left || !right) return left ? 1 : right ? -1 : 0;
    for (let index = 0; index < left.length; index += 1) {
        if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
    }
    return 0;
};

/** 這個版本的 mpv 認得我們的啟動引數：不低於 0.39.0（`-dev-g<hash>` 按 x.y.z 本身算）。 */
const isSupportedMpvVersion = version => versionKey(version) !== null
    && compareMpvVersions(version, MIN_MPV_VERSION) >= 0;

/** 這個 mpv 預計能做 DoP：Windows，且版本比 0.41.0 新。 */
const isDopCapable = (platform, version) => platform === 'win32'
    && versionKey(version) !== null
    && compareMpvVersions(version, DOP_AFTER_VERSION) > 0;

/** 點分數字版本（系統版本 '14.5.0' 對清單的 '14.0'）是否不低於 minimum；缺一方時不攔。 */
const meetsMinimumVersion = (actual, minimum) => {
    if (typeof minimum !== 'string' || !minimum) return true;
    if (typeof actual !== 'string' || !/^\d+(\.\d+)*$/.test(actual.trim())) return true;
    const have = actual.trim().split('.').map(Number);
    const want = minimum.split('.').map(Number);
    for (let index = 0; index < Math.max(have.length, want.length); index += 1) {
        const left = have[index] ?? 0;
        const right = want[index] ?? 0;
        if (left !== right) return left > right;
    }
    return true;
};

/** promise 在 timeoutMs 內沒有結果時改給 fallback；底下的操作照舊跑完，只是不再等它。 */
const withTimeout = (promise, timeoutMs, fallback, { setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout } = {}) => {
    let timer = null;
    const timeout = new Promise((resolve) => {
        timer = setTimeoutFn(() => resolve(fallback), timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeoutFn(timer));
};

/** 存在、是檔案；POSIX 上還要有執行位（Windows 只看存在，ACL 探測不可靠）。走執行緒池，不卡主執行緒。 */
const statExecutable = async (fsp, platform, candidate) => {
    try {
        if (!(await fsp.stat(candidate)).isFile()) return false;
        if (platform === 'win32') return true;
        await fsp.access(candidate, fsp.constants?.X_OK ?? 1);
        return true;
    } catch {
        return false;
    }
};

/** statExecutable 加上超時：CHECK_TIMEOUT_MS 內答不上來的路徑當作不可用。 */
const isExecutableFile = (fsp, platform, candidate, { timeoutMs = CHECK_TIMEOUT_MS, ...timers } = {}) => withTimeout(
    statExecutable(fsp, platform, candidate),
    timeoutMs,
    false,
    timers,
);

const execVersion = (execFileFn, candidate) => new Promise((resolve) => {
    try {
        execFileFn(candidate, ['--version'], { timeout: PROBE_TIMEOUT_MS, windowsHide: true }, (error, stdout) => {
            resolve(error ? null : parseMpvVersion(stdout));
        });
    } catch {
        resolve(null);
    }
});

/**
 * 跑 `<candidate> --version` 讀版本。Windows 的 mpv.exe 是 GUI 子系統程式，管道里可能讀不到輸出；這時旁邊有
 * mpv.com（官方建置帶的控制台包裝）就改問它，播放照舊起 mpv.exe。isExecutable 是 (path) => Promise<boolean>。
 */
const probeMpvVersion = async ({ execFileFn, platform, candidate, isExecutable }) => {
    const probed = await execVersion(execFileFn, candidate);
    if (probed || platform !== 'win32' || path.win32.basename(candidate).toLowerCase() !== 'mpv.exe') return probed;
    // 只換掉檔名，目錄部分原樣保留（分隔符也不動）。
    const consoleWrapper = `${candidate.slice(0, -'mpv.exe'.length)}mpv.com`;
    if (!(await isExecutable(consoleWrapper))) return null;
    return execVersion(execFileFn, consoleWrapper);
};

const runtimeRootFor = (userDataPath, pathModule = path) => pathModule.join(userDataPath, ...RUNTIME_DIR_SEGMENTS);

const executablePathFor = (versionDir, build, pathModule = path) => pathModule.join(versionDir, ...build.executable.split('/'));

const isUsableBuild = build => Boolean(build)
    && typeof build.url === 'string' && /^https:\/\//.test(build.url)
    && Number.isSafeInteger(build.bytes) && build.bytes > 0
    && typeof build.sha256 === 'string' && SHA256_PATTERN.test(build.sha256)
    && typeof build.archive === 'string'
    && typeof build.executable === 'string' && build.executable.length > 0;

/**
 * 這臺機器能裝的那個建置：先看清單推薦版本里這個平臺和架構的建置；它缺席或系統版本不夠時，退到清單裡不比推薦版本新、
 * 裝得上的最新版本（0.42.0 的 Apple Silicon 建置要 macOS 15，macOS 14 的機器退回 0.41.0）。都不行時為 null。
 */
const resolveInstallTarget = ({ manifest, platform, arch, systemVersion = null }) => {
    const recommended = manifest?.recommended;
    if (typeof recommended !== 'string') return null;
    const key = buildKeyOf(platform, arch);
    const candidates = (manifest?.versions ?? [])
        .filter(entry => typeof entry?.version === 'string' && compareMpvVersions(entry.version, recommended) <= 0)
        .sort((a, b) => compareMpvVersions(b.version, a.version));
    for (const entry of candidates) {
        const build = entry.builds?.[key];
        if (isUsableBuild(build) && meetsMinimumVersion(systemVersion, build.minOsVersion)) {
            return { version: entry.version, build };
        }
    }
    return null;
};

/**
 * userData 裡執行檔還在的版本（只認清單列出的版本），新的在前。檔案在不等於能跑：算不算裝好由呼叫方再探測。
 * isExecutable 是 (path) => Promise<boolean>。
 */
const listInstalledVersions = async ({ manifest, platform, arch, root, pathModule = path, isExecutable }) => {
    const key = buildKeyOf(platform, arch);
    const entries = (manifest?.versions ?? [])
        .filter(entry => typeof entry?.version === 'string' && typeof entry.builds?.[key]?.executable === 'string')
        .map(entry => ({
            version: entry.version,
            executablePath: executablePathFor(pathModule.join(root, entry.version), entry.builds[key], pathModule),
        }));
    const present = [];
    for (const entry of entries) {
        if (await isExecutable(entry.executablePath)) present.push(entry);
    }
    return present.sort((a, b) => compareMpvVersions(b.version, a.version));
};

const createMpvRuntime = ({
    platform = process.platform,
    arch = process.arch,
    env = process.env,
    fsp = require('fs').promises,
    execFileFn = require('child_process').execFile,
    getUserDataPath,
    manifest = require('../../shared/mpvRuntimeManifest.json'),
    homedir = os.homedir,
    isInstalling = () => false,
    // macOS 上傳 process.getSystemVersion()，清單裡的 minOsVersion 才攔得住裝不上的建置；預設時不攔。
    systemVersion = null,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    logInfo = (...args) => console.info(...args),
    logWarn = (...args) => console.warn(...args),
} = {}) => {
    const pathModule = pathFor(platform);
    const binaryName = platform === 'win32' ? 'mpv.exe' : 'mpv';
    let cachedStatus = null;
    let detectSeq = 0;
    /** 還沒答上來的 stat：同一路徑只掛一個，卡住的掛載點不會隨著每次檢測越積越多。 */
    const pendingChecks = new Map();

    // Windows 的環境變數名不分大小寫，注入的 env 物件卻分。
    const envValue = name => {
        if (!env) return '';
        if (typeof env[name] === 'string') return env[name];
        if (platform !== 'win32') return '';
        const key = Object.keys(env).find(item => item.toUpperCase() === name.toUpperCase());
        return key && typeof env[key] === 'string' ? env[key] : '';
    };

    const resolveHome = () => {
        try {
            const home = typeof homedir === 'function' ? homedir() : homedir;
            return typeof home === 'string' && home ? home : null;
        } catch {
            return null;
        }
    };

    const downloadedRuntimeDir = () => runtimeRootFor(getUserDataPath(), pathModule);

    const comparablePath = candidate => {
        const normalized = pathModule.normalize(candidate);
        return platform === 'win32' ? normalized.toLowerCase() : normalized;
    };

    const checkCandidate = async (candidate) => {
        const key = comparablePath(candidate);
        let pending = pendingChecks.get(key);
        if (!pending) {
            pending = statExecutable(fsp, platform, candidate).finally(() => pendingChecks.delete(key));
            pendingChecks.set(key, pending);
        }
        const result = await withTimeout(pending, CHECK_TIMEOUT_MS, null, { setTimeoutFn, clearTimeoutFn });
        if (result === null) {
            logWarn(`[HiFi] runtime: gave up on ${candidate} after ${CHECK_TIMEOUT_MS} ms`);
            return false;
        }
        return result;
    };

    const listInstalled = async () => {
        try {
            return await listInstalledVersions({
                manifest,
                platform,
                arch,
                root: downloadedRuntimeDir(),
                pathModule,
                isExecutable: checkCandidate,
            });
        } catch (error) {
            logWarn('[HiFi] runtime: could not list downloaded mpv', error);
            return [];
        }
    };

    const pathCandidates = () => envValue('PATH')
        .split(platform === 'win32' ? ';' : ':')
        .map(entry => entry.trim().replace(/^"(.*)"$/, '$1'))
        .filter(entry => entry && pathModule.isAbsolute(entry))
        .map(entry => pathModule.join(entry, binaryName));

    const commonLocations = () => {
        const home = resolveHome();
        if (platform === 'darwin') {
            return [
                '/opt/homebrew/bin/mpv',
                '/usr/local/bin/mpv',
                '/Applications/mpv.app/Contents/MacOS/mpv',
                home && pathModule.join(home, 'Applications', 'mpv.app', 'Contents', 'MacOS', 'mpv'),
            ];
        }
        if (platform === 'win32') {
            const scoop = envValue('SCOOP') || (home && pathModule.join(home, 'scoop'));
            return [
                scoop && pathModule.join(scoop, 'shims', 'mpv.exe'),
                scoop && pathModule.join(scoop, 'apps', 'mpv', 'current', 'mpv.exe'),
                pathModule.join(envValue('ProgramData') || 'C:\\ProgramData', 'chocolatey', 'bin', 'mpv.exe'),
                pathModule.join(envValue('ProgramFiles') || 'C:\\Program Files', 'mpv', 'mpv.exe'),
            ];
        }
        return ['/usr/bin/mpv', '/usr/local/bin/mpv', '/snap/bin/mpv'];
    };

    // 手動路徑之後的順序：下載的執行時（新的在前）→ FOLIA_MPV_PATH → PATH → 常見安裝位置。
    const automaticCandidates = installed => {
        const fromEnv = envValue(ENV_OVERRIDE_KEY).trim();
        return [
            ...installed.map(entry => ({ path: entry.executablePath, source: 'downloaded' })),
            ...(fromEnv && pathModule.isAbsolute(fromEnv) ? [{ path: fromEnv, source: 'system' }] : []),
            ...pathCandidates().map(candidate => ({ path: candidate, source: 'system' })),
            ...commonLocations().filter(Boolean).map(candidate => ({ path: candidate, source: 'system' })),
        ];
    };

    const probe = candidate => probeMpvVersion({ execFileFn, platform, candidate, isExecutable: checkCandidate });

    const installingNow = () => {
        try {
            return Boolean(isInstalling());
        } catch {
            return false;
        }
    };

    /** installedVersion 只取探測過、真能跑的下載版本；檔案在但起不來的不算，介面才會提供重新下載。 */
    const downloadInfo = (installedVersion) => {
        const target = resolveInstallTarget({ manifest, platform, arch, systemVersion });
        const installing = installingNow();
        return {
            supported: target !== null,
            version: target?.version ?? null,
            installedVersion,
            updateAvailable: target !== null && installedVersion !== null
                && compareMpvVersions(target.version, installedVersion) > 0,
            installing,
        };
    };

    /**
     * 按順序找第一個能跑 `--version`、版本也夠新的 mpv；手動路徑不可用時標出來，再接著找別的。太舊的跳過，
     * 只找到太舊的時 available 為 false、errorCode 為 MPV_TOO_OLD，path / version 填那個太舊的，介面好指名道姓。
     */
    const detect = async ({ manualPath = null } = {}) => {
        const seq = ++detectSeq;
        const installed = await listInstalled();
        const manual = typeof manualPath === 'string' ? manualPath.trim() : '';
        const tried = new Set();
        // 一次檢測裡同一路徑只探一次：下載的執行時既是候選，又決定 installedVersion。
        const probes = new Map();
        const probeOnce = (candidate) => {
            const key = comparablePath(candidate);
            if (!probes.has(key)) probes.set(key, probe(candidate));
            return probes.get(key);
        };
        let manualPathRejected = false;
        let manualTooOld = false;
        let found = null;
        let tooOld = null;

        if (manual) {
            tried.add(comparablePath(manual));
            const probed = pathModule.isAbsolute(manual) && await checkCandidate(manual)
                ? await probeOnce(manual)
                : null;
            if (probed && isSupportedMpvVersion(probed.version)) {
                found = { path: manual, source: 'manual', version: probed.version };
            } else if (probed) {
                manualPathRejected = true;
                manualTooOld = true;
                tooOld = { path: manual, source: 'manual', version: probed.version };
                logWarn(`[HiFi] runtime: manual mpv ${probed.version} is older than ${MIN_MPV_VERSION}`, manual);
            } else {
                manualPathRejected = true;
                logWarn('[HiFi] runtime: manual mpv path rejected', manual);
            }
        }

        if (!found) {
            for (const candidate of automaticCandidates(installed)) {
                const key = comparablePath(candidate.path);
                if (tried.has(key)) continue;
                tried.add(key);
                if (!(await checkCandidate(candidate.path))) continue;
                const probed = await probeOnce(candidate.path);
                if (!probed) continue;
                if (isSupportedMpvVersion(probed.version)) {
                    found = { ...candidate, version: probed.version };
                    break;
                }
                tooOld ??= { ...candidate, version: probed.version };
                logWarn(`[HiFi] runtime: skipped mpv ${probed.version} at ${candidate.path}, older than ${MIN_MPV_VERSION}`);
            }
        }

        let installedVersion = null;
        for (const entry of installed) {
            if (await probeOnce(entry.executablePath)) {
                installedVersion = entry.version;
                break;
            }
        }

        const reported = found ?? tooOld;
        let errorCode = null;
        if (!found) errorCode = tooOld ? 'MPV_TOO_OLD' : 'MPV_NOT_FOUND';
        else if (manualPathRejected) errorCode = manualTooOld ? 'MPV_TOO_OLD' : 'MPV_NOT_FOUND';
        const status = {
            available: found !== null,
            path: reported?.path ?? null,
            version: reported?.version ?? null,
            source: reported?.source ?? null,
            errorCode,
            manualPathRejected,
            platform,
            arch,
            download: downloadInfo(installedVersion),
            dopCapable: found ? isDopCapable(platform, found.version) : false,
        };
        if (found) {
            logInfo(`[HiFi] runtime: mpv ${found.version} (${found.source}) at ${found.path}`);
        } else if (tooOld) {
            logWarn(`[HiFi] runtime: only mpv ${tooOld.version} found at ${tooOld.path}, needs ${MIN_MPV_VERSION} or newer`);
        } else {
            logWarn(`[HiFi] runtime: no mpv found on ${platform}-${arch}`);
        }
        // 兩次檢測交疊時，只讓後發起的那次寫快取。
        if (seq === detectSeq) cachedStatus = status;
        return status;
    };

    // 快取的是上次檢測的結果；“正在安裝”隨時會變，取的時候現讀（視窗重建後新頁面拿到的才對）。
    const getCachedStatus = () => cachedStatus && {
        ...cachedStatus,
        download: { ...cachedStatus.download, installing: installingNow() },
    };

    return { detect, getCachedStatus, downloadedRuntimeDir };
};

module.exports = {
    PROBE_TIMEOUT_MS,
    CHECK_TIMEOUT_MS,
    ENV_OVERRIDE_KEY,
    RUNTIME_DIR_SEGMENTS,
    MIN_MPV_VERSION,
    parseMpvVersion,
    compareMpvVersions,
    isSupportedMpvVersion,
    isDopCapable,
    meetsMinimumVersion,
    isExecutableFile,
    probeMpvVersion,
    runtimeRootFor,
    executablePathFor,
    resolveInstallTarget,
    listInstalledVersions,
    createMpvRuntime,
};
