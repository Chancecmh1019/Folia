import { useCallback } from 'react';
import type { SongResult } from '../../../../types';
import { PlayerState } from '../../../../types';
import type { LibraryPlaybackPort } from '../../../core/shared/ports.contract';
import { selectDisplayPlayerState, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { usePlaybackEntryViewStore } from '../../../../stores/usePlaybackEntryViewStore';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';

// src/library/suites/grid/shared/useGridStayPlayback.ts
// 實測意見回饋 fb3：「播放後進入的檢視」是「留在原處」時，點卡片播放不跳轉（跳轉本身由應用的 navigateToPlaybackView 跳過），
// 網格要自己顯示「這首正在播放」：正在播放的那首的卡片播放鍵變成暫停 / 繼續（宿主的播放開關），再點就切換播放狀態，
// 而不是重新「立即播放」。另外兩個值下行為不變（點了就離開網格，回來再點仍是立即播放並跳轉）。
// 只訂閱三個離散值（設定是不是 stay、正在播放的播放鍵、播放 / 暫停），播放進度不會讓網格重渲染。

export type GridPlaybackMark = 'playing' | 'paused';

export const useGridStayPlayback = (playTrack: (track: SongResult, queue: SongResult[]) => void, port: Pick<LibraryPlaybackPort, 'togglePlayback'>) => {
    const isStay = usePlaybackEntryViewStore(state => state.playbackEntryView === 'stay');
    const currentKey = usePlaybackStore(state => (state.currentSong ? getPlaybackSongKey(state.currentSong) : null));
    const isPlaying = usePlaybackStore(state => selectDisplayPlayerState(state) === PlayerState.PLAYING);
    const toggle = port.togglePlayback;
    /** 卡片要畫成暫停 / 繼續的那首（只有「留在原處」且宿主給了播放開關時才有）。 */
    const markedKey = isStay && toggle ? currentKey : null;

    const markFor = useCallback((track: SongResult | undefined): GridPlaybackMark | null => (
        markedKey && track && getPlaybackSongKey(track) === markedKey ? (isPlaying ? 'playing' : 'paused') : null
    ), [isPlaying, markedKey]);

    /**
     * 卡片的「播放」：正在播放的那首（留在原處時）切換播放狀態，其餘照舊交給播放埠。點的那一刻直讀 store：
     * PolaroidCard 的 memo 比較不看 onSelect，卡片手裡可能是早先渲染的閉包，判斷不能依賴渲染時的值。
     */
    const selectTrack = useCallback((track: SongResult, queue: SongResult[]) => {
        const current = usePlaybackStore.getState().currentSong;
        if (
            toggle
            && usePlaybackEntryViewStore.getState().playbackEntryView === 'stay'
            && current
            && getPlaybackSongKey(current) === getPlaybackSongKey(track)
        ) {
            toggle();
            return;
        }
        playTrack(track, queue);
    }, [playTrack, toggle]);

    return { markFor, selectTrack };
};
