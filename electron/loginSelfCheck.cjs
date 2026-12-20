"use strict";

const dns = require('dns');
const http = require('http');
const https = require('https');
const tls = require('tls');

// electron/loginSelfCheck.cjs
// 掃碼登入失敗後的主動自檢（主程序）：按順序回答「卡在哪一層」——
// 1. 本地後端：狀態是不是 running，對它發一個 HTTP 請求有沒有回應；
// 2. 代理：環境變數裡的代理、系統代理（Electron 按系統設定解析的結果）；內嵌後端的請求不走系統代理，
//    但 TUN 模式的代理會在網路層接管，表現為 DNS 返回 198.18.0.0/15 的 fake-ip；
// 3. 每個上游域名：DNS 給了哪些地址 → 對第一個 IPv4、第一個 IPv6 地址各做一次 TCP + TLS 握手（分開測，
//    才分得清「只有 IPv6 這條路被重置」）→ 一次真實的 HTTPS 請求（用伺服器的 Date 頭算本機時鐘偏差）。
// 結果是結構化資料，結論（verdict）由渲染程序的 core/account/loginSelfCheckRules 推出，報告裡兩者都有。
// 每一項都有超時，各域名並行，整體在十秒左右結束。

const DEFAULT_TIMEOUT_MS = 5000;
const BACKEND_TIMEOUT_MS = 3000;
const PROXY_ENV_NAMES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'];

const errorOf = (error, phase) => ({
  code: typeof error?.code === 'string' ? error.code : null,
  message: error instanceof Error ? error.message : String(error ?? ''),
  ...(phase ? { phase } : {}),
});

// 代理地址裡的賬號密碼是憑據，換成 ***；其餘原樣保留。
const maskProxyCredentials = (value) => String(value).replace(/\/\/([^/@\s]+)@/, '//***@');

// 198.18.0.0/15 是基準測試保留段，Clash 等代理的 fake-ip 預設用它：DNS 返回這段地址說明有 TUN 代理在接管連線。
const isFakeIp = (address) => {
  const match = /^(\d+)\.(\d+)\./.exec(address);
  return Boolean(match) && Number(match[1]) === 198 && (Number(match[2]) === 18 || Number(match[2]) === 19);
};

