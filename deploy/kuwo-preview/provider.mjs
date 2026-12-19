const prefix = '/api/kuwo-preview/';
const apiOrigin = 'https://oiapi.net/api/Kuwo';
const cdn = 'kw-lv.kuwo.cn';
const pageSize = 20;
const utf8 = new TextEncoder();
const noStore = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const makeKey = (secret) => crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
async function sign(value, key) {
    const p = encode(utf8.encode(JSON.stringify(value)));
    return p + '.' + encode(await crypto.subtle.sign('HMAC', key, utf8.encode(p)));
}
async function verify(token, key, kind) {
    if (!token || !/^[\w-]{1,3000}\.[\w-]{43}$/.test(token)) return null;
    try {
        const [p, s] = token.split('.');
        if (!await crypto.subtle.verify('HMAC', key, decode(s), utf8.encode(p))) return null;
        const data = JSON.parse(new TextDecoder().decode(decode(p)));
        return data?.kind === kind && Number.isFinite(data.exp) && data.exp > Date.now() ? data : null;
    } catch { return null; }
}
const json = (data, status = 200) => Response.json(data, { status, headers: noStore });
const fail = (status, code, message) => json({ code, message }, status);
export function mediaAddress(raw) {
    try {
        const u = new URL(raw);
        if (!['http:', 'https:'].includes(u.protocol) || u.hostname !== cdn || u.port || u.username || u.password || u.hash
            || u.href.length > 1000 || /[\\%]/.test(u.pathname) || !/^\/[A-Za-z0-9_./-]+$/.test(u.pathname)) return null;
        u.protocol = 'https:';
        return u;
    } catch { return null; }
}
const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
const rid = value => String(value ?? '').trim().replace(/^MUSIC_/i, '');
const readable = (value, max = 180) => typeof value === 'string' ? value.trim().slice(0, max) : '';
function songItem(data) {
    const id = rid(data?.rid);
    const title = readable(data?.song);
    const artist = readable(data?.singer);
    const album = readable(data?.album);
    const duration = Number(data?.time);
    if (!/^\d{1,22}$/.test(id) || !title || !artist) return null;
    return { id, title, artists: [{ id: artist, name: artist, ref: false }],
        ...(album ? { album: { id: album, name: album, ref: false } } : {}),
        ...(Number.isFinite(duration) && duration > 0 && duration < 3600 ? { durationMs: Math.round(duration * 1000) } : {}) };
}
const isMatch = (item, original) => item?.id === original.id
    && normalize(item?.title) === normalize(original.title)
    && normalize(item?.artists?.[0]?.name) === normalize(original.artist)
    && (!original.album || normalize(item?.album?.name) === normalize(original.album))
    && (!original.durationMs || (item.durationMs && Math.abs(item.durationMs - original.durationMs) <= 3000));
