'use strict';

const { StringDecoder } = require('string_decoder');
const { createHifiError, sanitizeDetail } = require('./hifiErrors.cjs');

// mpv JSON IPC 的客戶端：在一條雙工連線上一行一個 JSON 收發，按 request_id 配對回覆，按 observe id 分發屬性變化。

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
const MALFORMED_LINE_LOG_CHARS = 120;

/** 一行 mpv 輸出解析成物件；空行、壞 JSON、不是物件的值都返回 null。 */
const parseMpvLine = line => {
    if (typeof line !== 'string') return null;
    const trimmed = line.trim();
    if (trimmed === '') return null;
    try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
};

// JSON.stringify 會把字串裡的換行轉義，引數裡的換行拆不開這一行。
const encodeMpvCommand = (args, requestId) => `${JSON.stringify({ command: args, request_id: requestId })}\n`;

const createMpvIpcClient = ({
    socket,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    logWarn = (...args) => console.warn(...args),
} = {}) => {
    if (!socket || typeof socket.write !== 'function' || typeof socket.on !== 'function') {
        throw new TypeError('HiFi mpv IPC client needs a duplex socket');
    }

    const decoder = new StringDecoder('utf8');
    const pending = new Map();
    const observedNames = new Map();
    const observeRequests = new Map();
    const eventListeners = new Set();
    const propertyListeners = new Map();
    const closeListeners = new Set();
    let buffered = '';
    let nextRequestId = 1;
    let nextObserveId = 1;
    let closed = false;
    let closeInfo = null;

    const callListener = (listener, ...args) => {
        try {
            listener(...args);
        } catch (error) {
            logWarn('[HiFi] ipc listener threw', error);
        }
    };

    const settle = (requestId, error, data) => {
        const entry = pending.get(requestId);
        if (!entry) return;
        pending.delete(requestId);
        clearTimeoutFn(entry.timer);
        if (error) entry.reject(error);
        else entry.resolve(data);
    };

    // 連線斷了（mpv 退出、出錯或我們自己關）：所有還在等的請求按 MPV_CRASHED 拒掉，onClose 只觸發一次。
    const markClosed = (error, intentional) => {
        if (closed) return;
        closed = true;
        closeInfo = { intentional, error: error || null };
        const detail = intentional ? 'ipc closed' : error || 'ipc connection lost';
        for (const requestId of [...pending.keys()]) {
            settle(requestId, createHifiError('MPV_CRASHED', detail));
        }
        const listeners = [...closeListeners];
        closeListeners.clear();
        for (const listener of listeners) callListener(listener, closeInfo);
        eventListeners.clear();
        propertyListeners.clear();
    };

    const handleReply = message => {
        const entry = pending.get(message.request_id);
        if (!entry) return;
        if (message.error === 'success') {
            settle(message.request_id, null, message.data);
            return;
        }
        const mpvError = typeof message.error === 'string' ? message.error : 'unknown';
        const error = new Error(`mpv ${entry.name} failed: ${mpvError}`);
        error.mpvError = mpvError;
        settle(message.request_id, error);
    };

    const handleEvent = message => {
        for (const listener of [...eventListeners]) callListener(listener, message);
        if (message.event !== 'property-change') return;
        const name = observedNames.get(message.id);
        const listeners = name === undefined ? null : propertyListeners.get(name);
        if (!listeners) return;
        for (const listener of [...listeners]) callListener(listener, message.data);
    };

    const handleLine = line => {
        if (line.trim() === '') return;
        const message = parseMpvLine(line);
        if (!message) {
            logWarn('[HiFi] ipc ignored a malformed line', sanitizeDetail(line).slice(0, MALFORMED_LINE_LOG_CHARS));
            return;
        }
        if (typeof message.event === 'string') handleEvent(message);
        else if (typeof message.request_id === 'number') handleReply(message);
    };

    const consume = text => {
        buffered += text;
        let newlineIndex = buffered.indexOf('\n');
        while (newlineIndex !== -1 && !closed) {
            const line = buffered.slice(0, newlineIndex);
            buffered = buffered.slice(newlineIndex + 1);
            handleLine(line);
            newlineIndex = buffered.indexOf('\n');
        }
    };

    socket.on('data', chunk => {
        if (closed) return;
        consume(typeof chunk === 'string' ? chunk : decoder.write(chunk));
    });
    socket.on('end', () => {
        if (closed) return;
        // mpv 總以換行收尾；萬一最後一行沒有換行，也先把它處理掉再判連線已斷。
        consume(`${decoder.end()}\n`);
        markClosed(null, false);
    });
    socket.on('close', () => markClosed(null, false));
    // 'error' 的監聽一直掛著：關掉之後遲到的 EPIPE 也不能變成未捕獲的異常。
    socket.on('error', error => {
        if (closed) return;
        logWarn('[HiFi] ipc socket error', error);
        markClosed(error, false);
    });

    /** 發一條命令，回覆 success 時得到 data；mpv 報錯時 Error 的 `.mpvError` 是它的原文。 */
    const command = args => {
        if (closed) return Promise.reject(createHifiError('MPV_CRASHED', 'ipc closed'));
        if (!Array.isArray(args) || args.length === 0) {
            return Promise.reject(new TypeError('mpv command must be a non-empty array'));
        }
        const requestId = nextRequestId++;
        const name = String(args[0]);
        return new Promise((resolve, reject) => {
            const timer = setTimeoutFn(() => {
                if (!pending.has(requestId)) return;
                logWarn(`[HiFi] ipc ${name} timed out after ${requestTimeoutMs} ms`);
                settle(requestId, createHifiError('IPC_TIMEOUT', name));
            }, requestTimeoutMs);
            pending.set(requestId, { resolve, reject, timer, name });
            try {
                socket.write(encodeMpvCommand(args, requestId), error => {
                    if (error) settle(requestId, createHifiError('MPV_CRASHED', error));
                });
            } catch (error) {
                settle(requestId, createHifiError('MPV_CRASHED', error));
            }
        });
    };

    /** 訂閱一個屬性，得到這次分配的 observe id；同名屬性只訂閱一次，再調返回同一個 id。 */
    const observeProperty = name => {
        if (typeof name !== 'string' || name === '') {
            return Promise.reject(new TypeError('mpv property name must be a non-empty string'));
        }
        const existing = observeRequests.get(name);
        if (existing) return existing;
        const observeId = nextObserveId++;
        // 先登記 id 再發命令：mpv 訂閱後馬上推一次當前值，可能早於回覆到達。
        observedNames.set(observeId, name);
        const request = command(['observe_property', observeId, name]).then(
            () => observeId,
            error => {
                observedNames.delete(observeId);
                observeRequests.delete(name);
                throw error;
            },
        );
        observeRequests.set(name, request);
        return request;
    };

    const onEvent = listener => {
        if (closed) return () => {};
        eventListeners.add(listener);
        return () => eventListeners.delete(listener);
    };

    /** 屬性變化的回撥；mpv 沒帶 data（屬性暫不可用）時收到 undefined。 */
    const onPropertyChange = (name, listener) => {
        if (closed) return () => {};
        let listeners = propertyListeners.get(name);
        if (!listeners) {
            listeners = new Set();
            propertyListeners.set(name, listeners);
        }
        listeners.add(listener);
        return () => propertyListeners.get(name)?.delete(listener);
    };

    /** 連線斷開時調一次，引數 { intentional, error }；已經斷開時在下一個微任務裡補調。 */
    const onClose = listener => {
        if (closed) {
            let active = true;
            queueMicrotask(() => {
                if (active) callListener(listener, closeInfo);
            });
            return () => { active = false; };
        }
        closeListeners.add(listener);
        return () => closeListeners.delete(listener);
    };

    // 主動關：先把寫緩衝刷出去再半關（fd 模式下 mpv 讀到 EOF 就退出），刷完再銷燬。
    const close = () => {
        if (closed) return;
        markClosed(null, true);
        try {
            socket.end();
            if (socket.writableFinished) socket.destroy();
            else socket.once('finish', () => socket.destroy());
        } catch (error) {
            logWarn('[HiFi] ipc socket close failed', error);
        }
    };

    return {
        command,
        observeProperty,
        onEvent,
        onPropertyChange,
        onClose,
        close,
        isClosed: () => closed,
    };
};

