'use strict';

const { spawn: childSpawn } = require('child_process');
const { randomBytes: cryptoRandomBytes } = require('crypto');
const { promises: fsPromises } = require('fs');
const { createHifiError, isHifiErrorCode, toHifiErrorCode, sanitizeDetail, classifyEndFile, isOutputStreamLost } = require('./hifiErrors.cjs');
const { buildMpvArgs, buildPipeName, buildLoadfileCommand, sanitizeAudioDevice, effectiveExclusive } = require('./mpvArgs.cjs');
const { createMpvIpcClient, connectNamedPipe } = require('./mpvIpcClient.cjs');

// mpv 會話的狀態機：按需拉起 mpv，經 JSON IPC 下發載入和走帶，把事件和屬性變化歸成 HifiEngineState 和節流後的時鐘。

const OBSERVED_PROPERTIES = Object.freeze([
    'time-pos',
    'pause',
    'paused-for-cache',
    'duration',
    'eof-reached',
    'audio-params',
    'audio-out-params',
    'current-ao',
    'audio-device',
    'playlist-pos',
    'playlist-count',
    'volume',
    'loop-file',
]);
const RECENT_LOG_LIMIT = 20;
const QUIT_GRACE_MS = 2000;
const STDERR_TAIL_CHARS = 2000;
const FAILURE_LOG_LEVELS = new Set(['fatal', 'error', 'warn']);
// Linux 上繞過混音器直連音效卡的 ALSA 裝置名；plughw 會在 mpv 背後轉取樣率和格式，不算直連。
const DIRECT_ALSA_DEVICE = /^alsa\/hw:/i;
// 設定裡的裝置不在表裡、退回 auto 之後，至少隔這麼久才在載入前重讀裝置表。
const DEVICE_RECHECK_MS = 5000;
// 核心列音效卡和 PCM 的地方：mpv 的 audio-device-list 把 hw: 裝置都濾掉了，直連裝置從這裡補。
const ALSA_CARDS_PATH = '/proc/asound/cards';
const ALSA_PCM_PATH = '/proc/asound/pcm';
// ` 0 [NVidia         ]: HDA-Intel - HDA NVidia`：編號、id、驅動 - 名字。
const ALSA_CARD_LINE = /^\s*(\d+)\s+\[([^\]]+)\]:\s*(.*)$/;
// `00-03: HDMI 0 : HDMI 0 : playback 1`：音效卡-裝置號，後面是 id : 名字 : 各方向的子裝置數。
const ALSA_PCM_LINE = /^(\d+)-(\d+):\s?(.*)$/;
// ALSA 的音效卡 id 只有這些字元；別的不拿來拼裝置名。
const ALSA_CARD_ID = /^[A-Za-z0-9_-]{1,32}$/;
// 橋記著源的錯時，停在離時長這麼遠之外的“放完”算源中途斷了，不算正常放到底。
const END_TOLERANCE_SEC = 2;
// 按播放時位置離時長不到這麼多就算停在了末尾（暫停著載入到末尾時 mpv 不推 eof-reached）。
const AT_END_TOLERANCE_SEC = 0.05;

// 渲染端還沒推設定時的取值：不獨佔，免得沒人要求就把裝置鎖住。
const DEFAULT_CONFIG = Object.freeze({
    mpvPath: null,
    audioDevice: 'auto',
    exclusive: false,
    dsdMode: 'pcm',
    softwareVolume: false,
    volume: 100,
    muted: false,
});

const numberOrNull = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const stringOrNull = value => (typeof value === 'string' && value !== '' ? value : null);

/** mpv 的 audio-params / audio-out-params 換成駝峰鍵；屬性不可用（undefined）或不像樣時為 null。 */
const toAudioParams = value => {
    if (!value || typeof value !== 'object') return null;
    const samplerate = numberOrNull(value.samplerate);
    if (samplerate === null) return null;
    return {
        samplerate,
        channelCount: numberOrNull(value['channel-count']) ?? 0,
        channels: typeof value.channels === 'string' ? value.channels : '',
        format: typeof value.format === 'string' ? value.format : '',
    };
};

/** track-list 裡選中的音軌；沒有音軌時為 null。 */
const toTrackInfo = trackList => {
    if (!Array.isArray(trackList)) return null;
    const audioTracks = trackList.filter(item => item && item.type === 'audio');
    const track = audioTracks.find(item => item.selected) ?? audioTracks[0];
    if (!track) return null;
    return {
        codec: stringOrNull(track.codec),
        codecDesc: stringOrNull(track['codec-desc']),
        decoder: stringOrNull(track.decoder),
        demuxSamplerate: numberOrNull(track['demux-samplerate']),
        demuxChannelCount: numberOrNull(track['demux-channel-count']),
        demuxBitrate: numberOrNull(track['demux-bitrate']),
        formatName: stringOrNull(track['format-name']),
    };
};

/** audio-device-list 的一項換成 HifiDevice；沒有名字的項丟掉。 */
const toDevice = (platform, item) => {
    if (!item || typeof item.name !== 'string' || item.name === '') return null;
    const slash = item.name.indexOf('/');
    return {
        name: item.name,
        description: typeof item.description === 'string' ? item.description : item.name,
        driver: slash === -1 ? item.name : item.name.slice(0, slash),
        direct: platform === 'linux' && DIRECT_ALSA_DEVICE.test(item.name),
    };
};

/** /proc/asound/cards 換成 編號 → { id, name }；認不出的行跳過（每塊卡的第二行是長名字）。 */
const parseAlsaCards = text => {
    const cards = new Map();
    for (const line of String(text).split('\n')) {
        const match = ALSA_CARD_LINE.exec(line);
        if (!match) continue;
        const id = match[2].trim();
        if (!ALSA_CARD_ID.test(id)) continue;
        const rest = match[3].trim();
        const dash = rest.indexOf(' - ');
        const name = (dash === -1 ? rest : rest.slice(dash + 3)).trim();
        cards.set(Number(match[1]), { id, name: name || id });
    }
    return cards;
};

/** /proc/asound/pcm 裡能放音的 PCM：[{ card, device, label }]；只能錄音的跳過。 */
const parseAlsaPlaybackPcms = text => {
    const pcms = [];
    for (const line of String(text).split('\n')) {
        const match = ALSA_PCM_LINE.exec(line.trimEnd());
        if (!match) continue;
        const [id = '', name = '', ...streams] = match[3].split(' : ');
        if (!streams.some(stream => /^playback\s+\d+$/.test(stream.trim()))) continue;
        // SOF 的 PCM 名後面帶個 (*)，不是名字的一部分。
        const label = (name.trim() || id.trim()).replace(/\s*\(\*\)$/, '').trim();
        pcms.push({ card: Number(match[1]), device: Number(match[2]), label });
    }
    return pcms;
};

/** 兩份 /proc 文本拼出 alsa/hw:CARD=<id>,DEV=<n> 裝置（直連，不過混音器也不轉換）。 */
const listAlsaHwDevices = (cardsText, pcmText) => {
    const cards = parseAlsaCards(cardsText);
    const devices = [];
    for (const pcm of parseAlsaPlaybackPcms(pcmText)) {
        const card = cards.get(pcm.card);
        if (!card) continue;
        devices.push({
            name: `alsa/hw:CARD=${card.id},DEV=${pcm.device}`,
            description: pcm.label ? `${card.name}, ${pcm.label}` : card.name,
            driver: 'alsa',
            direct: true,
        });
    }
    return devices;
};

/**
 * mpv 的裝置列表裡補上 hw: 直連裝置，排在 'auto' 後面，mpv 自己列了的不重複。mpv 一個 alsa/ 裝置都沒列時
 * 不補（它沒編進 ALSA 輸出，或連不上 ALSA，選了也開不了）。
 */
