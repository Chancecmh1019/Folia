"use strict";

const path = require('path');
const { QQ_API_MODULE, isModuleNotFound, startQqApi } = require('./qqApiStartup.cjs');
const {
  createBackendStatus,
  createStartupRecorder,
  describeError,
  findFreePort,
} = require('./backendLifecycle.cjs');

// sources/qq/main/qqBackend.cjs
// QQ 音樂本地 API（@yakult-green-tea/qq-music-api）在主程序裡的生命週期與診斷（由模組的 main 入口建，main/index.ts）。
// start()：port → listen（載入包即監聽，等繫結成功）→ login-hooks，每一步經啟動記錄留下耗時與結果。
// 包只回給客戶端白名單過濾過的失敗類別（failureStage / failureReason），掃碼之後失敗時介面只拿到一句
// 「QR login failed」，包自己的 qq-auth.session-failed 日誌也只記了錯誤的 name。為了讓診斷報告裡有真實原因，
// login-hooks 在包載入後掛兩處鉤子（只讀、透傳，原邏輯照常執行）：
// - 掃碼服務例項的 failSession / failBootstrap：記下原始錯誤（name、message、Node 錯誤碼、上游 HTTP 狀態、cause、棧頂幾行）；
// - 包的 logger：記下 qq-auth.* 事件（會話被搶佔、登入確認、憑據交換回退等），日誌照常輸出。
// 鉤子依賴包的內部檔案佈局（package.json 把版本釘死在一個確切版本）；佈局變了就只記一條「鉤子不可用」，不影響啟動。
// 「重啟」不可能：require 快取讓第二次載入拿到的仍是舊的 server（見 qqApiStartup.cjs），所以這裡沒有 restart；
// 模組停用再啟用時宿主清掉模組目錄的快取，main 入口重新載入，才是新的一個。

const STATUS_CHANNEL = 'qq-api-status-changed';
const MAX_RECORDS = 40;
const STACK_LINES = 4;
// 自檢時要連的上游：掃碼建碼與憑據交換（musicu）、掃碼事件（MQTT over wss）、裝置初始化（QIMEI）、微信掃碼。
const SELF_CHECK_HOSTS = ['u.y.qq.com', 'mu.y.qq.com', 'api.tencentmusic.com', 'open.weixin.qq.com'];
// 包內部檔案（相對包根目錄）。包的 exports 不匯出它們，只能按絕對路徑載入；模組快取按檔案路徑作鍵，拿到的就是包自己在用的例項。
const QR_SERVICE_FILE = 'dist/src/services/auth/qrLogin.node.js';
const LOGGER_FILE = 'dist/src/util/logger.js';

