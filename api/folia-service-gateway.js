import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const METHODS = new Set(['GET', 'HEAD', 'POST', 'OPTIONS']);
const REQUEST_HEADERS = [
  'accept', 'content-type', 'kg-rec', 'kg-rc', 'kg-clienttimems',
  'mid', 'x-router',
];
const RESPONSE_HEADERS = [
  'access-control-allow-headers', 'access-control-allow-methods',
  'access-control-allow-origin', 'access-control-expose-headers',
  'access-control-max-age', 'cache-control', 'content-type',
  'vary', 'x-content-type-options', 'x-folia-relay',
];

function serviceRequest(req, target, requestUrl, qq) {
  target.pathname = qq ? '/api/qq' : '/api/lyric-proxy';
  target.search = requestUrl.search;
  if (qq) {
    // Never trust a caller-supplied path query; only the original public route sets it.
    const path = requestUrl.pathname.slice('/api/qq'.length) || '/';
    if (!/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/.test(path)) return;
    target.searchParams.set('path', path);
  }
  const headers = new Headers();
  for (const name of qq ? [...REQUEST_HEADERS, 'x-qq-session'] : REQUEST_HEADERS) {
    const value = req.headers[name];
    if (typeof value === 'string') headers.set(name, value);
  }
  return { target, headers };
}

export function parseInternalWebApiBinding(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const binding = new URL(value);
    if (!['https:', 'http:'].includes(binding.protocol) || binding.username || binding.password ||
        binding.search || binding.hash) return null;
    return binding;
  } catch {
    return null;
  }
}

export function createServiceGateway({
  readBinding = () => process.env.FOLIA_WEB_API_URL,
  fetchInternal = globalThis.fetch,
} = {}) {
  return async function foliaServiceGateway(req, res) {
    const requestUrl = new URL(req.url ?? '/', 'http://folia.invalid');
    const qq = requestUrl.pathname === '/api/qq' || requestUrl.pathname.startsWith('/api/qq/');
    if (!qq && requestUrl.pathname !== '/api/lyric-proxy') {
      res.statusCode = 404;
      return res.end('Not found');
    }
    if (!METHODS.has(req.method)) {
      res.statusCode = 405;
      return res.end('Method not allowed');
    }
    const unavailable = (code) => {
      res.statusCode = code;
      res.setHeader('Cache-Control', 'no-store');
      res.end('Folia Web API unavailable');
    };
    const base = parseInternalWebApiBinding(readBinding());
    if (!base) return unavailable(503);
    const plan = serviceRequest(req, base, requestUrl, qq);
    if (!plan) {
      res.statusCode = 400;
      return res.end('Invalid QQ path');
    }
    let body;
    if (req.method === 'POST') {
      // Vercel can expose a parsed body; local plain Node supplies a stream instead.
      if (req.body === undefined) body = Readable.toWeb(req);
      else if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) body = req.body;
      else if (req.body !== null && plan.headers.get('content-type')?.includes('json')) body = JSON.stringify(req.body);
      else if (req.body !== null) {
        res.statusCode = 415;
        return res.end('Unsupported body type');
      }
    }
    const disconnect = new AbortController();
    const onClose = () => { if (!res.writableFinished) disconnect.abort(); };
    res.once('close', onClose);
    try {
      if (res.destroyed) return;
      const response = await fetchInternal(plan.target, {
        method: req.method, headers: plan.headers, body, duplex: 'half',
        redirect: 'manual', signal: AbortSignal.any([disconnect.signal, AbortSignal.timeout(25_000)]),
      });
      if (disconnect.signal.aborted || res.destroyed) {
        await response.body?.cancel();
        return;
      }
      // The API does not require pass-through redirects. Never expose internal addresses.
      if (response.status >= 300 && response.status < 400 && response.status !== 304) {
        await response.body?.cancel();
        return unavailable(502);
      }
      res.statusCode = response.status;
      for (const name of RESPONSE_HEADERS) {
        const value = response.headers.get(name);
        if (value !== null) res.setHeader(name, value);
      }
      if (qq) res.setHeader('Cache-Control', 'private, no-store');
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
    } catch {
      if (disconnect.signal.aborted || res.destroyed) return;
      if (res.headersSent) res.destroy();
      else unavailable(502);
    } finally {
      res.off('close', onClose);
    }
  };
}

export default createServiceGateway();
