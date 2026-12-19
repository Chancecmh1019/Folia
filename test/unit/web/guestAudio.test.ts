import { describe, expect, it } from 'vitest';
import { onRequest } from '../../../functions/_middleware';
import { guestAudioResponse } from '../../../functions/guestAudio';

const host = 'https://folia-native-audio-qa.folia-one.pages.dev';
const track = { id: 'recording-a', title: 'Example title', artist: 'Example artist', durationMs: 212_000, file: 'catalog/a.m4a' };
const configured = { FOLIA_GUEST_AUDIO_ORIGIN: 'https://media.example.invalid', FOLIA_GUEST_AUDIO_CATALOG: JSON.stringify([track]) };
const call = (path: string, env = {}, method = 'GET') => guestAudioResponse(new Request(host + '/api/guest/' + path, { method }), env)!;

describe('Folia guest audio backend', () => {
    it('does not touch unrelated API routes or serve on production', () => {
        expect(guestAudioResponse(new Request(host + '/api/qq'), {})).toBeUndefined();
        expect(guestAudioResponse(new Request('https://folia-one.pages.dev/api/guest/status'), {})?.status).toBe(404);
    });
    it('exposes /api/guest through the actual Pages middleware without calling its Worker', async () => {
        const request = new Request(host + '/api/guest');
        const unexpected = async () => { throw new Error('unexpected upstream dispatch'); };
        const response = await onRequest({ request, env: { FOLIA_WORKER: { fetch: unexpected } }, next: unexpected });
        expect(await response.json()).toMatchObject({ service: 'folia-guest-audio', configured: true, catalogueSize: 10 });
    });
    it('allows guest routes only on the PR123 preview alias, not production', async () => {
        const alias = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev';
        const response = guestAudioResponse(new Request(alias + '/api/guest/status'), configured)!;
        expect(await response.json()).toMatchObject({ service: 'folia-guest-audio', configured: true, catalogueSize: 1 });
        expect(guestAudioResponse(new Request('https://other.folia-one.pages.dev/api/guest/status'), configured)!.status).toBe(404);
    });
    it('distinguishes a working backend from missing audio configuration', async () => {
        expect(await call('status').json()).toEqual({ service: 'folia-guest-audio', configured: false, catalogueSize: 0 });
        expect(call('resolve?id=recording-a').status).toBe(503);
    });
    it('searches on the operator catalogue without exposing file links', async () => {
        const body = await call('search?q=title%20artist', configured).json();
        expect(body.tracks).toEqual([{ id: 'recording-a', title: 'Example title', artist: 'Example artist', durationMs: 212_000 }]);
        expect(await call('search?q=unmatched', configured).json()).toEqual({ tracks: [] });
    });
    it('resolves only catalog IDs against the configured origin', async () => {
        expect(await call('resolve?id=recording-a', configured).json()).toEqual({
            id: 'recording-a', durationMs: 212_000, mediaUrl: 'https://media.example.invalid/catalog/a.m4a',
        });
        expect(call('resolve?id=other', configured).status).toBe(404);
        expect(call('resolve?id=https%3A%2F%2Fevil.example', configured).status).toBe(400);
    });
    it('rejects invalid configuration, traversal, duplicate IDs and short previews', () => {
        for (const tracks of [[{ ...track, file: '../a.m4a' }], [{ ...track, file: '//evil.example/a.m4a' }],
            [{ ...track, durationMs: 30_000 }], [track, track]]) {
            expect(call('search?q=a', { ...configured, FOLIA_GUEST_AUDIO_CATALOG: JSON.stringify(tracks) }).status).toBe(503);
        }
        expect(call('resolve?id=recording-a', { ...configured, FOLIA_GUEST_AUDIO_ORIGIN: 'https://user@media.example.invalid' }).status).toBe(503);
    });
    it('rejects writes and has no public configuration method', () => {
        expect(call('status', configured, 'POST').status).toBe(405);
        expect(call('config', configured).status).toBe(404);
    });
});
