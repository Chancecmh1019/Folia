'use strict';

const path = require('path');
const { randomUUID: cryptoRandomUUID } = require('crypto');
const { createSenderGuardedHandler } = require('../ipcAccessGuard.cjs');
const { createHifiError } = require('./hifiErrors.cjs');
const { sanitizeAudioDevice } = require('./mpvArgs.cjs');

// HiFi 的 IPC 層：只認主視窗的呼叫並校驗每個載荷，把狀態推回主視窗，替來源橋向持有 File 的渲染程序要位元組。

const MAX_TEXT_CHARS = 4096;
const MAX_KEY_CHARS = 256;
const DEFAULT_READ_TIMEOUT_MS = 10000;
const SOURCE_KEY_PATTERN = /^[A-Za-z0-9:_-]{1,256}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const INVOKE_CHANNELS = Object.freeze([
    'hifi:get-runtime-status',
    'hifi:detect-runtime',
    'hifi:pick-runtime-path',
    'hifi:install-runtime',
    'hifi:cancel-install',
    'hifi:configure',
    'hifi:list-devices',
    'hifi:load',
    'hifi:play',
    'hifi:pause',
    'hifi:seek',
    'hifi:stop',
    'hifi:set-loop-file',
    'hifi:preload-next',
    'hifi:clear-next',
    'hifi:get-snapshot',
    'hifi:probe-output',
]);
const READ_RESULT_CHANNEL = 'hifi:read-result';
const PUSH_CHANNELS = Object.freeze({
    state: 'hifi:state',
    clock: 'hifi:clock',
    error: 'hifi:error',
    installProgress: 'hifi:install-progress',
    read: 'hifi:read',
});

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.length <= MAX_TEXT_CHARS;
// trackKey 是 `${songKey}#${隨機}`，songKey 裡是任意的曲目 id：只限長度和控制字元。
const isKeyLabel = value => typeof value === 'string'
    && value.length > 0
    && value.length <= MAX_KEY_CHARS
    && !CONTROL_CHARS.test(value);
const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

const isHttpUrl = value => {
    if (!isText(value) || value === '') return false;
    try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
};

const validateSource = source => {
    if (!isPlainObject(source)) return null;
    if (source.kind === 'local') {
        const { sourceKey, size, mimeType, fileName } = source;
        if (typeof sourceKey !== 'string' || !SOURCE_KEY_PATTERN.test(sourceKey)) return null;
        if (!Number.isSafeInteger(size) || size < 0) return null;
        if (!isText(mimeType) || !isText(fileName)) return null;
        return { kind: 'local', sourceKey, size, mimeType, fileName };
    }
    if (source.kind === 'navidrome') {
        const { url, fileName } = source;
        if (!isHttpUrl(url) || !isText(fileName)) return null;
        return { kind: 'navidrome', url, fileName };
    }
    return null;
};

/** HifiLoadRequest 的校驗；不合格時為 null。返回的是隻含已知欄位的副本。 */
const validateLoadRequest = request => {
    if (!isPlainObject(request)) return null;
    const { trackKey, songKey, startSec, paused, loopFile } = request;
    if (!isKeyLabel(trackKey) || !isKeyLabel(songKey)) return null;
    if (!isFiniteNumber(startSec) || startSec < 0) return null;
    if (typeof paused !== 'boolean' || typeof loopFile !== 'boolean') return null;
    const source = validateSource(request.source);
    if (!source) return null;
    return { trackKey, songKey, source, startSec, paused, loopFile };
};

/**
 * HifiEngineConfig 的校驗；不合格時為 null。裝置名不像 mpv 列得出的（帶 |、引號、$ 這些，或會寫檔案、跑命令的 ALSA 外掛）
 * 換成 'auto'，其餘設定照用：存著的舊裝置名不該讓整條設定下發不了。會話還會再核對一次 mpv 的裝置表。
 */
