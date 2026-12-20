import type { LocalSong, SongResult } from '../../../src/types';
import type { NavidromeSong } from '../../../src/types/navidrome';
import type { HomeSurfaceProps } from '../../../src/components/app/home/homeSurfaceTypes';
import { getPlaybackSongKey } from '../../../src/utils/appPlaybackGuards';
import { setStatusMessage } from '../../../src/stores/useStatusMessageStore';
import { recordProbeCall } from './probeLog';

// dev/probes/libraryBehavior/probeSurfaceCallbacks.ts
// 兩個行為探針（集合詳情 libraryBehavior、首頁 homeBehavior）共用的「假 App」回撥：播放、入隊、狀態訊息
// 全部只記賬不執行。宿主與首頁拿到的是同一組回撥，所以兩邊的斷言讀的是同一本賬。

export const probeSongKeys = (songs: SongResult[] | undefined): string[] => (songs ?? []).map(getPlaybackSongKey);

export type ProbeSurfaceCallbacks = Pick<
    HomeSurfaceProps,
    | 'onPlaySong'
    | 'onPlayAll'
    | 'onAddAllToQueue'
    | 'onAddSongToQueue'
    | 'onAddLocalSongToQueue'
    | 'onAddNavidromeSongsToQueue'
    | 'onStatusMessage'
    | 'onBackToPlayer'
    | 'onTogglePlayback'
    | 'onEnterPlaybackView'
>;

/**
 * 整批入隊的「假佇列」：照應用的播放控制器（usePlaybackQueueController.addOnlineSongsToQueue）的契約——
 * 已經在佇列裡的歌不再加，返回真正加進去的條數；沒要求靜默時自己在全域性 toast 通道上彈一條提示
 * （控制器彈的是 status.added_to_play_queue；這裡用固定的探針文案，用例一眼能分出是誰彈的）。用例用 seedProbeQueue 預置佇列，製造「加進去的比交來的少」。
 */
const probeQueue = new Set<string>();
export const PROBE_QUEUE_TOAST_TEXT = 'probe: added to play queue';

export const resetProbeQueue = (): void => probeQueue.clear();
export const seedProbeQueue = (keys: string[]): void => {
    keys.forEach(key => probeQueue.add(key));
};

/** 一組只記賬的播放 / 入隊 / 狀態訊息回撥（模組級常量即可，身份穩定）。 */
export const PROBE_SURFACE_CALLBACKS: ProbeSurfaceCallbacks = {
    onPlaySong: (song, queue, isFmCall) => recordProbeCall({
        kind: 'playSong',
        ids: probeSongKeys([song]),
        queueIds: probeSongKeys(queue),
        ...(isFmCall ? { isFm: true } : {}),
    }),
    onPlayAll: (songs, _from, options) => recordProbeCall({
        kind: 'playAll',
        ids: probeSongKeys(songs),
        ...(options?.shuffle ? { shuffle: true } : {}),
    }),
    onAddAllToQueue: (songs, options) => {
        const keys = probeSongKeys(songs);
        const added = keys.filter(key => !probeQueue.has(key));
        added.forEach(key => probeQueue.add(key));
        recordProbeCall({
            kind: 'addAllToQueue',
            ids: keys,
            accepted: added.length,
            ...(options?.suppressToast ? { suppressToast: true } : {}),
        });
        if (added.length > 0 && !options?.suppressToast) {
            setStatusMessage({ type: 'success', text: PROBE_QUEUE_TOAST_TEXT, nonce: Date.now(), durationMs: 1200 });
        }
        return added.length;
    },
    onAddSongToQueue: song => recordProbeCall({ kind: 'addSongToQueue', ids: probeSongKeys([song]) }),
    onAddLocalSongToQueue: (song: LocalSong) => recordProbeCall({ kind: 'addLocalSongToQueue', ids: [song.id] }),
    onAddNavidromeSongsToQueue: (songs: NavidromeSong[]) => recordProbeCall({
        kind: 'addNavidromeSongsToQueue',
        ids: songs.map(song => song.navidromeData?.id ?? String(song.id)),
    }),
    onStatusMessage: message => recordProbeCall({ kind: 'statusMessage', ids: [], text: message.text, status: message.type }),
    onBackToPlayer: () => recordProbeCall({ kind: 'backToPlayer', ids: [] }),
    // fb3：只記賬（播放狀態由用例經 __homeProbe.setNowPlaying 擺）。
    onTogglePlayback: () => recordProbeCall({ kind: 'togglePlayback', ids: [] }),
    onEnterPlaybackView: () => recordProbeCall({ kind: 'enterPlaybackView', ids: [] }),
};
