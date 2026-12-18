import { expect, it, vi } from 'vitest';
import { createAppleMusicPlayback } from '@/services/onlineMusic/web/appleMusicPlayback';

const song = { id: '6803792435', storefront: 'tw', durationMs: 212000, hasAuthorizedPlayback: true };
const make = () => {
    const sdk = {
        isAuthorized: true, storefrontId: 'tw', isPlaying: false,
        currentPlaybackTime: 0, currentPlaybackDuration: 212, playbackState: 0, nowPlayingItem: { id: '' },
        setQueue: vi.fn(async (input: { song: string; startPlaying: false }) => { sdk.nowPlayingItem = { id: input.song }; }),
        play: vi.fn(async () => { sdk.isPlaying = true; }),
        pause: vi.fn(async () => { sdk.isPlaying = false; }),
        stop: vi.fn(async () => { sdk.isPlaying = false; sdk.nowPlayingItem = { id: '' }; }),
        seekToTime: vi.fn(async (seconds: number) => { sdk.currentPlaybackTime = seconds; }),
    };
    return { sdk, player: createAppleMusicPlayback(() => sdk) };
};

it('queues the selected Coward recording and keeps playback, pause, seek, resume and end tied to that identity', async () => {
    const { sdk, player } = make();
    await player.start(song);
    expect(sdk.setQueue).toHaveBeenCalledExactlyOnceWith({ song: song.id, startPlaying: false });
    expect(player.status()).toMatchObject({ mediaId: song.id, playing: true, ended: false, partial: false });
    await player.pause(song.id);
    expect(player.status()).toMatchObject({ playing: false, ended: false });
    await player.seek(song.id, 95);
    expect(player.status()?.positionMs).toBe(95000);
    await player.resume(song.id);
    sdk.isPlaying = false;
    sdk.playbackState = 5;
    sdk.currentPlaybackTime = 212;
    expect(player.status()).toMatchObject({ playing: false, ended: true, durationMs: 212000 });
});

it('declines signed-out, catalog-ineligible, and different-storefront playback without adding a queue', async () => {
    const { sdk, player } = make();
    await expect(player.start({ ...song, storefront: 'us' })).rejects.toMatchObject({ code: 'different-storefront' });
    await expect(player.start({ ...song, hasAuthorizedPlayback: false })).rejects.toMatchObject({ code: 'not-playable' });
    sdk.isAuthorized = false;
    await expect(player.start(song)).rejects.toMatchObject({ code: 'authorization-required' });
    expect(sdk.setQueue).not.toHaveBeenCalled();
});

it('does not continue with a stale play after another user action stops the queued track', async () => {
    const { sdk, player } = make();
    let unblock!: () => void;
    sdk.setQueue.mockImplementationOnce(() => new Promise(resolve => { unblock = resolve; }));
    const first = player.start(song);
    const interrupted = expect(first).rejects.toMatchObject({ code: 'interrupted' });
    await Promise.resolve();
    expect(sdk.setQueue).toHaveBeenCalledOnce();
    const stopped = player.stop();
    unblock();
    await interrupted;
    await stopped;
    expect(sdk.play).not.toHaveBeenCalled();
    expect(player.status()).toBeNull();
});

it('rejects a preview reported by the SDK and never treats another track as the selected song', async () => {
    const { sdk, player } = make();
    sdk.currentPlaybackDuration = 30;
    await expect(player.start(song)).rejects.toMatchObject({ code: 'not-playable' });
    expect(sdk.stop).toHaveBeenCalledOnce();
    expect(player.status()).toBeNull();
    sdk.currentPlaybackDuration = 212;
    await player.start(song);
    sdk.nowPlayingItem = { id: '909090' };
    await expect(player.pause(song.id)).rejects.toMatchObject({ code: 'interrupted' });
    expect(player.status()).toBeNull();
});
