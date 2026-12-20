import type { SongResult } from '../../types';
import type { PlaybackRoute } from '../../types/hifi';
import { isLocalPlaybackSong, isNavidromePlaybackSong, isStagePlaybackSong } from '../../utils/appPlaybackGuards';

// src/services/hifi/hifiEligibility.ts
// 一首歌該走哪套引擎：只有本地曲庫和（開了開關的）Navidrome 走 mpv，其餘一律留在 Web 引擎。

export type PlaybackKind = 'local' | 'navidrome' | 'online' | 'stage';

export type HifiRouteContext = {
    /** 桌面版且 preload 暴露了 window.electron.hifi。 */
    supported: boolean;
    /** 設定裡開了 HiFi。 */
    enabled: boolean;
    /** 設定裡允許 Navidrome 走 HiFi。 */
    navidromeEnabled: boolean;
    /** 找到了可用的 mpv。 */
    runtimeAvailable: boolean;
    /** 本次會話 mpv 連續當機，熔斷後整段會話回落 Web。 */
    circuitOpen: boolean;
    /** 這首歌在本次會話裡 HiFi 起播失敗過，已回落 Web。 */
    forcedWeb: boolean;
};

/** Stage 先判：Stage 推來的歌可能也帶著 isLocal 之類的欄位，但它的聲音不歸播放器管。 */
export const playbackKindOfSong = (song: SongResult): PlaybackKind => {
    if (isStagePlaybackSong(song)) return 'stage';
    if (isLocalPlaybackSong(song)) return 'local';
    if (isNavidromePlaybackSong(song)) return 'navidrome';
    return 'online';
};

export const resolvePlaybackRoute = (kind: PlaybackKind, context: HifiRouteContext): PlaybackRoute => {
    if (!context.supported || !context.enabled || !context.runtimeAvailable) return 'web';
    if (context.circuitOpen || context.forcedWeb) return 'web';
    if (kind === 'local') return 'hifi';
    if (kind === 'navidrome') return context.navidromeEnabled ? 'hifi' : 'web';
    return 'web';
};
