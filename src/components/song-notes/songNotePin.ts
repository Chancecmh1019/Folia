import { create } from 'zustand';
import type { SongResult } from '../../types';
import i18n from '../../i18n/config';
import { selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { currentTime } from '../../stores/motionSignals';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { isStagePlaybackSong } from '../../utils/appPlaybackGuards';
import { formatNoteAt } from './songNotesModel';
import { writeSongComment } from './songNoteActions';

// src/components/song-notes/songNotePin.ts
// 「記下這個時刻」：膠囊右側可自定義槽位裡的一個動作（playerControlSlotActions 的 mark-moment），
// 不常駐在進度條上。點了記下此刻的位置，在按下的那個按鈕上方彈出一個小輸入框（SongNotePinHost 掛在 App 上，全域性一份）。
// 這裡只放狀態和入口，不帶元件，槽位模組引它不會把彈框的 React 樹和樣式一起拉進來。

export type SongNotePinPending = { song: SongResult; at: number; anchor: DOMRect };

type SongNotePinState = {
    pending: SongNotePinPending | null;
    /** 上一次是點空白處（輸入框失焦）取消的時刻：緊跟著的那一下點在槽位上，是想收起，不是再開一個。 */
    blurClosedAt: number;
};

export const useSongNotePinStore = create<SongNotePinState>(() => ({ pending: null, blurClosedAt: 0 }));

/** 螢幕上正在播的那首（自動混音過渡中是淡入的下一首）；舞臺歌不算。 */
export const playingNoteSong = (): SongResult | null => {
    const song = selectDisplaySong(usePlaybackStore.getState());
    return song && !isStagePlaybackSong(song) ? song : null;
};

/** 不彈框，直接在此刻留一道刻痕（命令面板的「記下這個時刻」，和拿不到按鈕位置的槽位）。 */
export const markSongMoment = () => {
    const song = playingNoteSong();
    if (!song) return;
    const at = currentTime.get();
    void writeSongComment(song, '', at).then(result => {
        if (result.ok) setStatusMessage({ type: 'success', text: i18n.t('songNotes.markedAt', { at: formatNoteAt(at) }) });
    });
};

/** 槽位按鈕點下：記下此刻，在 anchor 上方彈框。 */
export const openSongNotePin = (anchor?: DOMRect) => {
    const state = useSongNotePinStore.getState();
    if (state.pending) return;
    // 彈框開著時點這個按鈕：按下先讓輸入框失焦、取消收起，隨後的 click 不該再開一個新的。
    if (performance.now() - state.blurClosedAt < 400) return;
    if (!anchor) {
        markSongMoment();
        return;
    }
    const song = playingNoteSong();
    if (!song) return;
    useSongNotePinStore.setState({ pending: { song, at: currentTime.get(), anchor } });
};

export const closeSongNotePin = (byBlur: boolean) => {
    useSongNotePinStore.setState(byBlur ? { pending: null, blurClosedAt: performance.now() } : { pending: null });
};
