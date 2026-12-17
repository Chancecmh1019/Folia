const assert = require('node:assert/strict');
const { test } = require('node:test');

test('protected catalog maps songs from an exact fixed route without exposing private or playable URL fields', async () => {
  const { createProtectedMusicCatalog } = await import('../api/protected-music-catalog.js');
  const search = createProtectedMusicCatalog({ origin: 'https://catalog.example', request: async (url, init) => {
    assert.equal(url.origin, 'https://catalog.example');
    assert.equal(url.pathname, '/api/v1/music/search');
    assert.deepEqual(Object.fromEntries(url.searchParams), { q: '夜空', type: 'song', sources: 'netease' });
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.deepEqual(init.headers, { Accept: 'application/json' });
    return Response.json({ code: 200, data: { type: 'song', songs: [
      { id: '5', name: '夜空', artist: '測試歌手', album: '測試專輯', duration: 180, source: 'netease', url: 'https://example.invalid/audio', extra: { private: 'private' } },
      { id: '6', name: 'Other source', source: 'qq' },
    ] } });
  } });
  assert.deepEqual(await search({ keyword: '夜空', source: 'netease' }), { kind: 'metadata-only',
    entries: [{ id: '5', title: '夜空', source: 'netease', kind: 'song', artist: '測試歌手', album: '測試專輯', durationSeconds: 180 }] });
});

test('catalog refuses share links, unconfigured or credentialed origins, and unapproved sources', async () => {
  const { createProtectedMusicCatalog } = await import('../api/protected-music-catalog.js');
  const request = () => assert.fail('must not call the backend');
  const search = createProtectedMusicCatalog({ origin: 'https://catalog.example', request });
  for (const q of [{ keyword: 'https://music.example/track', source: 'netease' }, { keyword: 'track', source: 'qq' }, { keyword: 'track', source: 'netease', kind: 'stream' }]) {
    assert.equal((await search(q)).kind, 'invalid-query');
  }
  assert.equal((await createProtectedMusicCatalog({ origin: 'https://name@catalog.example', request })({ keyword: 'track', source: 'netease' })).kind, 'unconfigured');
});

test('catalog reports throttling and ambiguous emptiness separately from a valid empty list', async () => {
  const { createProtectedMusicCatalog } = await import('../api/protected-music-catalog.js');
  const outcome = async response => createProtectedMusicCatalog({ origin: 'https://catalog.example', request: async () => response })({ keyword: 'record', source: 'kuwo', kind: 'album' });
  assert.equal((await outcome(new Response(null, { status: 429 }))).kind, 'throttled');
  assert.equal((await outcome(Response.json({ code: 200, data: { type: 'album', albums: null } }))).kind, 'unconfirmed-empty');
  assert.deepEqual(await outcome(Response.json({ code: 200, data: { type: 'album', albums: [] } })), { kind: 'metadata-only', entries: [] });
});
