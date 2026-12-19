import assert from 'node:assert/strict';
import test from 'node:test';
import { makeKuwoPreviewHandler, mediaAddress } from './provider.mjs';
import { createSource, manifest, foliaWebSource } from '../../public/_folia/kuwo-preview.mjs';
const origin = 'https://preview.example';
const env = { KUWO_PREVIEW_HOST: 'preview.example', KUWO_PREVIEW_SECRET: 'fixture only, not deployment configuration' };
const row = { rid: 'MUSIC_42', song: 'SWIM', singer: 'BTS', album: 'ARIRANG', time: 159 };
const publicMedia = 'http://kw-lv.kuwo.cn/example.mp3';
function harness(options = {}) {
    const calls = [];
    const handler = makeKuwoPreviewHandler(async (input, opts) => {
        const url = new URL(input);
        calls.push({ url, opts });
        if (url.hostname === 'oiapi.net') {
            return Response.json({ code: 1, data: url.searchParams.has('n')
                ? { ...row, ...options.changed, url: options.url ?? publicMedia }
                : { items: [row] } });
        }
        const headers = { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-0/' + (options.bytes ?? 2500000),
            'Content-Length': '1', ...(options.cors ? { 'access-control-allow-origin': origin } : {}) };
        return new Response(new Uint8Array([10]), { status: 206, headers });
    });
    const get = (path, overrides = {}, init) => handler(new Request(origin + '/api/kuwo-preview/' + path, init), { ...env, ...overrides });
    const search = async () => (await (await get('search?query=BTS+SWIM')).json()).items[0];
    const resolve = async (song, config) => get('resolve?selection=' + song.data.selection, config);
    return { calls, get, search, resolve };
}
test('the external Folium source passes search results to its own audio capability', async (t) => {
    assert.equal(foliaWebSource, 1);
    const h = harness({ cors: true });
    t.mock.method(globalThis, 'fetch', async (url) => h.get(String(url).split('/api/kuwo-preview/')[1]));
    const mod = createSource({ web: { apiBase: '/api/kuwo-preview' }, text: x => x, error: (code, desc) => { const e = new Error(desc); e.code = code; return e; } });
    assert.equal(mod.id, manifest.sources[0].id);
    const { items } = await mod.capabilities['search@1'].searchSongs('BTS SWIM', 10, 0);
    assert.equal(items[0].durationMs, 159000);
    assert.equal((await mod.capabilities['songs@1'].getSong('42')).title, 'SWIM');
    assert.equal((await mod.capabilities['playback.audio@1'].getAudioSource(items[0])).url, 'https://kw-lv.kuwo.cn/example.mp3');
});
test('a mismatched recording does not cause a media request', async () => {
    const h = harness({ changed: { singer: 'Another artist' } });
    assert.equal((await h.resolve(await h.search())).status, 409);
    assert.equal(h.calls.length, 2);
});
test('a short media file fails instead of pretending to be a full track', async () => {
    const h = harness({ bytes: 480000 });
    assert.equal((await (await h.resolve(await h.search())).json()).code, 'preview-only');
});
test('cross-origin audio is not relayed without explicit preview authorization', async () => {
    const h = harness();
    assert.equal((await h.resolve(await h.search())).status, 409);
});
test('an enabled relay only serves signed allowlisted audio and supports Range', async () => {
    const h = harness();
    const settings = { KUWO_PREVIEW_RELAY_AUTHORIZED: 'true' };
    const song = await h.search();
    const audio = await (await h.resolve(song, settings)).json();
    const path = audio.url.split('/api/kuwo-preview/')[1];
    assert.equal((await h.get(path + 'X', settings)).status, 403);
    assert.equal((await h.get(path, settings, { headers: { range: 'bytes=0-0,10-12' } })).status, 416);
    const valid = await h.get(path, settings, { headers: { range: 'bytes=0-0' } });
    assert.equal(valid.status, 206);
    assert.equal(h.calls.at(-1).opts.headers.Range, 'bytes=0-0');
    assert.equal(valid.headers.get('content-type'), 'audio/mpeg');
    assert.equal((await valid.arrayBuffer()).byteLength, 1);
});
test('no requests are made for missing deployment configuration or untrusted hosts', async () => {
    const h = harness({ url: 'http://kw-lv.kuwo.cn.attacker.test/data' });
    assert.equal((await h.get('search?query=BTS', { KUWO_PREVIEW_SECRET: '' })).status, 404);
    assert.equal(h.calls.length, 0);
    assert.equal((await h.resolve(await h.search())).status, 502);
    assert.equal(h.calls.length, 2);
    for (const addr of ['http://localhost/f', 'https://kw-lv.kuwo.cn:444/x', 'https://x@y.kw-lv.kuwo.cn/x', 'https://kw-lv.kuwo.cn/x%2fy']) assert.equal(mediaAddress(addr), null);
});
