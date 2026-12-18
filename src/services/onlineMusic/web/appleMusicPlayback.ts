import type { AppleMusicCatalogSong } from './appleMusicKit';

export interface MusicKitPlaybackSurface {
    readonly isAuthorized: boolean;
    readonly storefrontId?: string;
    readonly isPlaying?: boolean;
    readonly currentPlaybackTime?: number;
    readonly currentPlaybackDuration?: number;
    readonly playbackState?: number;
    readonly nowPlayingItem?: { readonly id?: string; readonly attributes?: { readonly playParams?: { readonly catalogId?: string } } };
    setQueue?(options: { song: string; startPlaying: false }): Promise<unknown>;
    play?(): Promise<unknown>;
    pause?(): Promise<unknown>;
    stop?(): Promise<unknown>;
    seekToTime?(seconds: number): Promise<unknown>;
}
export type AppleMusicPlaybackFailure = 'authorization-required' | 'unsupported' | 'not-playable' | 'different-storefront' | 'interrupted';
export class AppleMusicPlaybackError extends Error {
    constructor(readonly code: AppleMusicPlaybackFailure) {
        super('Apple Music playback: ' + code);
        this.name = 'AppleMusicPlaybackError';
    }
}
type Selection = Pick<AppleMusicCatalogSong, 'id' | 'storefront' | 'durationMs' | 'hasAuthorizedPlayback'>;
type Status = {
    mediaId: string;
    positionMs: number;
    durationMs: number;
    playing: boolean;
    ended: boolean;
    /** Shorter than the selected catalog recording. Do not interpret this status as a full-track pass. */
    partial: boolean;
};
const itemId = (surface: MusicKitPlaybackSurface) => surface.nowPlayingItem?.attributes?.playParams?.catalogId || surface.nowPlayingItem?.id;
const toMs = (sec: unknown) => typeof sec === 'number' && Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;

export function createAppleMusicPlayback(getSurface: () => MusicKitPlaybackSurface | undefined) {
    let tail: Promise<unknown> = Promise.resolve();
    let revision = 0;
    let selected: Selection | undefined;
    const enqueue = <T,>(run: () => Promise<T>) => {
        const result = tail.then(run);
        tail = result.catch(() => {});
        return result;
    };
    const checked = (request: number) => {
        if (request !== revision) throw new AppleMusicPlaybackError('interrupted');
        const surface = getSurface();
        if (!surface?.isAuthorized) throw new AppleMusicPlaybackError('authorization-required');
        return surface;
    };
    const selectedSurface = (request: number, id: string) => {
        const surface = checked(request);
        if (selected?.id !== id || itemId(surface) !== id) throw new AppleMusicPlaybackError('interrupted');
        return surface;
    };
    const snapshot = (): Status | null => {
        const surface = getSurface();
        if (!surface?.isAuthorized || !selected || itemId(surface) !== selected.id) return null;
        const positionMs = toMs(surface.currentPlaybackTime);
        const durationMs = toMs(surface.currentPlaybackDuration);
        // MusicKit's reported duration may describe a preview. Do not silently substitute the catalog duration.
        const partial = durationMs > 0 && selected.durationMs > 0 && durationMs + 3000 < selected.durationMs;
        return {
            mediaId: selected.id, positionMs, durationMs, partial,
            playing: surface.isPlaying === true,
            ended: !partial && !surface.isPlaying && (surface.playbackState === 5 || surface.playbackState === 10),
        };
    };
    return {
        start(song: Selection) {
            if (!/^\d{1,20}$/u.test(song.id) || !song.hasAuthorizedPlayback) {
                return Promise.reject(new AppleMusicPlaybackError('not-playable'));
            }
            const requested = ++revision;
            selected = undefined;
            return enqueue(async () => {
                const sdk = checked(requested);
                if (sdk.storefrontId?.toLowerCase() !== song.storefront) throw new AppleMusicPlaybackError('different-storefront');
                if (!sdk.setQueue || !sdk.play) throw new AppleMusicPlaybackError('unsupported');
                await sdk.setQueue({ song: song.id, startPlaying: false });
                checked(requested);
                selected = song;
                try {
                    await sdk.play();
                    checked(requested);
                    const status = snapshot();
                    if (status?.partial) {
                        await sdk.stop?.();
                        throw new AppleMusicPlaybackError('not-playable');
                    }
                } catch (error) {
                    if (requested === revision) selected = undefined;
                    throw error;
                }
            });
        },
        pause(id: string) {
            const request = revision;
            return enqueue(async () => {
                const surface = selectedSurface(request, id);
                if (!surface.pause) throw new AppleMusicPlaybackError('unsupported');
                await surface.pause();
            });
        },
        resume(id: string) {
            const request = revision;
            return enqueue(async () => {
                const surface = selectedSurface(request, id);
                if (!surface.play) throw new AppleMusicPlaybackError('unsupported');
                await surface.play();
            });
        },
        seek(id: string, seconds: number) {
            const request = revision;
            return enqueue(async () => {
                const surface = selectedSurface(request, id);
                if (!surface.seekToTime) throw new AppleMusicPlaybackError('unsupported');
                const realDuration = toMs(surface.currentPlaybackDuration);
                if (!Number.isFinite(seconds) || seconds < 0 || realDuration <= 0 || seconds * 1000 >= realDuration || snapshot()?.partial) {
                    throw new AppleMusicPlaybackError('not-playable');
                }
                await surface.seekToTime(seconds);
            });
        },
        stop() {
            ++revision;
            selected = undefined;
            return enqueue(async () => { await getSurface()?.stop?.(); });
        },
        status: snapshot,
    };
}
