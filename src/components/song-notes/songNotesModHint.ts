import { useEffect } from 'react';
import { create } from 'zustand';
import { readStoredString, setStoredString } from '../../stores/storagePrimitives';
import { countMusicNotesModSongs } from './musicNotesModDatabase';

// src/components/song-notes/songNotesModHint.ts
// 「時刻」頁的一次性提示：這臺裝置上有「音樂筆記」模組的庫時，告訴使用者可以匯入（入口在設定 · 儲存與備份「備份與匯入」）。
// 使用者點了「去匯入」或「不再提示」，或者從模組匯入過一次，就不再提示（記在 localStorage）。一次啟動只看一次庫。

const HINT_KEY = 'song_notes_music_notes_hint';

type HintState = { done: boolean; count: number; checked: boolean };

const useHintStore = create<HintState>(() => ({ done: readStoredString(HINT_KEY) === 'done', count: 0, checked: false }));

export const markMusicNotesModHintDone = (): void => {
    try {
        setStoredString(HINT_KEY, 'done');
    } catch {
        // 存不上就只在這次啟動裡不再提示。
    }
    useHintStore.setState({ done: true });
};

/** 模組庫裡有幾首歌、還該不該提示：該提示時是歌數，否則 0。`enabled` 為 false 時不去看庫。 */
export const useMusicNotesModHint = (enabled: boolean): number => {
    const done = useHintStore(state => state.done);
    const count = useHintStore(state => state.count);
    useEffect(() => {
        if (!enabled || done || useHintStore.getState().checked) return;
        useHintStore.setState({ checked: true });
        void countMusicNotesModSongs().then(found => useHintStore.setState({ count: found }));
    }, [done, enabled]);
    return done ? 0 : count;
};