const withTimeout = (promise, timeoutMs, label) => {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms`), { code: 'ETIMEDOUT' })), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer));
};

// 對本地後端發一個 GET /：兩個後端在根路徑都有回應（靜態頁或 404 都算活著），拿到任何 HTTP 響應即可。
const probeLocalBackend = ({ port, timeoutMs = BACKEND_TIMEOUT_MS, now = Date.now, httpModule = http }) => new Promise((resolve) => {
  const startedAt = now();
  const request = httpModule.get({ host: '127.0.0.1', port, path: '/', timeout: timeoutMs }, (response) => {
    response.resume();
    resolve({ ok: true, httpStatus: response.statusCode ?? null, durationMs: now() - startedAt, error: null });
  });
  request.on('timeout', () => request.destroy(Object.assign(new Error(`no response within ${timeoutMs}ms`), { code: 'ETIMEDOUT' })));
  request.on('error', (error) => {
    resolve({ ok: false, httpStatus: null, durationMs: now() - startedAt, error: errorOf(error) });
  });
});

const lookupHost = async ({ host, lookup, timeoutMs, now }) => {
  const startedAt = now();
  try {
    const answers = await withTimeout(lookup(host, { all: true, verbatim: true }), timeoutMs, `DNS lookup of ${host}`);
    const addresses = answers.map(answer => ({ address: answer.address, family: answer.family === 6 ? 6 : 4 }));
    return { addresses, durationMs: now() - startedAt, error: null, fakeIp: addresses.some(item => isFakeIp(item.address)) };
  } catch (error) {
    return { addresses: [], durationMs: now() - startedAt, error: errorOf(error, 'dns'), fakeIp: false };
  }
};

// 對一個具體地址做 TCP + TLS 握手，記下兩段各自的耗時；失敗時 phase 說明斷在 TCP 還是 TLS。
const probeTlsHandshake = ({ host, address, family, timeoutMs, now, tlsModule = tls }) => new Promise((resolve) => {
  const startedAt = now();
  let tcpMs = null;
  let settled = false;
  const socket = tlsModule.connect({ host: address, port: 443, servername: host, timeout: timeoutMs });
  const finish = (result) => {
    if (settled) return;
    settled = true;
    socket.destroy();
    resolve({ address, family, tcpMs, tlsMs: null, error: null, ...result });
  };
  socket.once('connect', () => {
    tcpMs = now() - startedAt;
  });
  socket.once('secureConnect', () => {
    finish({ tlsMs: now() - startedAt, protocol: socket.getProtocol?.() ?? null });
  });
  socket.once('timeout', () => {
    finish({ error: errorOf(Object.assign(new Error(`no progress within ${timeoutMs}ms`), { code: 'ETIMEDOUT' }), tcpMs === null ? 'tcp' : 'tls') });
  });
  socket.once('error', (error) => {
    finish({ error: errorOf(error, tcpMs === null ? 'tcp' : 'tls') });
  });
});

// 一次真實的 HTTPS GET（走 Node 預設的地址選擇，與內嵌後端發請求的方式相同）；任何 HTTP 響應都說明這條路通。
const probeHttps = ({ host, timeoutMs, now, httpsModule = https }) => new Promise((resolve) => {
  const startedAt = now();
  const request = httpsModule.get({ host, path: '/', timeout: timeoutMs, agent: false }, (response) => {
    response.resume();
    const serverDate = Date.parse(response.headers?.date ?? '');
    const finishedAt = now();
    resolve({
      httpStatus: response.statusCode ?? null,
      durationMs: finishedAt - startedAt,
      remote: response.socket?.remoteAddress
        ? { address: response.socket.remoteAddress, family: response.socket.remoteFamily === 'IPv6' ? 6 : 4 }
        : null,
      error: null,
      // Date 頭只到秒；偏差在幾秒以內都當作準確，結論只看大偏差。
      clockSkewMs: Number.isFinite(serverDate) ? Math.round(finishedAt - serverDate) : null,
    });
  });
  request.on('timeout', () => request.destroy(Object.assign(new Error(`no response within ${timeoutMs}ms`), { code: 'ETIMEDOUT' })));
  request.on('error', (error) => {
    resolve({ httpStatus: null, durationMs: now() - startedAt, remote: null, error: errorOf(error, 'http'), clockSkewMs: null });
  });
});

const probeHost = async ({ host, deps }) => {
  const { lookup, timeoutMs, now } = deps;
  const dnsResult = await lookupHost({ host, lookup, timeoutMs, now });
  const targets = [4, 6]
    .map(family => dnsResult.addresses.find(item => item.family === family))
    .filter(Boolean);
  const [connections, httpsResult] = await Promise.all([
    Promise.all(targets.map(target => probeTlsHandshake({ host, ...target, timeoutMs, now, tlsModule: deps.tlsModule }))),
    dnsResult.error ? Promise.resolve(null) : probeHttps({ host, timeoutMs, now, httpsModule: deps.httpsModule }),
  ]);
  return { host, dns: dnsResult, connections, https: httpsResult };
};

const readProxyEnv = (env) => {
  const found = {};
  for (const name of PROXY_ENV_NAMES) {
    const value = env[name] ?? env[name.toLowerCase()];
    if (typeof value === 'string' && value.trim()) found[name] = maskProxyCredentials(value.trim());
  }
  return found;
};

/**
 * 跑一次自檢。backend 是後端此刻的狀態（{ status, port, error }）；hosts 是要檢查的上游域名；
 * resolveSystemProxy(url) 返回系統代理的解析結果（Electron 的 session.resolveProxy），不可用時為 null。
 */
async function runLoginSelfCheck({
  providerId,
  backend,
  hosts,
  resolveSystemProxy = null,
  env = process.env,
  now = Date.now,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  lookup = dns.promises.lookup,
  httpModule = http,
  httpsModule = https,
  tlsModule = tls,
}) {
  const startedAt = now();
  const deps = { lookup, timeoutMs, now, httpsModule, tlsModule };

  const backendCheck = (async () => {
    if (!backend) return null;
    const probe = backend.status === 'running' && backend.port
      ? await probeLocalBackend({ port: backend.port, now, httpModule })
      : null;
    return { status: backend.status, port: backend.port ?? null, error: backend.error ?? null, probe };
  })();

  const proxyCheck = (async () => {
    let system = null;
    if (resolveSystemProxy && hosts.length > 0) {
      try {
        system = await withTimeout(Promise.resolve(resolveSystemProxy(`https://${hosts[0]}`)), timeoutMs, 'system proxy lookup');
      } catch (error) {
        system = `unavailable: ${errorOf(error).message}`;
      }
    }
    return { env: readProxyEnv(env), system: typeof system === 'string' ? system : null };
  })();

  const [backendResult, proxyResult, hostResults] = await Promise.all([
    backendCheck,
    proxyCheck,
    Promise.all(hosts.map(host => probeHost({ host, deps }))),
  ]);

  return {
    providerId,
    runtime: 'electron',
    startedAt,
    durationMs: now() - startedAt,
    backend: backendResult,
    proxy: proxyResult,
    hosts: hostResults,
  };
}

module.exports = {
  isFakeIp,
  maskProxyCredentials,
  probeTlsHandshake,
  runLoginSelfCheck,
};