const validateEngineConfig = config => {
    if (!isPlainObject(config)) return null;
    const { mpvPath, exclusive, dsdMode, softwareVolume, volume, muted } = config;
    if (mpvPath !== null && !(isText(mpvPath) && !CONTROL_CHARS.test(mpvPath))) return null;
    if (!isText(config.audioDevice)) return null;
    const audioDevice = sanitizeAudioDevice(config.audioDevice);
    if (typeof exclusive !== 'boolean' || typeof softwareVolume !== 'boolean' || typeof muted !== 'boolean') return null;
    if (dsdMode !== 'pcm' && dsdMode !== 'dop') return null;
    if (!isFiniteNumber(volume) || volume < 0 || volume > 100) return null;
    return {
        mpvPath: mpvPath !== null && mpvPath.trim() !== '' ? mpvPath : null,
        audioDevice,
        exclusive,
        dsdMode,
        softwareVolume,
        volume,
        muted,
    };
};

const toUint8Array = data => {
    if (data instanceof Uint8Array) return data;
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    return null;
};

/** 渲染端的讀回應收成 HifiReadResponse；多給的位元組截掉，認不出的一律算 failed。 */
const normalizeReadResponse = (response, length) => {
    if (isPlainObject(response) && response.status === 'ok') {
        const data = toUint8Array(response.data);
        if (!data) return { status: 'failed' };
        return { status: 'ok', data: data.byteLength > length ? data.subarray(0, length) : data };
    }
    if (isPlainObject(response) && response.status === 'unknown-source') return { status: 'unknown-source' };
    return { status: 'failed' };
};

/** macOS 上選中的是 mpv.app 時換成包裡的執行檔。 */
const resolvePickedRuntimePath = (picked, platform) => {
    if (platform !== 'darwin' || !/\.app\/?$/i.test(picked)) return picked;
    return path.posix.join(picked.replace(/\/+$/, ''), 'Contents', 'MacOS', 'mpv');
};

// Windows 上兩個分隔符開頭的路徑：UNC（\\server\share、//server/share）和 \\?\UNC\…、\\.\UNC\… 都走網路，
// 只放行指向本機磁碟機代號的 \\?\C:\…、\\.\C:\…。
const WINDOWS_DOUBLE_SEPARATOR = /^[\\/]{2}/;
const WINDOWS_LOCAL_DEVICE_PATH = /^[\\/]{2}[?.][\\/][A-Za-z]:[\\/]/;

/**
 * 手動 mpv 路徑能不能拿去執行：絕對路徑、不帶控制字元，Windows 上不在網路共享上
 * （UNC / WebDAV 路徑也能 stat，執行它就是執行別人機器上的程式）。
 */
const isAllowedRuntimePath = (value, platform) => {
    if (typeof value !== 'string' || value === '' || value.length > MAX_TEXT_CHARS || CONTROL_CHARS.test(value)) return false;
    if (platform === 'win32') {
        if (WINDOWS_DOUBLE_SEPARATOR.test(value) && !WINDOWS_LOCAL_DEVICE_PATH.test(value)) return false;
        return path.win32.isAbsolute(value);
    }
    return path.posix.isAbsolute(value);
};