/** Windows 上連 mpv 的命名管道：mpv 剛啟動時管道還沒建好，按間隔重試直到連上；signal 中止時不再重試。 */
const connectNamedPipe = (pipePath, {
    netModule = require('net'),
    attempts = 50,
    delayMs = 100,
    setTimeoutFn = setTimeout,
    signal = null,
} = {}) => new Promise((resolve, reject) => {
    const maxAttempts = Math.max(1, Math.floor(Number(attempts) || 1));
    let attempt = 0;

    const tryConnect = () => {
        if (signal?.aborted) {
            reject(createHifiError('MPV_SPAWN_FAILED', 'pipe connect aborted'));
            return;
        }
        attempt += 1;
        let socket;
        const retryOrFail = error => {
            if (attempt >= maxAttempts) {
                const failure = createHifiError('MPV_SPAWN_FAILED', error);
                failure.cause = error;
                reject(failure);
                return;
            }
            setTimeoutFn(tryConnect, delayMs);
        };
        try {
            socket = netModule.connect(pipePath);
        } catch (error) {
            retryOrFail(error);
            return;
        }
        const onConnect = () => {
            socket.removeListener('error', onError);
            if (signal?.aborted) {
                socket.destroy();
                reject(createHifiError('MPV_SPAWN_FAILED', 'pipe connect aborted'));
                return;
            }
            resolve(socket);
        };
        const onError = error => {
            socket.removeListener('connect', onConnect);
            socket.destroy();
            retryOrFail(error);
        };
        socket.once('connect', onConnect);
        socket.once('error', onError);
    };

    tryConnect();
});

module.exports = {
    DEFAULT_REQUEST_TIMEOUT_MS,
    parseMpvLine,
    encodeMpvCommand,
    createMpvIpcClient,
    connectNamedPipe,
};