const mergeAlsaHwDevices = (devices, hwDevices) => {
    if (hwDevices.length === 0 || !devices.some(device => device.driver === 'alsa')) return devices;
    const known = new Set(devices.map(device => device.name.toLowerCase()));
    const added = hwDevices.filter(device => !known.has(device.name.toLowerCase()));
    if (added.length === 0) return devices;
    const autoIndex = devices.findIndex(device => device.name === 'auto');
    const at = autoIndex === -1 ? 0 : autoIndex + 1;
    return [...devices.slice(0, at), ...added, ...devices.slice(at)];
};

const normalizeConfig = (config, previous) => {
    const source = config && typeof config === 'object' ? config : {};
    const volume = typeof source.volume === 'number' && Number.isFinite(source.volume)
        ? Math.min(100, Math.max(0, source.volume))
        : previous.volume;
    return {
        mpvPath: typeof source.mpvPath === 'string' && source.mpvPath.trim() !== '' ? source.mpvPath : null,
        audioDevice: sanitizeAudioDevice(source.audioDevice),
        exclusive: typeof source.exclusive === 'boolean' ? source.exclusive : previous.exclusive,
        dsdMode: source.dsdMode === 'dop' ? 'dop' : 'pcm',
        softwareVolume: source.softwareVolume === true,
        volume,
        muted: source.muted === true,
    };
};

// 關掉軟體音量時 mpv 固定 100：音量交給 DAC / 功放，資料不過乘法。
const volumeFor = config => (config.softwareVolume ? config.volume : 100);
const spdifFor = config => (config.dsdMode === 'dop' ? 'dsd' : '');
const isLoopFileOn = value => value !== undefined && value !== false && value !== 'no' && value !== 0;
// 帶碼的錯只留它的說明（碼已經單獨報了），別的錯原樣留著給說明。
const detailOf = error => (error && isHifiErrorCode(error.code) ? error.hifiDetail ?? null : error);

const createFileProps = () => ({
    timePos: null,
    // 讀到 timePos 時的 now()，隨時鐘推送帶給渲染程序。
    timePosAt: null,
    duration: null,
    eofReached: false,
    audioParams: null,
    audioOutParams: null,
});

const createMpvProps = () => ({
    ...createFileProps(),
    paused: false,
    /** mpv 的快取見底、在等資料（paused-for-cache）。 */
    pausedForCache: false,
    currentAo: null,
    audioDevice: null,
    volume: null,
    loopFile: null,
    playlistPos: -1,
    playlistCount: 0,
});

