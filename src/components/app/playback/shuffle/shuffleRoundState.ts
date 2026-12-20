import { getStoredString, setStoredString } from '../../../../stores/storagePrimitives';
import type { ShuffleRoundState } from './shuffleRound';

// src/components/app/playback/shuffle/shuffleRoundState.ts
// 「一輪不重複」記著的那一輪，存在本機（重啟後接著同一輪）。只記一輪：最近一次按輪洗出來的那隊歌。

export const SHUFFLE_ROUND_STATE_KEY = 'folia_shuffle_round';

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/** 讀記著的那一輪；沒有、或存的東西認不出來時為 null。 */
export const readShuffleRoundState = (): ShuffleRoundState | null => {
    try {
        const raw = getStoredString(SHUFFLE_ROUND_STATE_KEY, '');
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null) return null;
        const { fingerprint, orderHash, played } = parsed as Record<string, unknown>;
        if (typeof fingerprint !== 'string' || typeof orderHash !== 'string' || !isStringArray(played)) return null;
        return { fingerprint, orderHash, played };
    } catch {
        return null;
    }
};

/** 寫下這一輪。存不下（配額滿、儲存不可用）只記一行日誌：一輪記不住不該讓切歌或洗牌失敗。 */
export const writeShuffleRoundState = (state: ShuffleRoundState): void => {
    try {
        setStoredString(SHUFFLE_ROUND_STATE_KEY, JSON.stringify(state));
    } catch (error) {
        console.warn('[ShuffleRound] Could not save the round', error);
    }
};
