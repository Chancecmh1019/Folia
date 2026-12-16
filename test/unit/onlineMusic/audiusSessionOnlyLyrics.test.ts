import { expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';

const db = vi.hoisted(() => ({
    getFromCacheWithMigration: vi.fn().mockResolvedValue(null),
    saveToCache: vi.fn(),
}));
vi.mock('@/services/db', () => db);

it('keeps the active Audius lyric selection only in app memory, not in the existing cache', async () => {
    const fixture: SongResult = {
        id: 'FixtureA', name: 'Fixture', album: { id: '', name: '' }, artists: [], durationMs: 1,
        sourceRef: { kind: 'online', providerId: 'audius', mediaId: 'FixtureA' },
    };
    const state = { lyricsSource: 'online' as const, hasOnlineOverride: true };
    const lyrics = await import('@/utils/onlineLyricsState');
    await lyrics.saveOnlineLyricsState(fixture, state);
    expect(await lyrics.loadOnlineLyricsState(fixture)).toMatchObject(state);
    expect(db.saveToCache).not.toHaveBeenCalled();
    expect(db.getFromCacheWithMigration).not.toHaveBeenCalled();
    vi.resetModules();
    expect(await (await import('@/utils/onlineLyricsState')).loadOnlineLyricsState(fixture)).toBeNull();
    const ordinary: SongResult = { ...fixture, sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'FixtureA' } };
    await lyrics.saveOnlineLyricsState(ordinary, state);
    expect(db.saveToCache).toHaveBeenCalledTimes(1);
});
