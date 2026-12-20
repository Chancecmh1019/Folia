"use strict";

const diagnosticsChannel = require('diagnostics_channel');
const { AsyncLocalStorage } = require('async_hooks');

// electron/networkRecorder.cjs
// 出站請求的連線層記錄：內嵌後端經 Node 的 http/https（axios、ws）訪問上游。diagnostics_channel 只看得到
// 本執行緒的請求，所以每個執行緒各開一份：主程序裡的記 QQ，音源模組自己開的工作執行緒裡各有一份。
// 這裡訂閱 Node 的 diagnostics_channel，按域名認出屬於哪個 provider，記下每個請求的完整連線過程：
// DNS 給了哪些地址、逐個嘗試了哪些地址（Happy Eyeballs）、最後連上誰（v4 / v6）、TCP 與 TLS 各用了多久、
// 失敗在哪一步（dns / tcp / tls / 等響應）、Node 的錯誤碼。上游 request 會把 err.code 吞掉，只剩一句 message，
// 「連線被重置」到底發生在 TLS 握手還是請求發出之後、走的是不是 IPv6，只有這裡看得到。
// - 用 http.client.request.created（構造時釋出）而不是 .start：後者在 socket 分配之後才釋出，會錯過 lookup / connect。
// - 不給 request 掛 'response' / 'upgrade' / 'error' 監聽：前兩個會改變 Node 的預設處理（沒人聽時丟棄響應體 / 銷燬
//   socket），'error' 會吞掉本該丟擲的錯誤；響應與錯誤改走 diagnostics_channel，只在 socket 上聽無副作用的事件。
// - run(tag, fn)：經 AsyncLocalStorage 給一段呼叫打標籤，這段呼叫裡發出的請求都帶上它（網易登入請求記錄據此對上號）。

// 每個 provider 各留最近這麼多條：一個 provider 的日常請求（搜尋、歌詞）再多，也擠不掉另一個的記錄。
const DEFAULT_MAX_ENTRIES = 60;

// 只記登入與後端初始化會訪問的上游域名；別的請求（歌詞、封面等）不進記錄。
const DEFAULT_PROVIDER_HOSTS = {
  netease: ['163.com', '126.net', '163yun.com', 'netease.com'],
  qq: ['qq.com', 'tencentmusic.com'],
};

const hostMatches = (host, domain) => host === domain || host.endsWith(`.${domain}`);

// 訂閱者與 socket 監聽裡的異常會被 Node 轉拋成主程序的未捕獲異常：記錄失敗只能丟掉這一條，不能牽連請求本身。
const guarded = (fn) => (...args) => {
  try {
    fn(...args);
  } catch (error) {
    console.warn('[NetworkRecorder] failed to record a request', error);
  }
};

// 按域名認 provider；不認識的域名返回 null（不記）。
const createHostClassifier = (providerHosts) => (host) => {
  const normalized = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!normalized) return null;
  for (const [providerId, domains] of Object.entries(providerHosts)) {
    if (domains.some(domain => hostMatches(normalized, domain))) return providerId;
  }
  return null;
};

const familyOf = (value) => {
  if (value === 4 || value === 'IPv4') return 4;
  if (value === 6 || value === 'IPv6') return 6;
  return null;
};

const describeSocketError = (error) => ({
  code: typeof error?.code === 'string' ? error.code : null,
  message: error instanceof Error ? error.message : String(error ?? ''),
});

// 錯誤發生時請求走到了哪一步：沒連上之前看有沒有 DNS 結果；連上之後看 TLS 握手完沒完、響應來沒來。
const errorPhaseOf = (entry) => {
  if (entry.status !== null) return 'response';
  if (entry.tlsMs !== null) return 'request';
  if (entry.connectMs !== null) return entry.secure ? 'tls' : 'request';
  if (entry.dns.length === 0 && !entry.reusedSocket) return 'dns';
  return 'tcp';
};

/**
 * 建立連線層記錄器。start() 之後開始訂閱，stop() 取消訂閱；snapshot(providerId) 給診斷報告，
 * entriesForTag(tag) 給按標籤對號的呼叫方（網易登入請求記錄）。
 */