const createMpvSession = ({
    spawnFn = childSpawn,
    platform = process.platform,
    resolveRuntime,
    bridge,
    createIpcClient = createMpvIpcClient,
    connectPipe = connectNamedPipe,
    randomBytes = cryptoRandomBytes,
    now = () => Date.now(),
    setTimeoutFn = (callback, ms) => setTimeout(callback, ms),
    clearTimeoutFn = timer => clearTimeout(timer),
    onState = () => {},
    onClock = () => {},
    onError = () => {},
    logInfo = (...args) => console.info(...args),
    logWarn = (...args) => console.warn(...args),
    idleExitMs = 300000,
    crashWindowMs = 60000,
    crashLimit = 3,
    loadTimeoutMs = 20000,
    clockIntervalMs = 250,
    readFileFn = file => fsPromises.readFile(file, 'utf8'),
    ao,
} = {}) => {
    if (typeof resolveRuntime !== 'function') throw new TypeError('HiFi mpv session needs resolveRuntime');
    if (!bridge) throw new TypeError('HiFi mpv session needs a source bridge');

    const isWindows = platform === 'win32';
    let config = { ...DEFAULT_CONFIG };
    /** 已連上、在用的程序：{ child, client, exited, intentional, ... }。 */
    let proc = null;
    /** 正在拉起、還沒連好 IPC 的程序；它的事件也要收（訂閱後 mpv 馬上推一遍初值）。 */
    let launching = null;
    let starting = null;
    /** 已發 quit、等它退出的程序。 */
    const dying = new Set();
    let disposed = false;

    /** 狀態裡報告的那一項；載入中就是正在載入的那一項。 */
    let current = null;
    /** loadfile append 預載的下一項。 */
    let next = null;
    /** 還沒落定的載入：{ entry, settle, timer, done }。 */
    let pending = null;
    /** 被替換下來、等 mpv 放手後撤銷令牌的項。 */
    const retired = new Set();
    let startedEntryId = null;
    let recentLogs = [];

    let mpv = createMpvProps();
    let track = null;
    /**
     * mpv 眼下的設定。audioDevice 是真交給 mpv 的裝置（'auto'，或核對過裝置表的名字），requestedDevice 是那時設定裡要的那個：
     * 兩者不同說明設定裡的裝置不在表裡。
     */
    let applied = {
        requestedDevice: 'auto',
        audioDevice: 'auto',
        exclusive: effectiveExclusive(platform, config.exclusive),
        spdif: spdifFor(config),
        volume: 100,
        mute: false,
    };
    let loopFile = false;
    let errorCode = null;
    let circuitOpen = false;
    const crashTimes = [];
    let idleTimer = null;

    let stateSeq = 0;
    let stateScheduled = false;
    let clockSeq = 0;
    let lastClockAt = Number.NEGATIVE_INFINITY;
    let clockTimer = null;
    let forcedClockReason = null;
    /** 發了 seek、還沒等到它的 playback-restart：這段時間 mpv 在找位置，時鐘不走。 */
    let seekPending = false;
    /** pause() 被調過幾次；預載和 EOF 撞車時據此分辨暫停是使用者按的還是 keep-open 加的。 */
    let pauseRequests = 0;
    /** 發過幾次跳轉；問 mpv 途中又跳轉過的，問來的結果作廢。 */
    let seekRequests = 0;

    const owns = record => record !== null && (record === proc || record === launching);
    const isPlayingEntry = () => Boolean(current && !current.failed);
    // 當前項放到了頭：keep-open 停在末尾（eof-reached），或 mpv 放完它以後接上了一個正在撤下的預載項（見 handleEndFile）。
    const isAtEnd = () => mpv.eofReached || current?.movedPast === true;
    // mpv 眼下放的是不是當前項：clearNext 和換曲撞上時，它可能已經在放一個正被撤下的預載項，那一項的位置和時長不歸當前項。
    const isOnCurrentEntry = () => Boolean(current?.started && current.mpvId === startedEntryId);
    // 時鐘只在真出聲時走：暫停、快取見底、跳轉途中都按停著報，渲染端不往前外推。
    const isClockPaused = () => !isPlayingEntry() || mpv.paused || mpv.pausedForCache || seekPending;

    const callListener = (listener, value, what) => {
        try {
            listener(value);
        } catch (error) {
            logWarn(`[HiFi] ${what} listener threw`, error);
        }
    };

    const position = () => {
        if (!current) return 0;
        if (current.started && mpv.timePos !== null) return Math.max(0, mpv.timePos);
        return current.startSec;
    };

    const deriveStatus = () => {
        if (errorCode) return 'error';
        if (!proc) return starting ? 'starting' : 'stopped';
        if (pending) return 'loading';
        if (!current || !current.loaded) return 'idle';
        if (isAtEnd() && !next) return 'ended';
        return mpv.paused ? 'paused' : 'playing';
    };

    const buildState = () => ({
        status: deriveStatus(),
        processRunning: proc !== null,
        trackKey: current?.trackKey ?? null,
        songKey: current?.songKey ?? null,
        sourceKind: current?.sourceKind ?? null,
        localSourceKey: current?.localSourceKey ?? null,
        durationSec: mpv.duration,
        positionSec: position(),
        paused: isPlayingEntry() ? mpv.paused : true,
        loopFile: proc && mpv.loopFile !== null ? mpv.loopFile : loopFile,
        audioParams: mpv.audioParams,
        audioOutParams: mpv.audioOutParams,
        currentAo: mpv.currentAo,
        audioDevice: mpv.audioDevice ?? applied.audioDevice,
        exclusive: applied.exclusive,
        spdif: applied.spdif || null,
        volume: mpv.volume ?? applied.volume,
        track,
        next: next ? { trackKey: next.trackKey, songKey: next.songKey } : null,
        errorCode,
        circuitOpen,
        seq: stateSeq,
    });

    const emitState = () => {
        stateScheduled = false;
        if (disposed) return;
        stateSeq += 1;
        callListener(onState, buildState(), 'state');
    };

    // 同一批 IPC 行裡的多處變化合成一次推送。
    const scheduleState = () => {
        if (stateScheduled || disposed) return;
        stateScheduled = true;
        queueMicrotask(emitState);
    };

    const clearClockTimer = () => {
        if (clockTimer === null) return;
        clearTimeoutFn(clockTimer);
        clockTimer = null;
    };

    const pushClock = reason => {
        clearClockTimer();
        if (disposed) return;
        lastClockAt = now();
        clockSeq += 1;
        const fromTimePos = Boolean(current?.started) && mpv.timePos !== null && mpv.timePosAt !== null;
        callListener(onClock, {
            trackKey: current?.trackKey ?? null,
            positionSec: position(),
            paused: isClockPaused(),
            reason,
            seq: clockSeq,
            // 尾隨定時器推的是窗口裡最後一個 time-pos，讀到它的時刻比推送早；渲染程序按這個補。
            sampledAtMs: fromTimePos ? mpv.timePosAt : lastClockAt,
        }, 'clock');
    };

    // time-pos 每幀都變：最多每 clockIntervalMs 推一次，視窗內最後一個值用尾隨定時器補上；跳轉後的第一個值立刻推。
    const noteTimePos = value => {
        // 當前項已經失敗時 mpv 可能還在報別的項的位置（停下之前接上了預載項），不收；mpv 在放別的項時也不收。
        if (typeof value !== 'number' || !Number.isFinite(value) || !isOnCurrentEntry() || current.failed) return;
        mpv.timePos = value;
        mpv.timePosAt = now();
        if (forcedClockReason) {
            const reason = forcedClockReason;
            forcedClockReason = null;
            pushClock(reason);
            return;
        }
        const waitMs = lastClockAt + clockIntervalMs - now();
        if (waitMs <= 0) {
            pushClock('tick');
            return;
        }
        if (clockTimer === null) {
            clockTimer = setTimeoutFn(() => {
                clockTimer = null;
                pushClock('tick');
            }, waitMs);
        }
    };

    const clearIdleTimer = () => {
        if (idleTimer === null) return;
        clearTimeoutFn(idleTimer);
        idleTimer = null;
    };

    const hasActiveEntry = () => Boolean(pending || next || (current && current.loaded));

    // 程序開著卻什麼都沒放：過 idleExitMs 讓它退出，不在後臺一直掛著。
    const armIdleTimer = () => {
        clearIdleTimer();
        if (!proc || disposed || hasActiveEntry()) return;
        idleTimer = setTimeoutFn(() => {
            idleTimer = null;
            if (!proc || hasActiveEntry()) return;
            logInfo(`[HiFi] mpv idle for ${Math.round(idleExitMs / 1000)} s, asking it to quit`);
            errorCode = null;
            void retireProcess(proc, { graceful: true });
            scheduleState();
        }, idleExitMs);
        idleTimer?.unref?.();
    };

    const revokeEntry = entry => {
        if (!entry?.token) return;
        try {
            bridge.revoke(entry.token);
        } catch (error) {
            logWarn('[HiFi] bridge revoke failed', error);
        }
        entry.token = null;
    };

    const retire = entry => {
        if (entry?.token) retired.add(entry);
    };

    const flushRetired = () => {
        for (const entry of retired) revokeEntry(entry);
        retired.clear();
    };

    const revokeAllEntries = () => {
        flushRetired();
        revokeEntry(pending?.entry);
        revokeEntry(current);
        revokeEntry(next);
    };

    const entryById = id => {
        if (typeof id !== 'number') return null;
        for (const entry of [pending?.entry, current, next]) {
            if (entry && entry.mpvId === id) return entry;
        }
        return null;
    };

    const retiredById = id => {
        for (const entry of retired) {
            if (entry.mpvId === id) return entry;
        }
        return null;
    };

    const send = (record, args) => {
        if (!record?.client) return Promise.reject(createHifiError('MPV_CRASHED', 'mpv is not running'));
        return record.client.command(args).catch(error => {
            // mpv 不回話就是卡死了：殺掉，按當機記一次。
            if (error?.code === 'IPC_TIMEOUT' && record === proc) {
                logWarn(`[HiFi] mpv did not answer ${args[0]}, killing it`, error);
                handleCrash(record, 'IPC_TIMEOUT', String(args[0]));
            }
            throw error;
        });
    };

    // 走帶這類命令失敗了只記一行：呼叫方是 void 介面，當機另有通道報。
    const runCommand = async (record, args) => {
        try {
            await send(record, args);
        } catch (error) {
            logWarn(`[HiFi] mpv ${args[0]} ${args[1] ?? ''} failed`.trimEnd(), error);
        }
    };

    const getProperty = (record, name) => send(record, ['get_property', name]).catch(() => null);

    const settleQuietly = attempt => {
        if (!attempt || attempt.done) return;
        attempt.done = true;
        clearTimeoutFn(attempt.timer);
        if (pending === attempt) pending = null;
        attempt.settle({ ok: false, errorCode: 'LOAD_FAILED', detail: 'stopped' });
    };

    const failAttempt = (attempt, code, detail, { stopPlayback = false } = {}) => {
        if (!attempt || attempt.done) return;
        attempt.done = true;
        clearTimeoutFn(attempt.timer);
        if (pending === attempt) pending = null;
        const { entry } = attempt;
        const cleanDetail = sanitizeDetail(detail);
        if (current === entry) {
            errorCode = code;
            entry.failed = true;
            if (stopPlayback && proc && entry.mpvId !== null) void runCommand(proc, ['stop']);
        }
        revokeEntry(entry);
        if (cleanDetail === 'superseded') logInfo(`[HiFi] load of ${entry.trackKey} superseded`);
        else logWarn(`[HiFi] load of ${entry.trackKey} failed (${code})${cleanDetail ? `: ${cleanDetail}` : ''}`);
        attempt.settle({ ok: false, errorCode: code, ...(cleanDetail ? { detail: cleanDetail } : {}) });
        armIdleTimer();
        scheduleState();
    };

    /**
     * 載入成功記一行，帶上輸出驅動。輸出剛開時 current-ao 的變化常常晚於 audio-out-params 才推到，
     * 這時當場問 mpv 一次（輸出已經開著，它答得上來），這一行就總是同一個樣子。
     */
    const logLoaded = (record, entry, out) => {
        const write = currentAo => logInfo(`[HiFi] loaded ${entry.sourceKind} ${entry.trackKey}`
            + (out ? ` -> ${currentAo ? `${currentAo} ` : ''}${out.samplerate} Hz ${out.format} ${out.channels}` : ''));
        if (!out || mpv.currentAo || !record) {
            write(mpv.currentAo);
            return;
        }
        void getProperty(record, 'current-ao').then(value => write(stringOrNull(value) ?? (owns(record) ? mpv.currentAo : null)));
    };

    const resolveAttempt = attempt => {
        if (!attempt || attempt.done) return;
        attempt.done = true;
        clearTimeoutFn(attempt.timer);
        if (pending === attempt) pending = null;
        const { entry } = attempt;
        entry.loaded = true;
        flushRetired();
        logLoaded(proc, entry, mpv.audioOutParams);
        if (entry.seekAfterLoad !== null && proc) {
            const target = entry.seekAfterLoad;
            entry.seekAfterLoad = null;
            void seekTo(proc, target);
        }
        attempt.settle({ ok: true, state: buildState() });
        scheduleState();
    };

    const noteCrash = () => {
        const at = now();
        crashTimes.push(at);
        while (crashTimes.length > 0 && at - crashTimes[0] > crashWindowMs) crashTimes.shift();
        if (!circuitOpen && crashTimes.length >= crashLimit) {
            circuitOpen = true;
            logWarn(`[HiFi] mpv failed ${crashTimes.length} times within ${Math.round(crashWindowMs / 1000)} s, HiFi stays off for this session`);
        }
    };

    const killChild = record => {
        if (record.exited || record.killSent) return;
        record.killSent = true;
        try {
            record.child.kill();
        } catch (error) {
            logWarn('[HiFi] mpv kill failed', error);
        }
    };

    const closeClient = record => {
        try {
            record.client?.close();
        } catch (error) {
            logWarn('[HiFi] mpv ipc close failed', error);
        }
    };

    // 不再用這個程序：先摘掉引用（它遲到的事件就進不來），再請它退出或直接殺掉。
    const retireProcess = (record, { graceful }) => {
        if (proc === record) {
            proc = null;
            mpv = createMpvProps();
            track = null;
            startedEntryId = null;
            forcedClockReason = null;
            seekPending = false;
            clearClockTimer();
        }
        if (launching === record) launching = null;
        record.intentional = true;
        clearIdleTimer();
        if (record.exited) {
            closeClient(record);
            return Promise.resolve();
        }
        dying.add(record);
        const exited = new Promise(resolve => record.exitWaiters.push(resolve));
        if (graceful && record.client && !record.client.isClosed()) {
            record.client.command(['quit']).catch(() => {});
            record.killTimer = setTimeoutFn(() => {
                record.killTimer = null;
                if (record.exited) return;
                logWarn('[HiFi] mpv did not quit in time, killing it');
                closeClient(record);
                killChild(record);
            }, QUIT_GRACE_MS);
        } else {
            closeClient(record);
            killChild(record);
        }
        return exited;
    };

    // mpv 不是我們讓它走的卻沒了（程序退出、IPC 斷開、命令超時）：這一曲停了，下次載入重新拉起。
    const handleCrash = (record, code, detail) => {
        if (record !== proc) return;
        const trackKey = pending?.entry.trackKey ?? current?.trackKey ?? null;
        const stderrTail = record.stderrTail.trim();
        void retireProcess(record, { graceful: false });
        const attempt = pending;
        revokeAllEntries();
        next = null;
        if (current) {
            current.loaded = false;
            current.failed = true;
        }
        errorCode = code;
        noteCrash();
        logWarn(`[HiFi] mpv went away (${code}): ${sanitizeDetail(detail)}${stderrTail ? ` | stderr: ${sanitizeDetail(stderrTail)}` : ''}`);
        if (attempt) failAttempt(attempt, code, detail);
        callListener(onError, { code, trackKey, detail: sanitizeDetail(detail), fatal: true }, 'error');
        scheduleState();
    };

    const noteLog = message => {
        if (!FAILURE_LOG_LEVELS.has(message.level)) return;
        const line = {
            prefix: typeof message.prefix === 'string' ? message.prefix : '',
            level: message.level,
            text: typeof message.text === 'string' ? message.text.trim() : '',
        };
        recentLogs.push(line);
        if (recentLogs.length > RECENT_LOG_LIMIT) recentLogs.shift();
        if (line.level !== 'warn') logWarn(`[HiFi] mpv ${line.prefix}: ${sanitizeDetail(line.text)}`);
        if (isOutputStreamLost(line)) noteOutputStreamLost(line);
    };

    /**
     * PipeWire / PulseAudio 的流連不上輸出（別的流獨佔著節點、節點沒了）：mpv 不報錯，丟著幀快進到結尾再報放完。
     * 不等那個假的“放完”，這一首當場按 DEVICE_BUSY 失敗：還在載入的讓載入失敗，已經在放的按中途出錯報給渲染端回落。
     */
    const noteOutputStreamLost = line => {
        const detail = `${line.prefix}: ${line.text}`;
        if (pending && pending.entry === current && current.started) {
            failAttempt(pending, 'DEVICE_BUSY', detail, { stopPlayback: true });
            return;
        }
        if (current?.loaded && !current.failed && isOnCurrentEntry()) failPlayingEntry(current, 'DEVICE_BUSY', detail);
    };

    const startEntry = entry => {
        if (entry === next) {
            // 無縫接上了預載的那一首：它成為當前項，上一首的令牌等會兒撤銷。
            if (current && current !== entry) retire(current);
            current = entry;
            next = null;
            entry.loaded = true;
            errorCode = null;
            // 時長還是上一首的：這一首的隨 file-loaded 推來，沒推（兩首一樣長時 mpv 可能不推）就由 refreshFormat 讀。
            mpv.duration = null;
            logInfo(`[HiFi] gapless switch to ${entry.trackKey}`);
        }
        entry.started = true;
        mpv.timePos = null;
        mpv.timePosAt = null;
        mpv.eofReached = false;
        seekPending = false;
        track = null;
        flushRetired();
        if (entry.loaded) pushClock('load');
        scheduleState();
    };

    const refreshTrack = (record, entry) => {
        void getProperty(record, 'track-list').then(list => {
            if (!owns(record) || current !== entry) return;
            track = toTrackInfo(list);
            scheduleState();
        });
    };

    // 同格式換曲時 mpv 不重開輸出，audio-out-params 不會再推一次：開始播放時主動讀一遍，讀到非空就算載入成功。
    // 時長一起讀：無縫換曲時兩首一樣長，duration 不會再推。
    const refreshFormat = (record, entry) => {
        void Promise.all([getProperty(record, 'audio-params'), getProperty(record, 'audio-out-params'), getProperty(record, 'duration')])
            .then(([params, outParams, duration]) => {
                if (!owns(record) || current !== entry) return;
                mpv.audioParams = toAudioParams(params);
                mpv.audioOutParams = toAudioParams(outParams);
                if (numberOrNull(duration) !== null) mpv.duration = numberOrNull(duration);
                scheduleState();
                if (mpv.audioOutParams && pending?.entry === entry && entry.started) resolveAttempt(pending);
            });
    };

    // 已經在放的那一首中途出錯（源斷了、輸出裝置沒了）：報給渲染端回落。預載的下一首也不接著放，
    // 渲染端會把這一首換到 Web 重放；mpv 停下，keep-open 留著的輸出（獨佔的裝置）隨之放開。
    const failPlayingEntry = (entry, code, detail) => {
        entry.loaded = false;
        entry.failed = true;
        errorCode = code;
        seekPending = false;
        revokeEntry(entry);
        if (next) {
            retire(next);
            next = null;
        }
        if (proc) void runCommand(proc, ['stop']);
        logWarn(`[HiFi] ${entry.trackKey} stopped with an error (${code}): ${sanitizeDetail(detail)}`);
        callListener(onError, { code, trackKey: entry.trackKey, detail: sanitizeDetail(detail), fatal: true }, 'error');
        armIdleTimer();
        scheduleState();
    };

    // mpv 讀到截斷的流（來源橋斷了連線，ffmpeg 重連幾次後放棄）只會報放完：橋記著這個源的錯，
    // 位置又明顯沒到時長（或時長不知道），就是源中途斷了。返回橋記的碼，正常放完時為 null。
    const sourceBrokeEarly = entry => {
        const code = entry.token ? bridge.getSourceError(entry.token) : null;
        if (!code) return null;
        if (mpv.duration !== null && position() >= mpv.duration - END_TOLERANCE_SEC) return null;
        return code;
    };

    const handleEndFile = message => {
        const id = message.playlist_entry_id;
        const retiredEntry = retiredById(id);
        if (retiredEntry) {
            retired.delete(retiredEntry);
            revokeEntry(retiredEntry);
            return;
        }
        const entry = entryById(id);
        if (!entry) return;
        if (message.reason === 'redirect' && pending?.entry === entry) {
            failAttempt(pending, 'FORMAT_UNSUPPORTED', 'redirect', { stopPlayback: true });
            return;
        }
        if (message.reason === 'eof') {
            // 後面排著預載項時 keep-open 不起作用，放完的那一首報 end-file eof 而不是 eof-reached。
            if (entry !== current || !entry.loaded || entry.failed) return;
            const code = sourceBrokeEarly(entry);
            if (code) {
                failPlayingEntry(entry, code, 'source ended early');
                return;
            }
            // 沒有預載項卻報了 eof：clearNext 正在撤的那一項沒來得及刪掉，mpv 已經接上了它（隨後被刪掉，mpv 停下）。
            // 當前這首就是放完了，按 ended 報，渲染端照常換下一首；不然狀態會一直停在“在放”。
            if (!next) {
                entry.movedPast = true;
                logInfo(`[HiFi] ${entry.trackKey} reached the end while its queued song was being removed`);
                scheduleState();
            }
            return;
        }
        if (message.reason !== 'error') return;
        const sourceError = entry.token ? bridge.getSourceError(entry.token) : null;
        const code = classifyEndFile({ reason: message.reason, fileError: message.file_error }, recentLogs, sourceError);
        const detail = typeof message.file_error === 'string' ? message.file_error : 'error';
        if (pending?.entry === entry) {
            failAttempt(pending, code, detail);
            return;
        }
        if (entry === next) {
            logWarn(`[HiFi] queued ${entry.trackKey} failed before it started (${code})`);
            revokeEntry(entry);
            next = null;
            scheduleState();
            return;
        }
        if (entry.failed) return;
        failPlayingEntry(entry, code, detail);
    };

    const handleEvent = (record, message) => {
        if (!owns(record)) return;
        switch (message.event) {
        case 'log-message':
            noteLog(message);
            break;
        case 'start-file': {
            startedEntryId = typeof message.playlist_entry_id === 'number' ? message.playlist_entry_id : null;
            const entry = entryById(startedEntryId);
            if (entry) startEntry(entry);
            break;
        }
        case 'end-file':
            handleEndFile(message);
            break;
        case 'file-loaded':
            if (current?.started && current.mpvId === startedEntryId) refreshTrack(record, current);
            break;
        case 'playback-restart':
            if (current?.started && current.mpvId === startedEntryId) {
                forcedClockReason = current.restarted ? 'seek' : 'load';
                current.restarted = true;
                if (seekPending) {
                    // 我們發的跳轉落定了：立刻推一次讓時鐘接著走（跳轉時推的那次是停著的）。
                    seekPending = false;
                    forcedClockReason = null;
                    pushClock(isClockPaused() ? 'seek' : 'resume');
                }
                refreshFormat(record, current);
            }
            break;
        case 'idle':
            scheduleState();
            break;
        default:
            break;
        }
    };

    // keep-open 停在了當前項的末尾（mpv.eofReached 已經置上）。
    const noteEofReached = () => {
        seekPending = false;
        // 排著預載項時 keep-open 本不會停在末尾：說明 append 晚於 EOF 才到 mpv，它接上時會停在暫停裡。
        if (next && !next.started) next.queuedAfterEof = true;
        if (!current?.loaded || current.failed) return;
        const code = sourceBrokeEarly(current);
        if (code) {
            failPlayingEntry(current, code, 'source ended early');
            return;
        }
        if (!next) logInfo(`[HiFi] ${current.trackKey} reached the end`);
    };

    /**
     * mpv 停回了暫停：可能是 keep-open 停在了末尾。暫停著載入到末尾再放開時 mpv 馬上又停下，卻不推 eof-reached，
     * 狀態會一直是“暫停”。問它一次，真到了頭就按放完報，渲染端照常換下一首或停下。
     */
    const checkPausedAtEnd = record => {
        const entry = current;
        if (!entry?.loaded || entry.failed || next || mpv.eofReached || !isOnCurrentEntry()) return;
        const seeksBefore = seekRequests;
        void getProperty(record, 'eof-reached').then(value => {
            if (value !== true || proc !== record || current !== entry || entry.failed || next) return;
            if (mpv.eofReached || !mpv.paused || seekRequests !== seeksBefore) return;
            mpv.eofReached = true;
            noteEofReached();
            scheduleState();
        });
    };

    const handlePropertyChange = (record, name, value) => {
        if (!owns(record)) return;
        switch (name) {
        case 'time-pos':
            noteTimePos(value);
            return;
        case 'pause': {
            const paused = value === true;
            if (paused === mpv.paused) return;
            mpv.paused = paused;
            if (current?.started) pushClock(paused ? 'pause' : 'resume');
            if (paused) checkPausedAtEnd(record);
            break;
        }
        case 'paused-for-cache': {
            // 快取見底只停時鐘，不算暫停（像 <audio> 的 waiting，paused 不變），狀態裡也不體現。
            const buffering = value === true;
            if (buffering === mpv.pausedForCache) return;
            mpv.pausedForCache = buffering;
            if (current?.started) pushClock('tick');
            return;
        }
        case 'duration':
            // 正被撤下的預載項（mpv 已經接上了它）的時長不歸當前項。
            if (current?.movedPast && !isOnCurrentEntry()) return;
            mpv.duration = numberOrNull(value);
            break;
        case 'eof-reached':
            mpv.eofReached = value === true;
            if (mpv.eofReached) noteEofReached();
            break;
        case 'audio-params':
            mpv.audioParams = toAudioParams(value);
            break;
        case 'audio-out-params':
            mpv.audioOutParams = toAudioParams(value);
            // 開了新的輸出（換了格式或裝置），說明這一項的聲音出來了。
            if (mpv.audioOutParams && pending?.entry.started && pending.entry === current) resolveAttempt(pending);
            break;
        case 'current-ao':
            mpv.currentAo = stringOrNull(value);
            break;
        case 'audio-device':
            mpv.audioDevice = stringOrNull(value);
            break;
        case 'volume':
            mpv.volume = numberOrNull(value);
            break;
        case 'loop-file':
            mpv.loopFile = isLoopFileOn(value);
            break;
        case 'playlist-pos':
            mpv.playlistPos = numberOrNull(value) ?? -1;
            return;
        case 'playlist-count':
            mpv.playlistCount = numberOrNull(value) ?? 0;
            return;
        default:
            return;
        }
        scheduleState();
    };

    const handleExit = (record, code, signal) => {
        record.exited = true;
        if (record.killTimer !== null) {
            clearTimeoutFn(record.killTimer);
            record.killTimer = null;
        }
        dying.delete(record);
        for (const resolve of record.exitWaiters.splice(0)) resolve();
        if (record === launching) {
            record.failStartup(createHifiError('MPV_SPAWN_FAILED', `exited during startup (code ${code}, signal ${signal})`));
            return;
        }
        if (record !== proc || record.intentional) {
            closeClient(record);
            return;
        }
        handleCrash(record, 'MPV_CRASHED', `exit code ${code}, signal ${signal}`);
    };

    // 拉起一個 mpv 並連好 IPC：Unix 走 spawn 出的 socketpair（fd 3，父程序沒了 mpv 也跟著退），Windows 走隨機命名管道。
    const spawnProcess = async () => {
        const runtime = await resolveRuntime();
        // 檢測途中會話被收掉了（退出時的 killSync）：不再拉起。
        if (disposed) throw createHifiError('LOAD_FAILED', 'stopped');
        if (!runtime || typeof runtime.path !== 'string' || runtime.path === '') throw createHifiError('MPV_NOT_FOUND');
        const spawnConfig = { ...config };
        const pipePath = isWindows ? buildPipeName(randomBytes(16).toString('hex')) : null;
        const args = buildMpvArgs({
            platform,
            ipc: isWindows ? { kind: 'pipe', path: pipePath } : { kind: 'fd' },
            exclusive: spawnConfig.exclusive,
            dsdMode: spawnConfig.dsdMode,
            ao,
        });
        let child;
        try {
            child = spawnFn(runtime.path, args, {
                stdio: isWindows ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'pipe', 'pipe', 'pipe'],
                windowsHide: true,
            });
        } catch (error) {
            logWarn('[HiFi] mpv spawn threw', error);
            throw createHifiError('MPV_SPAWN_FAILED', error);
        }
        const record = {
            child,
            client: null,
            exited: false,
            killSent: false,
            intentional: false,
            stderrTail: '',
            killTimer: null,
            exitWaiters: [],
            nextEntryId: 1,
            /** 這個 mpv 列出的裝置名（加上主程序補的 hw:）；還沒讀過時為 null。 */
            deviceNames: null,
            abort: new AbortController(),
            failStartup: () => {},
        };
        const startupFailed = new Promise((_resolve, reject) => {
            record.failStartup = error => {
                record.abort.abort();
                reject(error);
            };
        });
        startupFailed.catch(() => {});
        launching = record;
        child.on('error', error => {
            logWarn('[HiFi] mpv process error', error);
            if (record === launching) record.failStartup(createHifiError('MPV_SPAWN_FAILED', error));
        });
        child.on('exit', (code, signal) => handleExit(record, code, signal));
        child.stdout?.on('data', () => {});
        child.stderr?.on('data', chunk => {
            record.stderrTail = `${record.stderrTail}${chunk}`.slice(-STDERR_TAIL_CHARS);
        });

        try {
            const socket = isWindows
                ? await Promise.race([connectPipe(pipePath, { signal: record.abort.signal }), startupFailed])
                : child.stdio?.[3];
            if (!socket) throw createHifiError('MPV_SPAWN_FAILED', 'mpv has no ipc socket');
            const client = createIpcClient({ socket, setTimeoutFn, clearTimeoutFn, logWarn });
            record.client = client;
            client.onEvent(message => handleEvent(record, message));
            for (const name of OBSERVED_PROPERTIES) {
                client.onPropertyChange(name, value => handlePropertyChange(record, name, value));
            }
            client.onClose(info => {
                if (info?.intentional || record.intentional) return;
                if (record === launching) {
                    record.failStartup(createHifiError('MPV_SPAWN_FAILED', info?.error || 'ipc closed during startup'));
                    return;
                }
                handleCrash(record, 'MPV_CRASHED', info?.error || 'ipc closed');
            });
            await Promise.race([
                Promise.all([
                    client.command(['request_log_messages', 'warn']),
                    ...OBSERVED_PROPERTIES.map(name => client.observeProperty(name)),
                ]),
                startupFailed,
            ]);
        } catch (error) {
            if (launching === record) launching = null;
            void retireProcess(record, { graceful: false });
            // 是 dispose / killSync 在啟動途中把它收掉的：不算 mpv 起不來，也不計進熔斷。
            if (disposed) throw createHifiError('LOAD_FAILED', 'stopped');
            logWarn('[HiFi] mpv did not start', error);
            throw createHifiError('MPV_SPAWN_FAILED', detailOf(error) ?? error?.code);
        }
        // 啟動期間被 dispose / killSync 收掉了：不算 mpv 的錯。
        if (disposed || launching !== record) {
            if (launching === record) launching = null;
            void retireProcess(record, { graceful: false });
            throw createHifiError('LOAD_FAILED', 'stopped');
        }
        launching = null;
        proc = record;
        applied = {
            // 啟動引數裡的裝置總是 auto，設定裡的裝置核對過裝置表才換過去。
            requestedDevice: 'auto',
            audioDevice: 'auto',
            exclusive: effectiveExclusive(platform, spawnConfig.exclusive),
            spdif: spdifFor(spawnConfig),
            volume: 100,
            // 啟動引數裡沒有 --mute：mpv 起來時不靜音。
            mute: false,
        };
        logInfo(`[HiFi] ${runtime.version ? `mpv ${runtime.version}` : 'mpv'} started (pid ${child.pid ?? '?'})`);
        // 設定裡的裝置、啟動期間又變了的設定、軟體音量和靜音：補發和啟動引數不同的那幾項。等它們發完才交出程序，
        // 這些都在任何 loadfile 之前到 mpv（裝置要先讀一遍裝置表）。
        await applyConfig(record);
        return record;
    };

    const ensureProcess = () => {
        // 拉起中先等它：proc 在補發設定（裝置要讀裝置表）之前就有了，這時直接拿 proc 的 loadfile 會趕在裝置之前到 mpv。
        if (starting) return starting;
        if (proc) return Promise.resolve(proc);
        starting = spawnProcess().then(
            record => {
                starting = null;
                // 拉起期間載入被 stop 收掉了：沒人用它，照常計空閒。
                armIdleTimer();
                scheduleState();
                return record;
            },
            error => {
                starting = null;
                if (toHifiErrorCode(error) === 'MPV_SPAWN_FAILED') noteCrash();
                scheduleState();
                throw error;
            },
        );
        scheduleState();
        return starting;
    };

    const createEntry = (request, ownerId) => ({
        trackKey: request.trackKey,
        songKey: request.songKey,
        sourceKind: request.source.kind,
        localSourceKey: request.source.kind === 'local' ? request.source.sourceKey : null,
        startSec: typeof request.startSec === 'number' && request.startSec > 0 ? request.startSec : 0,
        ownerId,
        token: null,
        mpvId: null,
        started: false,
        restarted: false,
        loaded: false,
        failed: false,
        seekAfterLoad: null,
        /** 預載項的 append 晚於上一首的 EOF 才到 mpv。 */
        queuedAfterEof: false,
        /** 放完以後 mpv 接上了正被撤下的預載項：這一項算放完了（ended）。 */
        movedPast: false,
    });

    // 在來源橋上登記，拿到給 mpv 的 127.0.0.1 地址；Navidrome 帶憑據的地址只留在橋裡。
    const registerSource = (entry, source) => {
        const registered = source.kind === 'local'
            ? bridge.registerLocal({
                sourceKey: source.sourceKey,
                size: source.size,
                mimeType: source.mimeType,
                fileName: source.fileName,
                ownerId: entry.ownerId,
            })
            : bridge.registerRemote({ url: source.url, fileName: source.fileName });
        entry.token = registered.token;
        return registered.url;
    };

    // mpv 的 playlist_entry_id 從 1 起逐個分配；發 loadfile 時就記下預計的 id，start-file 可能比回覆先到。
    const sendLoadfile = async (record, entry, url, mode, startSec) => {
        entry.mpvId = record.nextEntryId;
        record.nextEntryId += 1;
        const reply = await send(record, buildLoadfileCommand(url, mode, { startSec }));
        const actualId = reply && typeof reply.playlist_entry_id === 'number' ? reply.playlist_entry_id : null;
        if (actualId !== null && actualId !== entry.mpvId) {
            logWarn(`[HiFi] mpv gave entry id ${actualId}, expected ${entry.mpvId}`);
            entry.mpvId = actualId;
            record.nextEntryId = actualId + 1;
        }
    };

    const runLoad = async (attempt, request) => {
        const record = await ensureProcess();
        await recheckFallenBackDevice(record);
        if (pending !== attempt) return;
        await bridge.start();
        if (pending !== attempt || proc !== record) return;
        const url = registerSource(attempt.entry, request.source);
        await send(record, ['set_property', 'pause', request.paused === true]);
        // 用會話眼下的值，不用請求裡的：load() 已經當場記下請求的值，拉起 mpv 期間 setLoopFile 改過的以後者為準。
        await send(record, ['set_property', 'loop-file', loopFile ? 'inf' : 'no']);
        if (pending !== attempt || proc !== record) return;
        await sendLoadfile(record, attempt.entry, url, 'replace', attempt.entry.startSec);
    };

    /** 用 loadfile replace 載入一首；聲音輸出真的開起來（audio-out-params 非空）才算成功。 */
    const load = (request, { ownerId = null } = {}) => {
        // 會話已收掉（dispose，或退出時的 killSync）：和被 stop 收掉的載入同樣回 'stopped'，渲染端不當成失敗。
        if (disposed) return Promise.resolve({ ok: false, errorCode: 'LOAD_FAILED', detail: 'stopped' });
        if (circuitOpen) return Promise.resolve({ ok: false, errorCode: 'CIRCUIT_OPEN' });
        if (!request || !request.source || (request.source.kind !== 'local' && request.source.kind !== 'navidrome')) {
            return Promise.resolve({ ok: false, errorCode: 'INVALID_REQUEST' });
        }
        const entry = createEntry(request, ownerId);
        const previousAttempt = pending;
        const attempt = { entry, settle: null, timer: null, done: false };
        const result = new Promise(resolve => {
            attempt.settle = resolve;
        });
        clearIdleTimer();
        // replace 會清掉整個播放列表：當前項和預載項都退下。
        if (current && current !== previousAttempt?.entry) retire(current);
        if (next) {
            retire(next);
            next = null;
        }
        pending = attempt;
        current = entry;
        // 當場記下：之後（mpv 還在拉起時）的 setLoopFile 能蓋過它，runLoad 發的是那時的值。
        loopFile = request.loopFile === true;
        errorCode = null;
        recentLogs = [];
        track = null;
        mpv = { ...mpv, ...createFileProps(), paused: request.paused === true };
        forcedClockReason = null;
        seekPending = false;
        if (previousAttempt) failAttempt(previousAttempt, 'LOAD_FAILED', 'superseded');
        attempt.timer = setTimeoutFn(() => {
            failAttempt(attempt, 'LOAD_FAILED', 'timeout', { stopPlayback: true });
        }, loadTimeoutMs);
        pushClock('load');
        scheduleState();
        runLoad(attempt, request).catch(error => {
            failAttempt(attempt, toHifiErrorCode(error, 'LOAD_FAILED'), detailOf(error));
        });
        return result;
    };

    // 先按目標位置推一次停著的時鐘（mpv 還在找位置、沒出聲），跳完的 playback-restart 時再推一次讓它接著走。
    // seek 命令失敗就等不到 playback-restart：當場放開時鐘。
    const seekTo = async (record, target) => {
        seekRequests += 1;
        mpv.timePos = target;
        mpv.timePosAt = now();
        mpv.eofReached = false;
        seekPending = true;
        // 上一次 playback-restart 留下的“下一個 time-pos 立刻推”作廢：這次跳轉自己會推。
        forcedClockReason = null;
        pushClock('seek');
        try {
            await send(record, ['seek', target, 'absolute']);
        } catch (error) {
            logWarn(`[HiFi] mpv seek ${target} failed`, error);
            if (seekPending && proc === record) {
                seekPending = false;
                pushClock('seek');
            }
        }
    };

    /**
     * 當前項是不是停在了末尾。快取的 eof-reached 靠不住：暫停著載入到末尾（恢復出來的位置等於時長）時 mpv 不推它，
     * 所以先看位置有沒有到時長，再當場問 mpv。
     */
    const isStoppedAtEnd = async record => {
        if (mpv.eofReached) return true;
        if (mpv.timePos !== null && mpv.duration !== null && mpv.timePos >= mpv.duration - AT_END_TOLERANCE_SEC) return true;
        return (await getProperty(record, 'eof-reached')) === true;
    };

    const play = async () => {
        const record = proc;
        const entry = current;
        if (!record || !entry || entry.failed) return;
        const pausesBefore = pauseRequests;
        const seeksBefore = seekRequests;
        // 問 mpv 的途中按了暫停、換了曲或換了程序：這次播放作廢，不把後來的暫停蓋掉。
        const stale = () => proc !== record || current !== entry || pauseRequests !== pausesBefore;
        // keep-open 停在了末尾：像 <audio> 那樣從頭再放。問 mpv 的途中跳轉過的，就按那次跳轉的位置放。
        if (entry.loaded && !next && isOnCurrentEntry() && await isStoppedAtEnd(record)) {
            if (stale()) return;
            if (!next && seekRequests === seeksBefore) await seekTo(record, 0);
        }
        if (stale()) return;
        await runCommand(record, ['set_property', 'pause', false]);
    };

    const pause = async () => {
        const record = proc;
        if (!record || !current || current.failed) return;
        pauseRequests += 1;
        await runCommand(record, ['set_property', 'pause', true]);
    };

    const seek = async positionSec => {
        if (typeof positionSec !== 'number' || !Number.isFinite(positionSec)) return;
        const target = Math.max(0, positionSec);
        const record = proc;
        if (!record || !current || current.failed) return;
        if (!current.loaded) {
            current.seekAfterLoad = target;
            return;
        }
        await seekTo(record, target);
    };

    const setLoopFile = async loop => {
        loopFile = loop === true;
        if (proc) await runCommand(proc, ['set_property', 'loop-file', loopFile ? 'inf' : 'no']);
        scheduleState();
    };

    // 按 id 在 mpv 的播放列表裡找到預載項再刪；它要是已經開始播了就不動。
    const removeQueuedEntry = async (record, entry) => {
        if (entry.mpvId === null) return;
        const playlist = await getProperty(record, 'playlist');
        if (!Array.isArray(playlist) || proc !== record || current === entry || pending) return;
        const index = playlist.findIndex(item => item && item.id === entry.mpvId);
        if (index === -1 || playlist[index].current || playlist[index].playing) return;
        await runCommand(record, ['playlist-remove', index]);
    };

    /**
     * 用 loadfile append 預載下一首，接在當前這首後面無縫播放。當前沒在放、或已經放到末尾時返回 false：
     * keep-open 停在末尾時已經把 pause 置上，這時再 append，mpv 會接上下一首卻停在暫停裡，渲染端該走普通載入。
     */
    const preloadNext = async (request, { ownerId = null } = {}) => {
        if (disposed || circuitOpen || !proc || pending || !current?.loaded || isAtEnd()) return false;
        if (!request || !request.source || (request.source.kind !== 'local' && request.source.kind !== 'navidrome')) return false;
        const record = proc;
        const base = current;
        const pausesBefore = pauseRequests;
        const entry = createEntry({ ...request, startSec: 0 }, ownerId);
        try {
            await bridge.start();
        } catch (error) {
            logWarn('[HiFi] bridge did not start for the queued song', error);
            return false;
        }
        if (proc !== record || current !== base || pending || !current.loaded || isAtEnd()) return false;
        let url;
        try {
            url = registerSource(entry, request.source);
        } catch (error) {
            logWarn('[HiFi] could not register the queued song', error);
            return false;
        }
        clearIdleTimer();
        const previousNext = next;
        next = entry;
        if (previousNext) {
            retire(previousNext);
            void removeQueuedEntry(record, previousNext);
        }
        scheduleState();
        try {
            await sendLoadfile(record, entry, url, 'append', 0);
        } catch (error) {
            logWarn(`[HiFi] could not queue ${entry.trackKey}`, error);
            if (next === entry) next = null;
            revokeEntry(entry);
            scheduleState();
            return false;
        }
        // append 在途時當前這首放到了頭：keep-open 加的暫停會帶到接上的這一首，沒人按過暫停就放開。
        if (entry.queuedAfterEof && pauseRequests === pausesBefore && proc === record && (next === entry || current === entry)) {
            logInfo(`[HiFi] ${entry.trackKey} was queued after the end of the previous song, resuming`);
            await runCommand(record, ['set_property', 'pause', false]);
        }
        return next === entry || current === entry;
    };

    const clearNext = async () => {
        const entry = next;
        if (!entry) return;
        next = null;
        retire(entry);
        scheduleState();
        if (proc) await removeQueuedEntry(proc, entry);
        if (retired.has(entry)) {
            retired.delete(entry);
            revokeEntry(entry);
        }
    };

    /** 停下並讓 mpv 關掉音訊輸出（獨佔的裝置立刻還給系統），程序留著，空閒一段時間後再退出。 */
    const stop = async () => {
        settleQuietly(pending);
        const record = proc;
        const stopped = record ? runCommand(record, ['stop']) : Promise.resolve();
        revokeAllEntries();
        current = null;
        next = null;
        errorCode = null;
        track = null;
        mpv = { ...mpv, ...createFileProps() };
        forcedClockReason = null;
        seekPending = false;
        clearClockTimer();
        scheduleState();
        await stopped;
        armIdleTimer();
    };

    // mpv 的裝置表，Linux 上補上 hw: 直連裝置；名字記在這個程序上，配置裝置時只認表裡有的。
    const fetchDevices = async record => {
        const list = await send(record, ['get_property', 'audio-device-list']);
        const devices = Array.isArray(list) ? list.map(item => toDevice(platform, item)).filter(Boolean) : [];
        // mpv 的 ALSA 裝置表把 hw: 都濾掉了（只留 plughw、dmix 這些），可 --audio-device=alsa/hw:... 照樣開得了。
        const merged = platform === 'linux' ? mergeAlsaHwDevices(devices, await readAlsaHwDevices()) : devices;
        record.deviceNames = new Set(merged.map(device => device.name));
        record.deviceListReadAt = now();
        return merged;
    };

    /**
     * 設定裡的裝置交不交給 mpv：只認 'auto' 和這個 mpv 自己列出的（加上主程序補的 hw:）裝置，表裡沒有先重讀一次，
     * 還沒有就留在 auto。渲染端給的別的名字一律不發：ALSA 會把 file:|… 這樣的裝置名當成命令執行。
     */
    const resolveDevice = async (record, name) => {
        if (name === 'auto') return 'auto';
        if (record.deviceNames?.has(name)) return name;
        try {
            await fetchDevices(record);
        } catch (error) {
            logWarn('[HiFi] could not read the device list', error);
        }
        if (record.deviceNames?.has(name)) return name;
        logWarn(`[HiFi] ignoring an audio device that is not in the device list: ${JSON.stringify(name)}`);
        return 'auto';
    };

    // 執行中的 mpv 和設定對不上的項逐個 set_property；只發變了的，audio-device / audio-exclusive / audio-spdif 一改 mpv 就重開輸出。
    // 設定裡的裝置換了才核對裝置表（之後的音量、靜音不再重讀）；核對期間又換了裝置或換了程序，交給後來的那次。
    // 靜音不看軟體音量開沒開（應用裡靜音了就得沒聲）；沒靜音時 mute 關著，樣本照舊原樣出去。
    const applyConfig = async record => {
        const requestedDevice = config.audioDevice;
        let audioDevice = applied.audioDevice;
        if (requestedDevice !== applied.requestedDevice) {
            applied.requestedDevice = requestedDevice;
            audioDevice = await resolveDevice(record, requestedDevice);
            if (proc !== record || applied.requestedDevice !== requestedDevice) return;
        }
        const target = {
            requestedDevice,
            audioDevice,
            exclusive: effectiveExclusive(platform, config.exclusive),
            spdif: spdifFor(config),
            volume: volumeFor(config),
            mute: config.muted,
        };
        const commands = [];
        if (target.audioDevice !== applied.audioDevice) commands.push(['set_property', 'audio-device', target.audioDevice]);
        if (target.exclusive !== applied.exclusive) commands.push(['set_property', 'audio-exclusive', target.exclusive]);
        if (target.spdif !== applied.spdif) commands.push(['set_property', 'audio-spdif', target.spdif]);
        if (target.volume !== applied.volume) commands.push(['set_property', 'volume', target.volume]);
        if (target.mute !== applied.mute) commands.push(['set_property', 'mute', target.mute]);
        applied = target;
        await Promise.all(commands.map(command => runCommand(record, command)));
    };

    // 設定裡的裝置當時不在裝置表裡（比如 DAC 還沒插上）、留在了 auto：載入前再核對一次，插上了就換過去。
    // 剛讀過裝置表（拉起時、設定剛改過）就不再讀。
    const recheckFallenBackDevice = async record => {
        if (proc !== record || applied.requestedDevice === 'auto' || applied.audioDevice !== 'auto') return;
        if (record.deviceListReadAt !== undefined && now() - record.deviceListReadAt < DEVICE_RECHECK_MS) return;
        applied = { ...applied, requestedDevice: 'auto' };
        await applyConfig(record);
    };

    const configure = async nextConfig => {
        config = normalizeConfig(nextConfig, config);
        scheduleState();
        if (proc) await applyConfig(proc);
    };

    // Linux：從 /proc/asound 讀出能放音的 hw: 裝置；讀不到（沒有音效卡、容器裡）就沒有，只用 mpv 自己列的。
    const readAlsaHwDevices = async () => {
        try {
            const [cardsText, pcmText] = await Promise.all([readFileFn(ALSA_CARDS_PATH), readFileFn(ALSA_PCM_PATH)]);
            return listAlsaHwDevices(cardsText, pcmText);
        } catch (error) {
            logWarn('[HiFi] could not read the ALSA devices, listing only what mpv lists', error);
            return [];
        }
    };

    const listDevices = async () => {
        if (disposed || circuitOpen) return [];
        const record = await ensureProcess();
        try {
            return await fetchDevices(record);
        } finally {
            armIdleTimer();
        }
    };

    const getSnapshot = () => buildState();

    /** 慢慢退：請 mpv 自己 quit，2 秒不走再殺。 */
    const dispose = async () => {
        if (disposed) return;
        disposed = true;
        clearIdleTimer();
        clearClockTimer();
        settleQuietly(pending);
        revokeAllEntries();
        current = null;
        next = null;
        const records = [proc, launching].filter(Boolean);
        await Promise.all(records.map(record => retireProcess(record, { graceful: true })));
    };

    /**
     * app.exit 之類馬上就走的路徑：同步殺掉所有 mpv，不等也不推狀態。會話從此收掉：之後的 load / listDevices /
     * preloadNext 不再拉起 mpv，正在檢測或連 IPC 的那次拉起一落地就被殺掉。
     */
    const killSync = () => {
        disposed = true;
        clearIdleTimer();
        clearClockTimer();
        // 還在連 IPC 的那個：讓它的啟動立刻失敗（Windows 上不再等管道），catch 裡按 'stopped' 收尾。
        launching?.failStartup(createHifiError('LOAD_FAILED', 'stopped'));
        for (const record of [proc, launching, ...dying]) {
            if (!record) continue;
            record.intentional = true;
            if (record.killTimer !== null) {
                clearTimeoutFn(record.killTimer);
                record.killTimer = null;
            }
            killChild(record);
            closeClient(record);
        }
        proc = null;
        launching = null;
        dying.clear();
        settleQuietly(pending);
    };

    return {
        configure,
        listDevices,
        load,
        play,
        pause,
        seek,
        stop,
        setLoopFile,
        preloadNext,
        clearNext,
        getSnapshot,
        dispose,
        killSync,
    };
};

module.exports = {
    OBSERVED_PROPERTIES,
    toAudioParams,
    toTrackInfo,
    toDevice,
    parseAlsaCards,
    parseAlsaPlaybackPcms,
    listAlsaHwDevices,
    mergeAlsaHwDevices,
    createMpvSession,
};
