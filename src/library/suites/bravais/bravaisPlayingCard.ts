// src/library/suites/bravais/bravaisPlayingCard.ts
// 「從牆上播放」之後要保持展開的那張聚焦卡（實測意見回饋 fb3）：記的是層 key + 條目 key（不是 slot：回來時牆可能換了起點、
// 迴圈偏移，同一首在別的位置），回到這一層時展開正在播放的那首。全域性只記一份（同一時間只有一張聚焦卡）。
// 放 sessionStorage 而不是元件狀態：播放後進入播放頁 / Lattice，離開首頁約 350ms 後 stage 解除安裝（B1），回來時重新掛載。
// 每次都直接讀寫儲存，不在記憶體裡另存一份（與 bravaisLayoutMemory 同一個做法）。

export type BravaisPlayingCard = {
    /** 播放時所在的層（BravaisLayer.key）。 */
    layerKey: string;
    /** 播放的那一項（BravaisItem.key）。 */
    entryKey: string;
};

export const BRAVAIS_PLAYING_CARD_STORAGE_KEY = 'folia_bravais_playing_card:v1';

const storage = (): Storage | null => {
    try {
        return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    } catch {
        return null;
    }
};

/** 解析一份記錄；任何欄位壞了就當沒有。 */
export const parseBravaisPlayingCard = (raw: string | null): BravaisPlayingCard | null => {
    if (!raw) return null;
    try {
        const value = JSON.parse(raw) as Record<string, unknown>;
        if (!value || typeof value !== 'object') return null;
        const { layerKey, entryKey } = value;
        return typeof layerKey === 'string' && layerKey && typeof entryKey === 'string' && entryKey
            ? { layerKey, entryKey }
            : null;
    } catch {
        return null;
    }
};

export const readBravaisPlayingCard = (): BravaisPlayingCard | null => {
    try {
        return parseBravaisPlayingCard(storage()?.getItem(BRAVAIS_PLAYING_CARD_STORAGE_KEY) ?? null);
    } catch {
        return null;
    }
};

/** 從牆上播放了這一項（或回來時正在播放的換成了同一層裡的另一首）：記下它。 */
export const armBravaisPlayingCard = (layerKey: string, entryKey: string) => {
    try {
        storage()?.setItem(BRAVAIS_PLAYING_CARD_STORAGE_KEY, JSON.stringify({ layerKey, entryKey }));
    } catch {
        // 配額滿了或被停用：回來時不展開而已。
    }
};

/** 使用者自己收起了那張卡、或展開了別的歌：不再保持。 */
export const disarmBravaisPlayingCard = () => {
    try {
        storage()?.removeItem(BRAVAIS_PLAYING_CARD_STORAGE_KEY);
    } catch {
        // 同上。
    }
};