class UpstreamError extends Error {
    constructor(stage, status) {
        super('Kuwo upstream failed');
        this.stage = stage;
        this.status = status;
    }
}
export function makeKuwoPreviewHandler(fetcher = fetch) {
    async function upstream(query) {
        const url = new URL(apiOrigin);
        url.search = new URLSearchParams(query).toString();
        let response;
        try {
            response = await fetcher(url, { redirect: 'manual', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(18000) });
        } catch (error) {
            throw new UpstreamError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'transport');
        }
        if (!response.ok) {
            await response.body?.cancel().catch(() => {});
            throw new UpstreamError(response.status >= 300 && response.status < 400 ? 'redirect' : 'http', response.status);
        }
        let body;
        try { body = await response.json(); }
        catch { throw new UpstreamError('invalid-json', response.status); }
        if (Number(body?.code) !== 1) throw new UpstreamError('api-response', response.status);
        return body.data;
    }
    return async (request, env) => {
        const url = new URL(request.url);
        if (env.KUWO_PREVIEW_HOST !== url.hostname || typeof env.KUWO_PREVIEW_SECRET !== 'string' || env.KUWO_PREVIEW_SECRET.length < 32)
            return fail(404, 'unavailable', '酷我測試音源未啟用。');
        if (request.headers.get('sec-fetch-site') === 'cross-site') return fail(403, 'not-public', '此音源僅供本測試站使用。');
        const op = url.pathname.slice(prefix.length);
        if (!['GET', 'HEAD'].includes(request.method) || (request.method === 'HEAD' && op !== 'stream'))
            return fail(405, 'unavailable', '不支援此請求方式。');
        const key = await makeKey(env.KUWO_PREVIEW_SECRET);
        try {
            if (op === 'search') {
                const msg = readable(url.searchParams.get('query'), 100);
                const limit = Math.min(pageSize, Math.max(1, Number(url.searchParams.get('limit')) || pageSize));
                const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
                if (msg.length < 2 || !Number.isSafeInteger(offset) || offset >= 200 || !Number.isSafeInteger(limit))
                    return json({ items: [], hasMore: false });
                const page = String(Math.floor(offset / pageSize) + 1), start = offset % pageSize;
                const result = await upstream({ msg, page, limit: String(pageSize) });
                const rows = Array.isArray(result) ? result : result?.items;
                if (!Array.isArray(rows)) return fail(502, 'invalid-response', '酷我曲庫未回傳搜尋清單。');
                const shown = rows.slice(start, start + limit);
                const items = [];
                for (const [i, row] of shown.entries()) {
                    const song = songItem(row);
                    if (!song) continue;
                    const selection = await sign({ kind: 'selection', msg, page, n: start + i + 1, id: song.id,
                        title: song.title, artist: song.artists[0].name, album: song.album?.name,
                        durationMs: song.durationMs, exp: Date.now() + 24 * 60 * 60 * 1000 }, key);
                    items.push({ ...song, data: { selection } });
                }
                return json({ items, hasMore: start + shown.length < rows.length || rows.length === pageSize, nextOffset: offset + shown.length });
            }
            if (op === 'resolve') {
                const selection = await verify(url.searchParams.get('selection'), key, 'selection');
                if (!selection) return fail(400, 'not-playable', '曲目選取已過期，請重新搜尋。');
                const track = await upstream({ msg: selection.msg, page: selection.page, limit: String(pageSize), n: String(selection.n), br: '7' });
                if (!isMatch(songItem(track), selection)) return fail(409, 'not-playable', '音源回傳不同錄音，已停止播放。');
                const media = mediaAddress(track?.url);
                if (!media) return fail(502, 'not-playable', '這首歌沒有可用的 HTTPS 酷我音訊。');
                let probe;
                try {
                    probe = await fetcher(media, { redirect: 'manual', headers: { Range: 'bytes=0-0', Origin: url.origin }, signal: AbortSignal.timeout(15000) });
                } catch (error) {
                    throw new UpstreamError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'media-timeout' : 'media-transport');
                }
                if (!probe.ok) {
                    await probe.body?.cancel().catch(() => {});
                    throw new UpstreamError(probe.status >= 300 && probe.status < 400 ? 'media-redirect' : 'media-http', probe.status);
                }
                const allowed = probe.headers.get('access-control-allow-origin');
                const bytes = Number((probe.headers.get('content-range') ?? '').split('/')[1] || probe.headers.get('content-length'));
                const ready = [200, 206].includes(probe.status) && /^audio\//i.test(probe.headers.get('content-type') ?? '')
                    && Number.isFinite(bytes) && bytes > 0 && bytes <= 25 * 1024 * 1024;
                await probe.body?.cancel().catch(() => {});
                if (!ready) return fail(502, 'not-playable', '酷我未回傳可用音訊。');
                if (selection.durationMs && bytes < selection.durationMs * 8)
                    return fail(409, 'preview-only', '音訊過短，可能是試聽片段；不會以全曲播放。');
                if (allowed === '*' || allowed === url.origin) return json({ url: media.href, quality: 'standard' });
                if (env.KUWO_PREVIEW_RELAY_AUTHORIZED !== 'true')
                    return fail(409, 'unavailable', '上游未開放網頁跨來源播放；測試站尚未啟用音訊轉送。');
                const expiresAt = Date.now() + 15 * 60 * 1000;
                const ticket = await sign({ kind: 'stream', media: media.href, exp: expiresAt }, key);
                return json({ url: new URL(prefix + 'stream?ticket=' + ticket, url.origin).href, expiresAt, quality: 'standard' });
            }
            if (op === 'stream' && env.KUWO_PREVIEW_RELAY_AUTHORIZED === 'true') {
                const ticket = await verify(url.searchParams.get('ticket'), key, 'stream');
                const media = ticket && mediaAddress(ticket.media);
                if (!media) return fail(403, 'not-public', '音訊連結無效或已過期。');
                const range = request.headers.get('range');
                if (range && !/^bytes=(?:[0-9]{1,9}-[0-9]{0,9}|-[0-9]{1,9})$/.test(range))
                    return fail(416, 'not-playable', '音訊分段格式無效。');
                let upstream;
                try {
                    upstream = await fetcher(media, { method: request.method, redirect: 'manual',
                        headers: { Origin: url.origin, ...(range ? { Range: range } : {}) },
                        signal: AbortSignal.timeout(20000) });
                } catch (error) {
                    throw new UpstreamError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'stream-timeout' : 'stream-transport');
                }
                if (upstream.status === 416) {
                    await upstream.body?.cancel().catch(() => {});
                    return new Response(null, { status: 416, headers: noStore });
                }
                if (!upstream.ok) {
                    await upstream.body?.cancel().catch(() => {});
                    throw new UpstreamError(upstream.status >= 300 && upstream.status < 400 ? 'stream-redirect' : 'stream-http', upstream.status);
                }
                const total = Number((upstream.headers.get('content-range') ?? '').split('/')[1] || upstream.headers.get('content-length'));
                if (![200, 206].includes(upstream.status) || !/^audio\//i.test(upstream.headers.get('content-type') ?? '')
                    || !Number.isFinite(total) || total <= 0 || total > 25 * 1024 * 1024) {
                    await upstream.body?.cancel().catch(() => {});
                    return fail(502, 'not-playable', '酷我音訊無法轉送。');
                }
                const headers = new Headers(noStore);
                for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
                    const value = upstream.headers.get(name); if (value !== null) headers.set(name, value);
                }
                return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers });
            }
            return fail(404, 'unavailable', '找不到酷我測試介面。');
        } catch (error) {
            if (error instanceof UpstreamError) {
                return json({ code: 'network', message: '酷我取音服務沒有正常回應，請稍後再試。',
                    upstream: { stage: error.stage, ...(error.status ? { status: error.status } : {}) } },
                error.stage.endsWith('timeout') ? 504 : 502);
            }
            return fail(502, 'network', '酷我取音服務沒有正常回應，請稍後再試。');
        }
    };
}
