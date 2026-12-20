import { shuffledCopy } from '../../../../utils/shuffledCopy';

// src/components/app/playback/shuffle/shuffleRound.ts
// 「一輪不重複」的洗牌規則（純函式）。開關開啟時，打亂佇列、合集與歌手頁的隨機播放都按輪洗：一輪裡聽過的歌排到
// 沒聽過的後面，整輪都聽過了就清零重來。「這一輪」認的是一隊歌本身：洗的時候記下這隊歌的集合（指紋）和洗出來的
// 順序（順序的雜湊），之後只有佇列還是這個順序時才接著記聽過哪些（見 useShuffleRoundTracking）；同一批歌再洗一次
// （再點一次隨機播放同一個歌單）就接著上一輪。

/** 記著的那一輪：哪批歌（指紋）、洗出來的順序（雜湊）、這一輪已經聽過的（playback key）。 */
export type ShuffleRoundState = {
    fingerprint: string;
    orderHash: string;
    played: string[];
};

const FNV_OFFSET = 0x811c9dc5;
const fnv = (hash: number, key: string): number => {
    let next = hash;
    for (let index = 0; index < key.length; index += 1) next = Math.imul(next ^ key.charCodeAt(index), 0x01000193);
    // 分隔符：["ab", "c"] 與 ["a", "bc"] 不撞。
    return Math.imul(next ^ 0xff, 0x01000193);
};
const hashKeys = (keys: readonly string[]): string => `${keys.length}:${(keys.reduce(fnv, FNV_OFFSET) >>> 0).toString(16)}`;

/** 一批歌的指紋：與順序無關，歌多一首、少一首、換一首都會變。 */
export const queueFingerprint = (keys: readonly string[]): string => hashKeys([...keys].sort());

/** 一隊歌的順序雜湊：同一批歌換了順序也會變。存它而不是整份順序，免得長佇列每次切歌都寫一大串。 */
export const queueOrderHash = (keys: readonly string[]): string => hashKeys(keys);

/** 這隊歌是不是記著的那一輪洗出來的、而且還是洗出來的順序（拖動、增刪過就不再算，等下一次洗）。 */
export const isRoundQueue = (state: ShuffleRoundState | null, keys: readonly string[]): state is ShuffleRoundState => (
    state !== null && state.orderHash === queueOrderHash(keys)
);

/**
 * 按輪洗一隊歌。`pinnedIndex` 那一首（正在播的）釘在最前、算作已聽；沒有就傳 -1（合集的隨機播放：新佇列從
 * 隨機的一首開始）。同一批歌接著 `state` 那一輪，沒聽過的洗在前、聽過的洗在後；整輪都聽過（或換了一批歌）就從
 * 新的一輪開始，全部均勻洗。「整輪」只算 `counts` 說算的歌（能播的；播不了的永遠輪不到，不能攔住一輪）。
 */
export const shuffleForRound = <T>({
    songs,
    keyOf,
    pinnedIndex,
    state,
    counts = () => true,
    random = Math.random,
}: {
    songs: readonly T[];
    keyOf: (song: T) => string;
    pinnedIndex: number;
    state: ShuffleRoundState | null;
    counts?: (song: T) => boolean;
    random?: () => number;
}): { queue: T[]; state: ShuffleRoundState; newRound: boolean } => {
    const keys = songs.map(keyOf);
    const fingerprint = queueFingerprint(keys);
    const pinned = pinnedIndex >= 0 && pinnedIndex < songs.length ? songs[pinnedIndex] : null;
    const pinnedKey = pinned === null ? null : keys[pinnedIndex];
    const played = new Set(state?.fingerprint === fingerprint ? state.played : []);
    if (pinnedKey !== null) played.add(pinnedKey);
    const rest = songs.filter((_, index) => index !== pinnedIndex);

    const counted = songs.filter(counts).map(keyOf);
    const newRound = counted.length > 0 && counted.every(key => played.has(key));
    let ordered: T[];
    if (newRound) {
        played.clear();
        if (pinnedKey !== null) played.add(pinnedKey);
        ordered = shuffledCopy(rest, random);
    } else {
        const fresh = rest.filter(song => !played.has(keyOf(song)));
        const heard = rest.filter(song => played.has(keyOf(song)));
        ordered = [...shuffledCopy(fresh, random), ...shuffledCopy(heard, random)];
    }
    const queue = pinned === null ? ordered : [pinned, ...ordered];
    return {
        queue,
        state: { fingerprint, orderHash: queueOrderHash(queue.map(keyOf)), played: keys.filter(key => played.has(key)) },
        newRound,
    };
};

/**
 * 切歌時這一輪該做什麼：不是記著的那一隊（或這首不在隊裡）就什麼都不做；記下這首聽過了，能播的都聽過了且是列表
 * 迴圈，就整隊重洗；否則只在有變化時寫回。`countedKeys` 是這隊裡能播的歌。除了正在播的這首再沒有能播的歌時不重洗：
 * 重洗出的新一輪也只有這首算聽過，一洗完又是「整輪聽完」，會無限重洗下去。
 */
export const decideRoundStep = ({
    state,
    keys,
    currentKey,
    countedKeys,
    loopMode,
}: {
    state: ShuffleRoundState | null;
    keys: readonly string[];
    currentKey: string;
    countedKeys: readonly string[];
    loopMode: 'off' | 'all' | 'one';
}): { kind: 'none' } | { kind: 'write'; state: ShuffleRoundState } | { kind: 'reshuffle' } => {
    if (!isRoundQueue(state, keys) || !keys.includes(currentKey)) return { kind: 'none' };
    const played = state.played.includes(currentKey) ? state.played : [...state.played, currentKey];
    const heard = new Set(played);
    const complete = countedKeys.length > 0 && countedKeys.every(key => heard.has(key));
    const othersCounted = countedKeys.some(key => key !== currentKey);
    if (complete && loopMode === 'all' && othersCounted) return { kind: 'reshuffle' };
    return played === state.played ? { kind: 'none' } : { kind: 'write', state: { ...state, played } };
};
