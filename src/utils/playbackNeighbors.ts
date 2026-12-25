import { traditionalMusicText } from './traditionalMusicDisplay';
import { getPlaybackSongKey } from './appPlaybackGuards';
import { resolvePlaybackSongArtist, resolvePlaybackSongCoverUrl } from './playbackSongMeta';
import type { SongResult, StageLoopMode } from '../types';
// src/utils/playbackNeighbors.ts
// 佇列裡「上一首 / 下一首」的規則只寫在這裡。前半是下標規則，都是純函式（不碰 React、store、時鐘），
// 切歌的 handler、now playing 卡片、automix、預取都調它們；
// 後半的 resolvePlaybackNeighbors 把下標變成介面要的鄰居資訊，「上一首 / 下一首能不能按」只由它回答
// （主視窗的箭頭、遙控視窗與工作列、舞臺快照）。
// 「這首歌在佇列裡的第幾個」（queueIndexOf）和「佇列現在能不能打亂」（canShuffleQueue）也只寫在這裡。

/**
 * 這首歌在佇列裡的下標，不在則 -1；沒有歌（null）也是 -1。
 * 按 getPlaybackSongKey 比（平臺加曲目 id），不按物件比：同一首歌從快取恢復或換過來源之後是另一個物件。
 * 同一首歌在佇列裡排了兩次時給的是前面那一個。
 */
export const queueIndexOf = (queue: SongResult[], song: SongResult | null | undefined): number => (
    song ? queueIndexOfKey(queue, getPlaybackSongKey(song)) : -1
);

/** 同 queueIndexOf，給手裡只有 key 的地方用（佇列面板的自動滾動只跟著 key 變，不跟著物件變）。 */
export const queueIndexOfKey = (queue: SongResult[], songKey: string | null): number => (
    songKey === null ? -1 : queue.findIndex(song => getPlaybackSongKey(song) === songKey)
);

/**
 * 「下一首」會播的下標，沒有則 -1。
 * 當前曲目不在佇列裡（currentIndex 為 -1）時是隊首；停在最後一首時只有列表迴圈才回到隊首，
 * 佇列只有一首時回到的就是它自己。單曲迴圈在這裡和不迴圈一樣。
 */
export const nextQueueIndex = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): number => {
    if (queueLength <= 0) return -1;
    if (currentIndex < 0) return 0;
    if (currentIndex < queueLength - 1) return currentIndex + 1;
    return loopMode === 'all' ? 0 : -1;
};

/**
 * 「上一首」會播的下標，沒有則 -1。
 * 已在隊首、或當前曲目不在佇列裡時，只有列表迴圈才跳到隊尾，佇列只有一首時就是它自己。
 */
export const prevQueueIndex = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): number => {
    if (currentIndex > 0) return currentIndex - 1;
    return loopMode === 'all' ? queueLength - 1 : -1;
};

/**
 * 切歌時下標規則按哪種迴圈模式算。私人 FM 的佇列不繞回隊首也不跳到隊尾（到頭是去拉新曲目），
 * 所以 FM 裡一律按不迴圈算；切歌的兩個 handler、「跳過不能播的歌」和 resolvePlaybackNeighbors 都先過這裡。
 */
export const queueLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => (
    isFmMode ? 'off' : loopMode
);

/**
 * 當前曲目之後還有沒有另一首：後面還有歌，或者列表迴圈且佇列不止一首。false 即佇列在這裡到頭。
 * 和 nextQueueIndex 有兩處不同：只有一首的列表迴圈不算（那是重播自己）；
 * 當前曲目不在佇列裡時不退回隊首，只有列表迴圈且佇列不止一首才算。
 */
export const hasTrackAfter = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): boolean => (
    (currentIndex >= 0 && currentIndex < queueLength - 1) || (loopMode === 'all' && queueLength > 1)
);

/** Find the next playable row without deleting unavailable entries or probing the network. */
export const nextPlayableQueueIndex = <T>(queue: T[], currentIndex: number, loopMode: StageLoopMode, isPlayable: (song: T) => boolean): number => {
    let index = currentIndex;
    for (let step = 0; step < queue.length; step++) {
        index = nextQueueIndex(queue.length, index, loopMode);
        if (index < 0) return -1;
        if (isPlayable(queue[index])) return index;
    }
    return -1;
};