// 棧裡的檔案路徑只留包內那一段（node_modules/ 或 app.asar/ 之後）：安裝目錄在使用者資料夾下，整條交給診斷報告的
// 清洗規則，會連檔名和行號一起抹掉。
const packageFrame = (line) => {
  const cut = line.replace(/(\(|at )[^()]*[\\/](?:node_modules|app\.asar(?:\.unpacked)?)[\\/]/, '$1');
  return cut === line ? line : cut.replace(/\\/g, '/');
};

// 只取對排查有用、可以序列化的欄位；axios 錯誤整個序列化會把請求頭（含 Cookie）一起帶出來，所以逐項挑。
const describeFailureError = (error) => {
  if (!(error instanceof Error)) return { message: String(error) };
  const record = /** @type {Record<string, any>} */ (error);
  const stack = typeof error.stack === 'string'
    ? error.stack.split('\n').slice(1, 1 + STACK_LINES).map(line => packageFrame(line.trim()))
    : [];
  return {
    name: error.name,
    message: error.message,
    ...(record.code !== undefined ? { code: String(record.code) } : {}),
    ...(record.response?.status !== undefined ? { httpStatus: record.response.status } : {}),
    ...(record.httpStatus !== undefined ? { httpStatus: record.httpStatus } : {}),
    ...(record.upstreamCode !== undefined ? { upstreamCode: record.upstreamCode } : {}),
    ...(record.globalCode !== undefined ? { globalCode: record.globalCode } : {}),
    ...(record.cause instanceof Error ? { cause: describeError(record.cause) } : {}),
    ...(stack.length > 0 ? { stack } : {}),
  };
};

const pushBounded = (list, item) => {
  list.push(item);
  if (list.length > MAX_RECORDS) list.shift();
};

/**
 * 在已載入的包上掛診斷鉤子，返回 { installed, error }。failures / authEvents 是呼叫方持有的環形記錄。
 */
function installQqLoginHooks({ packageRoot, loadFile = require, failures, authEvents, now = Date.now }) {
  const installed = [];
  const errors = [];

  try {
    const { qrLoginService } = loadFile(path.join(packageRoot, QR_SERVICE_FILE));
    for (const method of ['failSession', 'failBootstrap']) {
      const original = qrLoginService?.[method];
      if (typeof original !== 'function') {
        errors.push(`${method} not found`);
        continue;
      }
      // 3.1.2：failSession(session, error)、failBootstrap(error)；3.1.3 多一個 stage 引數。按位置讀，全部透傳。
      qrLoginService[method] = function hookedQqLoginFailure(...args) {
        const [first, second, third] = args;
        const isSession = method === 'failSession';
        const error = isSession ? second : first;
        pushBounded(failures, {
          at: now(),
          kind: isSession ? 'session' : 'bootstrap',
          stage: typeof (isSession ? third : second) === 'string' ? (isSession ? third : second) : null,
          channel: isSession && typeof first?.channel === 'string' ? first.channel : null,
          sessionState: isSession && typeof first?.state === 'string' ? first.state : null,
          error: describeFailureError(error),
        });
        return original.apply(this, args);
      };
      installed.push(method);
    }
  } catch (error) {
    errors.push(`qr service: ${describeError(error)}`);
  }

  try {
    const { logger } = loadFile(path.join(packageRoot, LOGGER_FILE));
    for (const level of ['info', 'warn', 'error']) {
      const original = logger?.[level];
      if (typeof original !== 'function') continue;
      logger[level] = (...args) => {
        const [event, details] = args;
        if (typeof event === 'string' && event.startsWith('qq-auth.')) {
          pushBounded(authEvents, {
            at: now(),
            level,
            event,
            details: details && typeof details === 'object' ? { ...details } : details ?? null,
          });
        }
        return original(...args);
      };
    }
    installed.push('logger');
  } catch (error) {
    errors.push(`logger: ${describeError(error)}`);
  }

  return { installed, error: errors.length > 0 ? errors.join('; ') : null };
}

/**
 * 建 QQ 後端的控制面。getStateFilePath() 給裝置標識檔案的路徑（拉起時才取，userData 路徑在 app ready 前可能還會變）；
 * authSessionRepository 是主程序的加密憑據儲存庫。
 */
function createQqBackend({
  broadcast,
  networkRecorder = null,
  getStateFilePath = () => null,
  authSessionRepository,
  logger = console,
  now = Date.now,
  resolvePackageRoot = () => path.dirname(require.resolve(`${QQ_API_MODULE}/package.json`)),
  startServer = startQqApi,
  loadFile = require,
}) {
  const status = createBackendStatus({ channel: STATUS_CHANNEL, broadcast, now });
  const startup = createStartupRecorder({ name: 'QQ API', now, logger });
  const failures = [];
  const authEvents = [];
  let hooks = { installed: [], error: null };
  let handle = null;
  let packageVersion = null;

  const start = async () => {
    status.update({ status: 'starting', port: null, error: null });
    startup.begin();
    let currentStep = '';
    const step = (id, fn) => {
      currentStep = id;
      return startup.step(id, fn);
    };
    try {
      const port = await step('port', async (note) => {
        const freePort = await findFreePort();
        note({ port: freePort });
        return freePort;
      });

      handle = await step('listen', async (note) => {
        const stateFilePath = getStateFilePath();
        const started = await startServer({ port, stateFilePath, authSessionRepository });
        note({ port, stateFile: stateFilePath || null, sessionRepository: authSessionRepository?.kind ?? null });
        return started;
      });

      // 加密的登入儲存庫這次沒讀出來（qqAuthSessionRepository）：後端裡一個會話都沒有，渲染程序不能把「後端不認這個 session」
      // 當成登入沒了（qqProvider 的 getLoginStatus 據此報「查不到」）。儲存庫在載入包時就讀過了（qqApiStartup）。
      // 渲染程序拿到的是 getStatus 每次現問的答案（sessionStoreUnreadable）：這次執行裡一有新登入，儲存庫就把讀不出的那份刪了。
      if (authSessionRepository?.loadFailed?.()) logger.warn('[QQ API] the encrypted sign-in store could not be read; kept sign-ins are unknown this run');

      await step('login-hooks', async (note) => {
        try {
          const packageRoot = resolvePackageRoot();
          packageVersion = loadFile(path.join(packageRoot, 'package.json')).version ?? null;
          hooks = installQqLoginHooks({ packageRoot, loadFile, failures, authEvents, now });
        } catch (error) {
          hooks = { installed: [], error: describeError(error) };
        }
        // 鉤子裝不上隻影響診斷的詳細程度，不算拉起失敗。
        note({ version: packageVersion, installed: hooks.installed, ...(hooks.error ? { error: hooks.error } : {}) });
      });

      status.update({ status: 'running', port, error: null });
      startup.finish('running');
    } catch (error) {
      handle = null;
      // 打包時漏了這個包：永遠恢復不了，報 unavailable；其餘（埠被搶、包內部拋錯）是真正的執行時故障。
      if (isModuleNotFound(error)) {
        status.update({ status: 'unavailable', port: null, error: describeError(error) });
        startup.finish('unavailable');
        return;
      }
      status.update({ status: 'error', port: null, error: `${currentStep}: ${describeError(error)}` });
      startup.finish('failed');
    }
  };

  const stop = async () => {
    const current = handle;
    handle = null;
    if (!current) return;
    try {
      await current.close();
    } catch (error) {
      logger.error('[QQ API] failed to stop', error);
    }
  };

  // 這次啟動沒讀出的加密登入儲存庫還在磁碟上（qqAuthSessionRepository 的 loadFailed）。後端在跑時才答：儲存庫是在拉起時讀的。
  const sessionStoreUnreadable = () => status.get().status === 'running' && Boolean(authSessionRepository?.loadFailed?.());
  // 渲染程序問到的狀態：主程序的狀態加上上面那個現問的答案。
  const statusForRenderer = () => ({ ...status.get(), sessionStoreUnreadable: sessionStoreUnreadable() });

  const getDiagnostics = () => ({
    backend: statusForRenderer(),
    version: packageVersion,
    startup: startup.snapshot(),
    hooks: { installed: [...hooks.installed], error: hooks.error },
    failures: failures.map(item => ({ ...item, error: { ...item.error } })),
    authEvents: authEvents.map(item => ({ ...item })),
    // 模組拿不到主程序的網路記錄：不交 connections，宿主按音源 id 補上（api.diagnostics.snapshot）。
    ...(networkRecorder ? { connections: networkRecorder.snapshot('qq') } : {}),
  });

  return {
    statusChannel: STATUS_CHANNEL,
    start,
    stop,
    getStatus: statusForRenderer,
    getPort: () => (status.get().status === 'running' ? status.get().port : null),
    getDiagnostics,
    selfCheckHosts: SELF_CHECK_HOSTS,
  };
}

module.exports = {
  QQ_SELF_CHECK_HOSTS: SELF_CHECK_HOSTS,
  createQqBackend,
  describeFailureError,
  installQqLoginHooks,
};
