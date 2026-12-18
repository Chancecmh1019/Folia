import { strict as assert } from 'node:assert';
import test from 'node:test';
import { createSoundCloudCatalog } from './catalog.mjs';

const env = { FOLIA_SOUNDCLOUD_CATALOG: 'true', FOLIA_SOUNDCLOUD_CLIENT_ID: 'fixture_id', FOLIA_SOUNDCLOUD_CLIENT_SECRET: 'fixture_secret' };
const sample = { access: 'playable', title: 'Original recording', user: { username: 'Artist' },
    permalink_url: 'https://soundcloud.com/artist/recording', duration: 100000,
    stream_url: 'https://example.invalid/not-handled', download_url: 'https://example.invalid/not-handled' };

test('opt-in, server credentials and bounded query are required', async () => {
    assert.equal(createSoundCloudCatalog({ env: {} }), null);
    assert.equal(createSoundCloudCatalog({ env: { ...env, FOLIA_SOUNDCLOUD_CLIENT_SECRET: 'bad\nkey' } }), null);
    const search = createSoundCloudCatalog({ env, request() { throw new Error('no network expected'); } });
    assert.deepEqual(await search({ term: '' }), { kind: 'invalid-query' });
    assert.deepEqual(await search({ term: 'a'.repeat(161) }), { kind: 'invalid-query' });
    assert.deepEqual(await search({ term: 'song\nsecond' }), { kind: 'invalid-query' });
    assert.deepEqual(await search({ term: 'song', signal: AbortSignal.abort() }), { kind: 'cancelled' });
});

test('concurrent public catalog searches reuse a token, refresh once and expose no secrets or media URLs', async () => {
    let calls = 0;
    let searches = 0;
    let now = 0;
    const search = createSoundCloudCatalog({ env, clock: () => now, async request(url, options) {
        if (String(url) === 'https://secure.soundcloud.com/oauth/token') {
            calls++;
            assert.equal(options.redirect, 'error');
            if (calls === 1) {
                assert.equal(options.body.get('grant_type'), 'client_credentials');
                assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('fixture_id:fixture_secret').toString('base64'));
                assert.equal(options.body.has('client_secret'), false);
            } else {
                assert.equal(options.body.get('grant_type'), 'refresh_token');
                assert.equal(options.body.get('refresh_token'), 'refresh1');
                assert.equal(options.body.get('client_secret'), 'fixture_secret');
            }
            return Response.json({ access_token: 'token' + calls, refresh_token: 'refresh' + calls, expires_in: 3600 });
        }
        searches++;
        assert.equal(url.origin, 'https://api.soundcloud.com');
        assert.equal(url.pathname, '/tracks');
        assert.equal(url.searchParams.get('q'), '펜타곤 겁쟁이');
        assert.equal(url.searchParams.get('access'), 'playable');
        assert.equal(options.headers.Authorization, 'OAuth token' + calls);
        return Response.json({ collection: [sample, { ...sample, access: 'preview' },
            { ...sample, access: 'blocked' }, { ...sample, access: 'unknown' },
            { ...sample, permalink_url: 'https://example.invalid/artist/recording' }] });
    } });
    const pair = await Promise.all([search({ term: '펜타곤 겁쟁이' }), search({ term: '펜타곤 겁쟁이' })]);
    assert.equal(calls, 1);
    assert.deepEqual(pair[0], { kind: 'catalog', entries: [{ pageUrl: sample.permalink_url, title: sample.title, artist: 'Artist', durationMs: 100000 }] });
    now = 3_550_000;
    assert.deepEqual(await search({ term: '펜타곤 겁쟁이' }), pair[0]);
    assert.equal(calls, 2);
    assert.equal(searches, 3);
});

test('an upstream rate limit does not create a token request loop', async () => {
    let calls = 0;
    const search = createSoundCloudCatalog({ env, clock: () => 0, async request() {
        calls++;
        return Response.json({}, { status: 429, headers: { 'Retry-After': '120' } });
    } });
    assert.deepEqual(await search({ term: 'song' }), { kind: 'unavailable' });
    assert.deepEqual(await search({ term: 'song2' }), { kind: 'unavailable' });
    assert.equal(calls, 1);
});
