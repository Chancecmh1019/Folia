'use strict';

const known = new Set(['SID', 'SIDCC', 'HSID', 'SSID', 'APISID', 'SAPISID', 'LOGIN_INFO', 'YSC',
  'PREF', 'VISITOR_INFO1_LIVE', 'VISITOR_PRIVACY_METADATA', 'CONSENT', 'SOCS',
  ...['1', '3'].flatMap(n => ['PSID', 'PSIDCC', 'PSIDTS', 'PAPISID'].map(key => '__Secure-' + n + key))]);
const endpoints = new Set(['browse', 'accounts_list', 'player', 'next', 'search', 'get_queue', 'like', 'edit_playlist']);

function createDiagnostics(now) {
  let data;
  const reset = () => {
    data = { startedAt: null, browser: null, version: null, cookies: [], updates: [],
      sessionHeader: null, registration: null, isDbsc: null, firstFailure: null, lastFailure: null };
  };
  reset();
  function start(time, path = '', product = '', cookies = []) {
    reset();
    data.startedAt = time;
    data.browser = /brave/i.test(path) ? 'Brave' : /edge/i.test(path) ? 'Edge' : /chromium/i.test(path) ? 'Chromium' : /chrome/i.test(path) ? 'Chrome' : null;
    data.version = /^(?:Chrome|Chromium|Edg|Brave)\/(\d{1,4}(?:\.\d{1,6}){1,3})$/.exec(product)?.[1] ?? null;
    data.cookies = cookies.filter(item => known.has(item.name)).map(({ name, expires }) =>
      ({ name, expires: Number.isFinite(expires) && expires > 0 ? expires : null }));
  }
  function failure(path, kind) {
    if (data.startedAt === null) return;
    const endpoint = path.split('/').pop();
    data.lastFailure = { endpoint: endpoints.has(endpoint) ? endpoint : 'other',
      kind: kind === '401' ? '401' : 'guest', elapsedMs: Math.max(0, now() - data.startedAt) };
    data.firstFailure ??= data.lastFailure;
  }
  function observe(input, response) {
    try {
      const url = new URL(typeof input === 'string' ? input : input.href ?? input.url);
      if (!['https://www.youtube.com', 'https://music.youtube.com'].includes(url.origin)) return;
      if (response.status === 401) failure(url.pathname, '401');
      const headers = response.headers;
      if (!headers) return;
      data.sessionHeader ||= [...headers.keys()].some(key => /^sec-session-/i.test(key));
      data.registration ||= headers.has('secure-session-registration');
      for (const line of headers.getSetCookie?.() ?? []) {
        const name = line.split('=', 1)[0].trim();
        if (known.has(name) && !data.updates.includes(name)) data.updates.push(name);
      }
    } catch { /* Incomplete response metadata must never interrupt playback. */ }
  }
  return { start, reset, observe, failure, copy: () => structuredClone(data),
    config(value) { if (typeof value === 'boolean') data.isDbsc = value; } };
}

module.exports = { createDiagnostics };
