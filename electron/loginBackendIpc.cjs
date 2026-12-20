"use strict";

const { createSenderGuardedHandler } = require('./ipcAccessGuard.cjs');

const os = require('os');
const { runLoginSelfCheck } = require('./loginSelfCheck.cjs');

// electron/loginBackendIpc.cjs
// 內嵌後端對渲染程序的 IPC：診斷快照、主動自檢。兩條都按登記表找後端（createLoginDiagnosticsRegistry，音源模組的
// api.diagnostics 登記在這裡）。埠、狀態、重啟原來是網易自己的通道，S5 隨平臺遷走：遷走的平臺由模組的 main 入口經 rpc 答。
// 診斷快照 = 應用與系統環境 + 憑據加密後端 + 那個後端自己的 getDiagnostics()（拉起步驟、請求與連線記錄等）。
// 報告會原樣貼進 GitHub issue，介面上已告知使用者其中包含哪些資料；登入憑據（cookie、token）的值不在其中。

const describeCredentialStore = (safeStorage) => {
  try {
    return {
      encryptionAvailable: Boolean(safeStorage?.isEncryptionAvailable?.()),
      // 只有 Linux 有可選後端；basic_text 意味著沒有系統鑰匙串，要加密儲存登入的憑據儲存庫會拒絕儲存（音源模組的 api.seal 這時不可用）。
      backend: process.platform === 'linux' ? safeStorage?.getSelectedStorageBackend?.() ?? null : null,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};

const describeApp = ({ app, safeStorage }) => {
  const credentialStore = describeCredentialStore(safeStorage);
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    osVersion: typeof os.version === 'function' ? os.version() : null,
    locale: typeof app.getLocale === 'function' ? app.getLocale() : null,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    uptimeSec: Math.round(process.uptime()),
    credentialStore,
  };
};

/**
 * 登入診斷的登記表：哪個音源有內嵌後端可以交診斷快照、跑自檢。登記的是一個物件，要有 getStatus()、
 * getDiagnostics()（同步、非同步都行）和 selfCheckHosts。register 回一個撤銷函式。`initial` 是一開始就登記的
 * { 音源 id: 後端 }。
 *
 * Folium 2.0：內嵌後端都已隨平臺搬進音源模組，由模組的 api.diagnostics.register 登記到這張表；
 * get-login-diagnostics、run-login-self-check 兩個通道按它找。
 */
function createLoginDiagnosticsRegistry(initial = {}) {
  const backends = new Map(Object.entries(initial).filter(([, backend]) => Boolean(backend)));
  return {
    register(providerId, backend) {
      backends.set(providerId, backend);
      return () => {
        if (backends.get(providerId) === backend) backends.delete(providerId);
      };
    },
    get(providerId) {
      return typeof providerId === 'string' ? backends.get(providerId) ?? null : null;
    },
  };
}

/**
 * 註冊內嵌後端的 IPC。getDefaultSession() 返回 Electron 的預設 session（app ready 之後才可用），自檢用它解析系統代理。
 * isTrustedSender(event) 由宿主注入（見 electron/main.cjs）：只有第一方視窗的請求才回真實資料。
 */
function registerLoginBackendIpc({
  ipcMain,
  app,
  safeStorage,
  getDefaultSession,
  diagnostics,
    networkRecorder = null,
  runSelfCheck = runLoginSelfCheck,
  isTrustedSender,
}) {
    // 診斷與自檢按音源 id 查登記表（createLoginDiagnosticsRegistry）。沒給登記表時建一張空的，並交回去。
    const registry = diagnostics ?? createLoginDiagnosticsRegistry();
  const backendOf = (providerId) => registry.get(providerId);

  // 來源校驗：與既有的 IPC 來源校驗通道同一個邊界、同一個工廠（electron/ipcAccessGuard.cjs）。比 event.sender 的
  // webContents 身份，擋得住其它視窗——包括 window.open 出來的、帶著同一個 preload 的那些；擋不住
  // 已經注入第一方視窗的指令碼，那是 CSP/preload 層的事，不在這個校驗的職責內。
  // 未注入 isTrustedSender 時按不信任處理（fail closed）：讀通道回 null，呼叫方走 unavailable 分支。
  // 診斷快照不該被任何視窗免費問走。
  const guarded = (channel, handler, onUntrusted) => createSenderGuardedHandler({
    channel,
    isTrusted: (event) => typeof isTrustedSender === 'function' && isTrustedSender(event),
    handler,
    ...(onUntrusted ? { onUntrusted } : {}),
  });

    // 診斷快照：應用與系統環境 + 那個後端自己的 getDiagnostics()（同步、非同步都行，有的要問工作執行緒）。沒有內嵌後端的
    // provider 回 null。音源模組的後端在模組裡，拿不到主程序的網路記錄：它沒交 connections 時宿主按音源 id 補上
    // （networkRecorder.cjs 按域名認出是哪家）。
    const snapshot = async (providerId) => {
        const backend = backendOf(providerId);
        if (!backend) return null;
        const capturedAt = Date.now();
        const own = await backend.getDiagnostics();
        const connections = networkRecorder && !(own && typeof own === 'object' && 'connections' in own)
            ? { connections: networkRecorder.snapshot(providerId) }
            : {};
        return {
            providerId,
            capturedAt,
            app: describeApp({ app, safeStorage }),
            ...connections,
            ...own,
        };
    };

    // 自檢：後端的狀態、它宣告的域名，宿主補系統代理（預設 session 解析）和憑據加密後端。
    const selfCheck = async (providerId) => {
        const backend = backendOf(providerId);
        if (!backend) return null;
        const session = getDefaultSession?.();
        const result = await runSelfCheck({
            providerId,
            backend: typeof backend.getStatus === 'function' ? backend.getStatus() : null,
            hosts: backend.selfCheckHosts,
            resolveSystemProxy: session?.resolveProxy ? (url) => session.resolveProxy(url) : null,
        });
        return { ...result, credentialStore: describeCredentialStore(safeStorage) };
    };

    // 掃碼登入失敗後渲染程序用它生成可以直接貼進 issue 的診斷報告。
    ipcMain.handle('get-login-diagnostics', guarded('get-login-diagnostics', (_event, providerId) => snapshot(providerId), () => null));
    ipcMain.handle('run-login-self-check', guarded('run-login-self-check', (_event, providerId) => selfCheck(providerId), () => null));

    // 交回登記表：別處（S2 起是音源模組的 api.diagnostics）往裡登記後端；快照與自檢同 IPC 兩個通道一樣，
    // 也交給音源模組（api.diagnostics.snapshot / selfCheck），模組的介面一側經自己的 main 入口取。
    return { diagnostics: registry, snapshot, selfCheck };
}

module.exports = {
  createLoginDiagnosticsRegistry,
  describeApp,
  describeCredentialStore,
  registerLoginBackendIpc,
};