/**
 * 當前曲目之後第一首通過 isPlayable 的歌，沒有則 null。
 * 按 nextQueueIndex 一首一首往後找，列表迴圈時繞回隊首接著找，其餘的歌都問過一遍為止
 * （不會回到當前曲目）；當前曲目不在佇列裡時不找。
 */
export const nextPlayableQueueSong = <T>(
    queue: T[],
    currentIndex: number,
    loopMode: StageLoopMode,
    isPlayable: (song: T) => boolean,
): T | null => {
    if (currentIndex < 0) return null;

    let index = currentIndex;
    for (let step = 1; step < queue.length; step += 1) {
        index = nextQueueIndex(queue.length, index, loopMode);
        if (index < 0) return null;
        if (isPlayable(queue[index])) return queue[index];
    }
    return null;
};

/**
 * 私人 FM：從這個下標按「下一首」之前要先去拉新曲目 —— 走到佇列最後兩首時
 * （佇列不足兩首時，不在佇列裡的曲目也算）。
 */
export const fmNeedsTopUpAt = (queueLength: number, currentIndex: number): boolean => (
    currentIndex >= queueLength - 2
);

/** 私人 FM：這個下標的下一首此刻還不在佇列裡（要等拉回來）—— 只有佇列最後一首。 */
export const fmNextIsUnfetchedAt = (queueLength: number, currentIndex: number): boolean => (
    currentIndex >= 0 && currentIndex >= queueLength - 1
);

/**
 * 播放失敗之後有沒有另一首可以跳過去：當前曲目在佇列裡，並且後面還有另一首（hasTrackAfter），
 * 或者它是私人 FM 的最後一首 —— 那時「下一首」會去拉新曲目。
 */
export const hasTrackToSkipTo = (
    queueLength: number,
    currentIndex: number,
    loopMode: StageLoopMode,
    isFmMode: boolean,
): boolean => (
    currentIndex >= 0 && (
        hasTrackAfter(queueLength, currentIndex, loopMode)
        || (isFmMode && fmNextIsUnfetchedAt(queueLength, currentIndex))
    )
);

/**
 * 下一段過渡會混進來的那一首，沒有則 null。automix 混向它，預取把它放進分析範圍。
 * 後面還有另一首（hasTrackAfter）時是 nextQueueIndex 那一首，列表迴圈時從最後一首繞回隊首。
 * 私人 FM 的最後一首沒有：下一首要現拉，還叫不出名字的曲目沒法提前測量，FM 的佇列也不繞回隊首。
 * 這裡不去拉。下一首和當前曲目是同一首歌（佇列裡排了兩次）時也沒有：那是重播，不是過渡。
 */
export const nextTransitionSong = (
    queue: SongResult[],
    currentSong: SongResult,
    loopMode: StageLoopMode,
    isFmMode: boolean,
): SongResult | null => {
    const currentKey = getPlaybackSongKey(currentSong);
    const index = queueIndexOfKey(queue, currentKey);
    if (isFmMode && fmNextIsUnfetchedAt(queue.length, index)) return null;

    const next = hasTrackAfter(queue.length, index, loopMode)
        ? queue[nextQueueIndex(queue.length, index, loopMode)]
        : null;
    return next && getPlaybackSongKey(next) !== currentKey ? next : null;
};

/**
 * 佇列現在能不能打亂：不在私人 FM 裡（FM 的佇列由電臺續上），舞臺沒有接管播放，佇列不止一首。
 * shuffleQueue 自己先問它；播放條和 lattice 的打亂按鈕、命令面板的「打亂佇列」、Folium 的 shuffleQueue 問的也是它。
 * isStageActive 是呼叫方知道的那個「舞臺在播」：handler、播放條和 lattice 給的是 now playing 舞臺，
 * Folium 給的是任何舞臺，命令面板的上下文裡沒有這一項，給的是 false。
 */
export const canShuffleQueue = (queueLength: number, isFmMode: boolean, isStageActive: boolean): boolean => (
    !isFmMode && !isStageActive && queueLength > 1
);

