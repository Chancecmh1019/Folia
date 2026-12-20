'use strict';

const net = require('net');

// sources/qq/main/backendLifecycle.cjs
// 宿主 electron/backendLifecycle.cjs 的一份複製（音源模組不 import 宿主的程式碼），QQ 的內嵌後端用到的那幾樣，兩邊照樣：
// - createBackendStatus：後端狀態的唯一來源，每次變化都交給 broadcast（main 入口經 api.rpc.send 告訴 client）；
// - createStartupRecorder：把一次拉起拆成有名字的步驟，逐步記下耗時、結果與錯誤，同一份記錄既打到日誌，
//   也進診斷報告——「後端起不來」時使用者貼回來的報告裡能直接看到卡在哪一步、錯誤原文是什麼；
// - describeError：錯誤的完整文字（含 Node 錯誤碼與 cause），用於狀態與日誌；
// - waitUntilListening：server.listen() 之後等真正繫結成功，繫結失敗變成 rejection 而不是未處理的 'error' 事件。

const MAX_STARTUP_RUNS = 3;

/** 錯誤的完整描述：message 不含錯誤碼時補上，cause 接在後面。 */
function describeError(error) {
    if (typeof error === 'string') return error.trim() || 'Unknown error';
    if (!(error instanceof Error)) {
        if (error && typeof error === 'object' && typeof error.message === 'string') return error.message;
        return 'Unknown error';
    }
    const code = typeof error.code === 'string' || typeof error.code === 'number' ? String(error.code) : '';
    const message = error.message || error.name || 'Unknown error';
    const head = code && !message.includes(code) ? `${code}: ${message}` : message;
    const cause = error.cause instanceof Error ? describeError(error.cause) : '';
    return cause && !head.includes(cause) ? `${head} (cause: ${cause})` : head;
}

/**
 * 後端狀態：{ status, port, error, updatedAt }。update 合併欄位並廣播；get 返回當前值（同一個物件，直到下次 update）。
 */
function createBackendStatus({ channel, broadcast, now = Date.now, initialStatus = 'starting' }) {
    let status = { status: initialStatus, port: null, error: null, updatedAt: now() };
    return {
        get: () => status,
        update(patch) {
            status = { ...status, ...patch, updatedAt: now() };
            try {
                broadcast(channel, status);
            } catch (error) {
                console.warn(`[Backend] failed to broadcast ${channel}`, error);
            }
            return status;
        },
    };
}

/**
 * 拉起步驟記錄：begin() 開始一輪，step(id, fn) 執行並記錄一步（fn 收到 note(detail) 用來補充這一步的細節），
 * finish(outcome) 結束一輪。保留最近幾輪（重啟後端會產生新的一輪），snapshot() 給診斷報告。
 */
function createStartupRecorder({ name, now = Date.now, logger = console }) {
    const runs = [];
    let current = null;

    const begin = () => {
        current = { startedAt: now(), finishedAt: null, outcome: 'running', steps: [] };
        runs.push(current);
        if (runs.length > MAX_STARTUP_RUNS) runs.shift();
        logger.info(`[${name}] startup begin`);
        return current;
    };

    const step = async (id, fn) => {
        const run = current ?? begin();
        const entry = { id, startedAt: now(), durationMs: null, outcome: 'running', detail: {}, error: null };
        run.steps.push(entry);
        const note = (detail) => {
            Object.assign(entry.detail, detail);
        };
        try {
            const result = await fn(note);
            entry.outcome = 'ok';
            return result;
        } catch (error) {
            entry.outcome = 'failed';
            entry.error = describeError(error);
            throw error;
        } finally {
            entry.durationMs = now() - entry.startedAt;
            const level = entry.outcome === 'failed' ? 'warn' : 'info';
            logger[level](`[${name}] startup step ${id}: ${entry.outcome} (${entry.durationMs}ms)`, {
                ...entry.detail,
                ...(entry.error ? { error: entry.error } : {}),
            });
        }
    };

    const finish = (outcome) => {
        if (!current) return;
        current.outcome = outcome;
        current.finishedAt = now();
        logger[outcome === 'failed' ? 'warn' : 'info'](`[${name}] startup ${outcome} (${current.finishedAt - current.startedAt}ms)`);
        current = null;
    };

    const snapshot = () => runs.map(run => ({
        ...run,
        steps: run.steps.map(entry => ({ ...entry, detail: { ...entry.detail } })),
    }));

    return { begin, step, finish, snapshot };
}

/**
 * 等 server 真正開始監聽。listen() 是非同步的：埠被搶、許可權不足都只會以 'error' 事件出現，
 * 沒人聽時會變成主程序的未捕獲異常。這裡把它變成 rejection。
 */
function waitUntilListening(server) {
    return new Promise((resolve, reject) => {
        if (server.listening) {
            resolve(server);
            return;
        }

        const onListening = () => {
            server.removeListener('error', onError);
            resolve(server);
        };

        const onError = (error) => {
            server.removeListener('listening', onListening);
            reject(error);
        };

        server.once('listening', onListening);
        server.once('error', onError);
    });
}

/**
 * 向系統要一個空閒埠。只代表「剛才是空的」：真正 listen 時仍可能被搶，呼叫方必須等 waitUntilListening。
 */
function findFreePort() {
    return new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.once('error', reject);
        probe.listen(0, () => {
            const { port } = probe.address();
            probe.close((error) => {
                if (error) reject(error);
                else resolve(port);
            });
        });
    });
}

/** 繫結成功之後，server 上再出的錯（例如連線層異常）只記日誌，不能帶著主程序一起退出。 */
function keepServerErrorsLogged(server, label) {
    server.on('error', (error) => {
        console.error('[BackendLifecycle] server error', label, error);
    });
}

module.exports = {
    createBackendStatus,
    createStartupRecorder,
    describeError,
    findFreePort,
    keepServerErrorsLogged,
    waitUntilListening,
};