const registerHifiIpc = ({
    ipcMain,
    isTrustedSender,
    session,
    runtime,
    installer,
    outputProbe = null,
    dialog,
    getMainWindow,
    webContentsFromId,
    onRuntimeChanged = () => {},
    getApprovedMpvPath = () => null,
    setApprovedMpvPath = () => {},
    platform = process.platform,
    randomUUID = cryptoRandomUUID,
    setTimeoutFn = (callback, ms) => setTimeout(callback, ms),
    clearTimeoutFn = timer => clearTimeout(timer),
    readTimeoutMs = DEFAULT_READ_TIMEOUT_MS,
    logInfo = (...args) => console.info(...args),
    logWarn = (...args) => console.warn(...args),
} = {}) => {
    const readApprovedPath = () => {
        try {
            const stored = getApprovedMpvPath();
            return isAllowedRuntimePath(stored, platform) ? stored : null;
        } catch (error) {
            logWarn('[HiFi] could not read the approved mpv path', error);
            return null;
        }
    };

    const writeApprovedPath = value => {
        try {
            setApprovedMpvPath(value);
        } catch (error) {
            logWarn('[HiFi] could not store the approved mpv path', error);
        }
    };

    /**
     * 主程序自己從系統檔案框拿到的手動 mpv 路徑（主程序單獨存的一個檔案，跨重啟保留，通用的 save-settings
     * 寫不到）。渲染端經 configure 只能選用它或清掉它，不能自己指定一個路徑讓主程序去執行：主窗口裡被注入的
     * 指令碼也拿不到執行任意程式的能力。
     */
    let approvedPath = readApprovedPath();
    /** 檢測和拉起實際用的手動路徑：null，或 configure 時與 approvedPath 一致的那個。啟動時先按已批准的路徑測。 */
    let manualPath = approvedPath;
    /** 執行時快取是按哪個手動路徑測出來的；undefined 表示還沒測過。 */
    let detectedFor;
    /** 正在跑的檢測：{ forPath, promise }；順帶的檢測（狀態查詢、拉起、改路徑）疊在一起時共用它。 */
    let detecting = null;
    /** readId → { webContentsId, length, settle } */
    const pendingReads = new Map();
    /** 上次換成 auto 的裝置名：音量一變渲染端就重發設定，同一個名字只記一次。 */
    let ignoredAudioDevice = null;

    const handle = (channel, handler, onUntrusted) => {
        ipcMain.handle(channel, createSenderGuardedHandler({
            channel,
            isTrusted: isTrustedSender,
            ...(onUntrusted ? { onUntrusted } : {}),
            handler,
        }));
    };

    const notifyRuntime = status => {
        try {
            onRuntimeChanged(status);
        } catch (error) {
            logWarn('[HiFi] runtime change listener threw', error);
        }
    };

    // fresh：使用者點了重新檢測、或剛裝完，要一次從現在開始的探測，不接在裝之前就開始的那次後面。
    const detect = ({ fresh = false } = {}) => {
        const forPath = manualPath;
        if (!fresh && detecting && detecting.forPath === forPath) return detecting.promise;
        const run = {
            forPath,
            promise: (async () => {
                try {
                    const status = await runtime.detect({ manualPath: forPath });
                    detectedFor = forPath;
                    notifyRuntime(status);
                    return status;
                } finally {
                    if (detecting === run) detecting = null;
                }
            })(),
        };
        detecting = run;
        return run.promise;
    };

    /**
     * 渲染端設定裡的 mpvPath 換成實際用的手動路徑：null 清掉批准，與已批准的路徑一模一樣才用它，
     * 別的一律不用（當成 null 去檢測，批准留著）。
     */
    const effectiveManualPath = requested => {
        if (requested === null) {
            if (approvedPath !== null) {
                logInfo('[HiFi] manual mpv path cleared');
                approvedPath = null;
                writeApprovedPath(null);
            }
            return null;
        }
        if (requested === approvedPath && isAllowedRuntimePath(requested, platform)) return approvedPath;
        logWarn(`[HiFi] ignoring an mpv path that was not picked in the file dialog: ${JSON.stringify(requested)}`);
        return null;
    };

    const currentRuntimeStatus = async () => {
        const cached = runtime.getCachedStatus();
        if (cached && detectedFor === manualPath) return cached;
        return detect();
    };

    /** 給會話拉起 mpv 用：每次重新檢測，路徑換過、檔案刪了都能及時知道。 */
    const resolveRuntime = async () => {
        const status = await detect();
        return status?.available && status.path ? { path: status.path, version: status.version ?? null } : null;
    };

    const sendToMainWindow = (channel, payload) => {
        const win = getMainWindow();
        if (!win || win.isDestroyed()) return;
        const contents = win.webContents;
        if (!contents || contents.isDestroyed()) return;
        try {
            contents.send(channel, payload);
        } catch (error) {
            logWarn(`[HiFi] could not push ${channel}`, error);
        }
    };

    // 讀請求發給登記這個源的那個渲染程序；它已經沒了（視窗重建）就發給現在的主視窗。
    const resolveReadTarget = ownerId => {
        let owner = null;
        try {
            owner = Number.isInteger(ownerId) ? webContentsFromId(ownerId) : null;
        } catch {
            owner = null;
        }
        if (owner && !owner.isDestroyed()) return owner;
        const win = getMainWindow();
        const contents = win && !win.isDestroyed() ? win.webContents : null;
        return contents && !contents.isDestroyed() ? contents : null;
    };

    /** 向渲染端要本地源的一段位元組；10 秒不回算 failed，目標頁面沒了算 unknown-source（來源橋會改問新視窗）。 */
    const requestRead = (ownerId, request) => new Promise(resolve => {
        const target = resolveReadTarget(ownerId);
        if (!target) {
            resolve({ status: 'unknown-source' });
            return;
        }
        const readId = randomUUID();
        let timer = null;
        const onDestroyed = () => settle({ status: 'unknown-source' });
        const settle = response => {
            if (!pendingReads.has(readId)) return;
            pendingReads.delete(readId);
            clearTimeoutFn(timer);
            target.removeListener?.('destroyed', onDestroyed);
            resolve(response);
        };
        pendingReads.set(readId, { webContentsId: target.id, length: request.length, settle });
        timer = setTimeoutFn(() => {
            logWarn(`[HiFi] renderer did not answer read ${readId.slice(0, 8)} within ${readTimeoutMs} ms`);
            settle({ status: 'failed' });
        }, readTimeoutMs);
        target.once?.('destroyed', onDestroyed);
        try {
            target.send(PUSH_CHANNELS.read, {
                readId,
                sourceKey: request.sourceKey,
                offset: request.offset,
                length: request.length,
            });
        } catch (error) {
            logWarn('[HiFi] could not send a read request to the renderer', error);
            settle({ status: 'unknown-source' });
        }
    });

    handle('hifi:get-runtime-status', () => currentRuntimeStatus(), () => null);
    handle('hifi:detect-runtime', () => detect({ fresh: true }));
    // 使用者在系統檔案框裡選的路徑記成已批准；configure 之後傳回同一個路徑才真的用它。
    handle('hifi:pick-runtime-path', async () => {
        const win = getMainWindow();
        const options = { properties: ['openFile'] };
        const result = win && !win.isDestroyed()
            ? await dialog.showOpenDialog(win, options)
            : await dialog.showOpenDialog(options);
        if (!result || result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) return null;
        const picked = typeof result.filePaths[0] === 'string' ? resolvePickedRuntimePath(result.filePaths[0], platform) : null;
        if (!isAllowedRuntimePath(picked, platform)) {
            logWarn(`[HiFi] the picked mpv path is not a local absolute path, ignoring it: ${JSON.stringify(picked)}`);
            return null;
        }
        approvedPath = picked;
        writeApprovedPath(picked);
        logInfo(`[HiFi] manual mpv path picked: ${picked}`);
        return picked;
    });
    handle('hifi:install-runtime', async () => {
        const result = await installer.install();
        const status = await detect({ fresh: true });
        const ok = result?.ok === true;
        return { ok, errorCode: ok ? null : (result?.errorCode ?? 'INSTALL_FAILED'), status };
    });
    handle('hifi:cancel-install', () => {
        installer.cancel();
    });
    handle('hifi:configure', async (_event, config) => {
        const valid = validateEngineConfig(config);
        if (!valid) throw createHifiError('INVALID_REQUEST', 'configure');
        const ignored = valid.audioDevice !== config.audioDevice && config.audioDevice.trim() !== '' ? config.audioDevice : null;
        if (ignored !== null && ignored !== ignoredAudioDevice) {
            logWarn(`[HiFi] ignoring an audio device name mpv would not list, using auto: ${JSON.stringify(ignored)}`);
        }
        ignoredAudioDevice = ignored;
        const effective = effectiveManualPath(valid.mpvPath);
        const changed = effective !== manualPath;
        manualPath = effective;
        await session.configure({ ...valid, mpvPath: effective });
        if (!changed) return;
        // 實際用的手動路徑變了：當場重測，之後的狀態查詢和拉起直接用新結果。
        try {
            await detect();
        } catch (error) {
            logWarn('[HiFi] mpv detection after a path change failed', error);
        }
    });
    handle('hifi:list-devices', async () => {
        try {
            return await session.listDevices();
        } catch (error) {
            logWarn('[HiFi] could not list audio devices', error);
            return [];
        }
    });
    handle('hifi:load', async (event, request) => {
        const valid = validateLoadRequest(request);
        if (!valid) return { ok: false, errorCode: 'INVALID_REQUEST' };
        return session.load(valid, { ownerId: event.sender.id });
    });
    handle('hifi:play', async () => {
        await session.play();
    });
    handle('hifi:pause', async () => {
        await session.pause();
    });
    handle('hifi:seek', async (_event, positionSec) => {
        if (!isFiniteNumber(positionSec) || positionSec < 0) throw createHifiError('INVALID_REQUEST', 'seek');
        await session.seek(positionSec);
    });
    handle('hifi:stop', async () => {
        await session.stop();
    });
    handle('hifi:set-loop-file', async (_event, loop) => {
        if (typeof loop !== 'boolean') throw createHifiError('INVALID_REQUEST', 'set-loop-file');
        await session.setLoopFile(loop);
    });
    handle('hifi:preload-next', async (event, request) => {
        const valid = validateLoadRequest(request);
        if (!valid) return false;
        return (await session.preloadNext(valid, { ownerId: event.sender.id })) === true;
    });
    handle('hifi:clear-next', async () => {
        await session.clearNext();
    });
    handle('hifi:get-snapshot', () => session.getSnapshot(), () => null);
    // Linux 上 PipeWire 報的 mpv 那路流的去向（pipewireProbe.cjs）；別的平臺、沒有探測器或讀不出來時為 null。
    handle('hifi:probe-output', async () => {
        if (platform !== 'linux' || !outputProbe) return null;
        try {
            return await outputProbe.probe();
        } catch (error) {
            logWarn('[HiFi] could not probe the PipeWire output', error);
            return null;
        }
    }, () => null);

    // 讀回應不看主視窗，只認這次讀請求發去的那個頁面：視窗重建時舊視窗還在回它手裡那個 File 的位元組。
    ipcMain.handle(READ_RESULT_CHANNEL, (event, readId, response) => {
        if (typeof readId !== 'string') throw createHifiError('INVALID_REQUEST', 'read-result');
        const read = pendingReads.get(readId);
        if (!read) return;
        if (event?.sender?.id !== read.webContentsId) {
            throw new Error(`Untrusted renderer attempted to call the ${READ_RESULT_CHANNEL} channel.`);
        }
        read.settle(normalizeReadResponse(response, read.length));
    });

    return {
        requestRead,
        resolveRuntime,
        broadcastState: state => sendToMainWindow(PUSH_CHANNELS.state, state),
        broadcastClock: update => sendToMainWindow(PUSH_CHANNELS.clock, update),
        broadcastError: event => sendToMainWindow(PUSH_CHANNELS.error, event),
        broadcastInstallProgress: progress => sendToMainWindow(PUSH_CHANNELS.installProgress, progress),
    };
};

module.exports = {
    INVOKE_CHANNELS,
    READ_RESULT_CHANNEL,
    PUSH_CHANNELS,
    validateLoadRequest,
    validateEngineConfig,
    normalizeReadResponse,
    resolvePickedRuntimePath,
    isAllowedRuntimePath,
    registerHifiIpc,
};
