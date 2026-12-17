import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const hopByHop = new Set(['connection', 'content-length', 'host', 'keep-alive', 'transfer-encoding', 'upgrade']);

export function fromFetchHandler(handler) {
  return async (req, res, next) => {
    const disconnect = new AbortController();
    const onClose = () => { if (!res.writableFinished) disconnect.abort(); };
    res.once('close', onClose);
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (hopByHop.has(key) || value === undefined) continue;
        for (const entry of [].concat(value)) headers.append(key, entry);
      }
      const url = new URL('http://folia-service.invalid');
      const path = req.originalUrl.split('?')[0];
      const search = req.originalUrl.slice(path.length);
      url.pathname = path;
      url.search = search;
      const body = Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined;
      if (res.destroyed) return;
      const response = await handler(new Request(url, { method: req.method, headers, body, signal: disconnect.signal }));
      if (disconnect.signal.aborted || res.destroyed) {
        await response.body?.cancel();
        return;
      }
      res.status(response.status);
      for (const [key, value] of response.headers) {
        if (!hopByHop.has(key) && key !== 'set-cookie') res.setHeader(key, value);
      }
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader('set-cookie', cookies);
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
    } catch (error) {
      if (!disconnect.signal.aborted && !res.destroyed) next(error);
    } finally {
      res.off('close', onClose);
    }
  };
}

export function serviceError(_error, _req, res, next) {
  if (res.headersSent) return next(_error);
  res.status(_error.status === 413 ? 413 : _error.status === 400 ? 400 : 500)
    .set('Cache-Control', 'no-store').json({ error: 'Folia API request failed' });
}