export type PlaybackNeighbor = {
    /** 該方向是否可以跳轉 */
    canGo: boolean;
    /** 目標曲目標識；與快照裡的 trackKey 同一套規則，便於遙控視窗把預讀的面和切歌后的面認成同一個 */
    key: string | null;
    /** 目標曲目標題；可跳但目標未知時為 null */
    title: string | null;
    /** 目標曲目藝術家；用於遙控視窗提前渲染下一首 */
    artist: string | null;
    /** 目標曲目封面；用於遙控視窗提前預熱圖片與取色 */
    coverUrl: string | null;
};

export type PlaybackNeighbors = {
    prev: PlaybackNeighbor;
    next: PlaybackNeighbor;
};

// 每次現造，不共享例項：呼叫方拿到的是普通物件，寫一下就會汙染後續所有結果
const unknownNeighbor = (): PlaybackNeighbor => ({ canGo: true, key: null, title: null, artist: null, coverUrl: null });
const blockedNeighbor = (): PlaybackNeighbor => ({ canGo: false, key: null, title: null, artist: null, coverUrl: null });

type ResolvePlaybackNeighborsParams = {
    playQueue: SongResult[];
    currentSong: SongResult | null;
    loopMode: 'off' | 'all' | 'one';
    isFmMode: boolean;
    isStageActive: boolean;
    /**
     * 是否連藝術家與封面一起解析。這兩項要走 provider 後設資料（登入檔查詢 + 新建後設資料物件），
     * 只有需要預讀下一首的遙控視窗用得上；浮動播放條只讀 canGo 與 title，預設不付這份開銷。
     */
    withMetadata?: boolean;
};

/**
 * 按 usePlaybackQueueController 中 handlePrevTrack / handleNextTrack 的同一套下標規則，
 * 推導上一首/下一首能否跳轉，以及目標曲目的標題、藝術家與封面。
 * FM 模式停在佇列最後一首時，跳轉會現拉新曲目，此時 canGo 為 true 但目標資訊未知；
 * FM 的佇列不繞回，所以 FM 第一首沒有上一首。
 * canGo 為 true 即按下去 handler 會去試；主視窗的箭頭、遙控視窗與工作列
 * （playbackSyncBridge）、佇列操作回給舞臺的快照讀的都是這裡的 canGo。
 * 兩處它答不準：FM 最後一首拉不到新曲目時，按了沒有結果，這事先不知道；
 * 過渡進行中 handler 從畫面上那首算起，這裡按傳進來的 currentSong 算，傳的是 store 裡那首時會差一首。
 */
export const resolvePlaybackNeighbors = ({
    playQueue,
    currentSong,
    loopMode,
    isFmMode,
    isStageActive,
    withMetadata = false,
}: ResolvePlaybackNeighborsParams): PlaybackNeighbors => {
    // 舞臺播放時兩個 handler 都會直接 return，這裡必須同步停用，否則箭頭點了沒反應
    if (isStageActive || !currentSong || playQueue.length === 0) {
        return { prev: blockedNeighbor(), next: blockedNeighbor() };
    }

    const currentIndex = queueIndexOf(playQueue, currentSong);

    const neighborAt = (index: number): PlaybackNeighbor => {
        const song = playQueue[index] ?? null;
        return {
            canGo: true,
            key: song ? getPlaybackSongKey(song) : null,
            title: song ? traditionalMusicText(song.name, song) : null,
            artist: withMetadata ? traditionalMusicText(resolvePlaybackSongArtist(song) ?? '', song) || null : null,
            coverUrl: withMetadata ? resolvePlaybackSongCoverUrl(song) : null,
        };
    };

    const indexLoopMode = queueLoopMode(loopMode, isFmMode);
    const prevIndex = prevQueueIndex(playQueue.length, currentIndex, indexLoopMode);
    const nextIndex = nextQueueIndex(playQueue.length, currentIndex, indexLoopMode);

    // FM 走到佇列末尾時會追加新曲目再跳，標題此刻無法預知
    const fmWillFetch = isFmMode && fmNextIsUnfetchedAt(playQueue.length, currentIndex);

    return {
        prev: prevIndex >= 0 ? neighborAt(prevIndex) : blockedNeighbor(),
        next: fmWillFetch
            ? unknownNeighbor()
            : nextIndex >= 0
                ? neighborAt(nextIndex)
                : blockedNeighbor(),
    };
};