function createNetworkRecorder({
  providerHosts = DEFAULT_PROVIDER_HOSTS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  now = Date.now,
  channels = diagnosticsChannel,
} = {}) {
  const classify = createHostClassifier(providerHosts);
  const tags = new AsyncLocalStorage();
  const entriesByProvider = new Map();
  const byRequest = new WeakMap();
  let seq = 0;
  let subscriptions = null;

  const record = (entry) => {
    const entries = entriesByProvider.get(entry.providerId) ?? [];
    entries.push(entry);
    if (entries.length > maxEntries) entries.shift();
    entriesByProvider.set(entry.providerId, entries);
  };
  const allEntries = () => [...entriesByProvider.values()].flat();

  const watchSocket = (entry, socket, startedAt) => {
    entry.reusedSocket = Boolean(entry.request?.reusedSocket);
    // 複用的連線不會再有 lookup / connect：遠端地址直接從 socket 上讀。
    if (entry.reusedSocket || (!socket.connecting && socket.remoteAddress)) {
      entry.remote = { address: socket.remoteAddress || null, family: familyOf(socket.remoteFamily) };
      return;
    }
    socket.on('lookup', guarded((error, address, family) => {
      if (error) {
        entry.dnsError = describeSocketError(error);
        return;
      }
      if (address) entry.dns.push({ address, family: familyOf(family) });
    }));
    socket.on('connectionAttempt', guarded((address, _port, family) => {
      entry.attempts.push({ address, family: familyOf(family), outcome: 'pending', error: null });
    }));
    const settleAttempt = (address, outcome, error = null) => {
      const attempt = [...entry.attempts].reverse().find(item => item.address === address && item.outcome === 'pending');
      if (attempt) Object.assign(attempt, { outcome, error });
    };
    socket.on('connectionAttemptFailed', guarded((address, _port, _family, error) => {
      settleAttempt(address, 'failed', describeSocketError(error));
    }));
    socket.on('connectionAttemptTimeout', guarded((address) => {
      settleAttempt(address, 'timeout');
    }));
    socket.once('connect', guarded(() => {
      entry.connectMs = now() - startedAt;
      entry.remote = { address: socket.remoteAddress || null, family: familyOf(socket.remoteFamily) };
      if (entry.remote.address) settleAttempt(entry.remote.address, 'connected');
    }));
    socket.once('secureConnect', guarded(() => {
      entry.tlsMs = now() - startedAt;
    }));
  };

  const onCreated = guarded(({ request }) => {
    const host = request?.host;
    const providerId = classify(host);
    if (!providerId) return;
    const startedAt = now();
    const rawPath = typeof request.path === 'string' ? request.path : '';
    const entry = {
      id: ++seq,
      at: startedAt,
      providerId,
      tag: tags.getStore() ?? null,
      method: request.method || 'GET',
      host: String(host).toLowerCase(),
      // query 只會讓一行變得很長（QQ 的 ptlogin 連結帶一長串引數），路徑足夠認出是哪個介面。
      path: rawPath.split('?')[0] || '/',
      secure: request.protocol === 'https:' || request.agent?.protocol === 'https:',
      dns: [],
      dnsError: null,
      attempts: [],
      remote: null,
      reusedSocket: false,
      connectMs: null,
      tlsMs: null,
      responseMs: null,
      totalMs: null,
      status: null,
      error: null,
      settled: 'pending',
      request,
    };
    byRequest.set(request, entry);
    record(entry);
    request.once('socket', guarded(socket => watchSocket(entry, socket, startedAt)));
    request.once('close', guarded(() => {
      entry.totalMs = now() - startedAt;
      if (entry.settled === 'pending') entry.settled = entry.status !== null ? 'response' : 'closed';
      // 結算後不再持有 request，記錄只剩可序列化的欄位。
      entry.request = null;
    }));
  });

  const onError = guarded(({ request, error }) => {
    const entry = byRequest.get(request);
    if (!entry || entry.error) return;
    entry.error = { ...describeSocketError(error), phase: errorPhaseOf(entry) };
    entry.settled = 'error';
  });

  const onResponse = guarded(({ request, response }) => {
    const entry = byRequest.get(request);
    if (!entry) return;
    entry.status = Number(response?.statusCode) || null;
    entry.responseMs = now() - entry.at;
    entry.settled = 'response';
  });

  const start = () => {
    if (subscriptions) return;
    subscriptions = [
      ['http.client.request.created', onCreated],
      ['http.client.request.error', onError],
      ['http.client.response.finish', onResponse],
    ];
    for (const [name, handler] of subscriptions) channels.subscribe(name, handler);
  };

  const stop = () => {
    if (!subscriptions) return;
    for (const [name, handler] of subscriptions) channels.unsubscribe(name, handler);
    subscriptions = null;
  };

  const toPlain = ({ request: _request, ...entry }) => ({
    ...entry,
    dns: entry.dns.map(item => ({ ...item })),
    attempts: entry.attempts.map(item => ({ ...item })),
    remote: entry.remote ? { ...entry.remote } : null,
    error: entry.error ? { ...entry.error } : null,
    dnsError: entry.dnsError ? { ...entry.dnsError } : null,
  });

  return {
    start,
    stop,
    /** 在標籤下執行 fn：fn 裡（含其後的非同步續體）發出的請求都帶這個標籤。 */
    run: (tag, fn) => tags.run(tag, fn),
    entriesForTag: (tag) => allEntries().filter(entry => entry.tag === tag).sort((a, b) => a.id - b.id).map(toPlain),
    snapshot: (providerId) => (entriesByProvider.get(providerId) ?? []).map(toPlain),
  };
}

module.exports = {
  DEFAULT_PROVIDER_HOSTS,
  createHostClassifier,
  createNetworkRecorder,
};
