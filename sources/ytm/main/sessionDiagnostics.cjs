'use strict';

const known = new Set(['SID', 'SIDCC', 'HSID', 'SSID', 'APISID', 'SAPISID', 'LOGIN_INFO', 'YSC',
  'PREF', 'VISITOR_INFO1_LIVE', 'VISITOR_PRIVACY_METADATA', 'CONSENT', 'SOCS',
  ...['1', '3'].flatMap(n => ['PSID', 'PSIDCC', 'PSIDTS', 'PAPISID'].map(key => '__Secure-' + n + key))]);
const endpoints = new Set(['browse', 'accounts_list', 'player', 'next', 'search', 'get_queue', 'like', 'edit_playlist']);

// Reconstruct allowed fields on every read, including persisted data. Neither
// arbitrary keys nor arbitrary strings from earlier versions can reach a report.
function sessionHistory(store, now) {
    const SESSION_EVENTS_KEY = 'ytm-session-events';
    const API_OBSERVATION_KEY = 'ytm-api-observation';
    const flag = value => typeof value === 'boolean' ? value : 'unknown';
    const sanitize = data => {
        if (!data || !Number.isSafeInteger(data.at) || data.at < 0) return null;
        return {
            at: data.at,
            status: Number.isInteger(data.status) && data.status >= 100 && data.status < 600 ? data.status : 'unknown',
            sessionHeader: flag(data.sessionHeader),
            registration: flag(data.registration),
            isDbsc: flag(data.isDbsc),
            updates: Array.isArray(data.updates) ? [...new Set(data.updates.filter(name => known.has(name)))] : [],
        };
    };
    let observed = null;
    let storageAvailable = true;
    try { observed = sanitize(store.get(API_OBSERVATION_KEY)); } catch { storageAvailable = false; }
    function observe(data) {
        const next = data ? sanitize({ ...data, at: now() }) : null;
        if (next && observed && next.at - observed.at < 60000
            && next.status === observed.status && next.sessionHeader === observed.sessionHeader
            && next.registration === observed.registration && next.isDbsc === observed.isDbsc
            && next.updates.join() === observed.updates.join()) return;
        observed = next;
        try {
            if (next) store.set(API_OBSERVATION_KEY, next);
            else store.delete(API_OBSERVATION_KEY);
        } catch { storageAvailable = false; }
    }
    const spacingMs = 5 * 60 * 1000;
    const clean = item => {
        if (!item || !Number.isSafeInteger(item.at) || !['login', 'logout', 'guest', '401', 'recovered', 'rejected'].includes(item.kind)) return [];
        const event = { at: item.at, kind: item.kind };
        if (item.kind === 'login') {
            event.browser = ['Chrome', 'Brave', 'Edge', 'Chromium'].includes(item.browser) ? item.browser : null;
            event.version = typeof item.version === 'string' && /^\d{1,4}(?:\.\d{1,6}){1,3}$/.test(item.version) ? item.version : null;
            event.cookies = Array.isArray(item.cookies) ? item.cookies.filter(c => known.has(c?.name)).slice(0, 32)
                .map(c => ({ name: c.name, expires: Number.isFinite(c.expires) ? c.expires : null })) : [];
        } else if (item.kind === 'guest' || item.kind === '401') {
            event.endpoint = endpoints.has(item.endpoint) ? item.endpoint : 'other';
            event.elapsedMs = Number.isSafeInteger(item.elapsedMs) ? item.elapsedMs : null;
        }
        return [event];
    };
    let events = [];
    try {
        const saved = store.get(SESSION_EVENTS_KEY);
        if (Array.isArray(saved)) events = saved.slice(-100).flatMap(clean);
    } catch { /* Diagnostics are optional. */ }
    function add(kind, fields = {}) {
        if (kind === 'logout' || kind === 'login') observe(null);
        if (kind === 'logout' && !events.length) return;
        const at = now();
        if (kind === 'guest' || kind === '401') {
            // Sample each failure kind independently. A success starts a new window.
            for (let i = events.length - 1; i >= 0; i--) {
                const previous = events[i];
                if (previous.kind !== 'guest' && previous.kind !== '401') break;
                if (previous.kind === kind) {
                    if (at - previous.at < spacingMs) return;
                    break;
                }
            }
        }
        events = [...events, ...clean({ ...fields, at, kind })];
        if (events.length > 100) {
            // Reserve a slot for the latest login, preserving chronological order.
            const pinned = events[0].kind === 'login' && !events.slice(1).some(item => item.kind === 'login');
            events.splice(pinned ? 1 : 0, 1);
        }
        try { store.set(SESSION_EVENTS_KEY, events); } catch { /* Never block login or playback. */ }
    }
    function streak() {
        let last = -Infinity;
        let count = 0;
        for (const item of events) {
            if (['login', 'logout', 'recovered', 'rejected'].includes(item.kind)) {
                count = 0;
                last = -Infinity;
            } else if (item.kind === 'guest' && item.at - last >= spacingMs) {
                last = item.at;
                count++;
            }
        }
        return count;
    }
    return {
        add,
        recovered() { if (streak()) add('recovered'); },
        needsReauth: () => streak() >= 3,
        observe,
        snapshot() {
            return {
                events: structuredClone(events), needsReauth: streak() >= 3, observationScope: 'app-api-only',
                browserObservation: 'unknown', storageAvailable,
                apiObservation: observed ? { ...structuredClone(observed), ageMs: Math.max(0, now() - observed.at) } : null,
            };
        },
    };
}

function createDiagnostics(now, publish = () => {}) {
  let data;
  const reset = () => {
    data = { startedAt: null, browser: null, version: null, cookies: [], updates: [],
      sessionHeader: 'unknown', registration: 'unknown', isDbsc: 'unknown', status: 'unknown', firstFailure: null, lastFailure: null };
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
      data.status = Number.isInteger(response.status) ? response.status : 'unknown';
      if (!headers) { publish(data); return; }
      if ([...headers.keys()].some(key => /^sec-session-/i.test(key))) data.sessionHeader = true;
      if (headers.has('secure-session-registration')) data.registration = true;
      for (const line of headers.getSetCookie?.() ?? []) {
        const name = line.split('=', 1)[0].trim();
        if (known.has(name) && !data.updates.includes(name)) data.updates.push(name);
      }
      publish(data);
    } catch { data.status = 'unknown'; }
  }
  return { start, reset, observe, failure, copy: () => structuredClone(data),
    config(value) { if (typeof value === 'boolean') { data.isDbsc = value; publish(data); } } };
}

module.exports = { createDiagnostics, sessionHistory };
