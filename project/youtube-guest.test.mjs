import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createYouTubeGuestSearch } from '../deploy/vercel/web-api/youtubeGuest.mjs';

const request = (q) => new Request(`https://folia.invalid/api/youtube-guest?q=${encodeURIComponent(q)}`);
const id = 'A1234567890';
const excluded = 'B1234567890';
test('uses official public music search, validates embed permission and does not expose the project key', async () => {
    const sent = [];
    const search = createYouTubeGuestSearch({
        readKey: () => 'fixture-server-key',
        fetchPublic: async (url, options) => {
            assert.equal(url.host, 'www.googleapis.com');
            assert.equal(options.credentials, 'omit');
            assert.equal(options.redirect, 'error');
            assert.equal(url.searchParams.get('key'), 'fixture-server-key');
            sent.push(url);
            return Response.json(url.pathname.endsWith('/search') ?
                { items: [{ id: { videoId: id } }, { id: { videoId: excluded } }] } :
                { items: [id, excluded].map((video, i) => ({
                    id: video, status: { privacyStatus: 'public', embeddable: i === 0 },
                    snippet: { title: 'Original title', channelTitle: 'Real uploader', liveBroadcastContent: 'none' },
                    contentDetails: { duration: 'PT3M24S' },
                })) });
        },
    });
    const first = await search(request('音楽'));
    assert.deepEqual(await first.json(), { items: [{ id, title: 'Original title', channel: 'Real uploader', duration: '3:24' }] });
    assert.equal(sent[0].searchParams.get('videoEmbeddable'), 'true');
    assert.equal(sent[0].searchParams.get('videoCategoryId'), '10');
    assert.equal((await search(request('音楽'))).status, 200);
    assert.equal(sent.length, 2);
    assert.equal((await search(request('another'))).status, 429);
});

test('distinguishes missing key, bad query, provider error and non-match', async () => {
    const noKey = createYouTubeGuestSearch({ readKey: () => undefined, fetchPublic: () => assert.fail('not configured') });
    assert.equal((await noKey(request('song'))).status, 503);
    const failure = createYouTubeGuestSearch({ readKey: () => 'key', fetchPublic: () => new Response(null, { status: 403 }) });
    assert.equal((await failure(request('a'.repeat(121)))).status, 400);
    assert.equal((await failure(request('song'))).status, 502);
    const empty = createYouTubeGuestSearch({ readKey: () => 'key', fetchPublic: () => Response.json({ items: [] }) });
    assert.deepEqual(await (await empty(request('song'))).json(), { items: [] });
});
