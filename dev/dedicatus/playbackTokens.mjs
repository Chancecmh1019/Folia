// dev/dedicatus/playbackTokens.mjs
// D311 / D312 的登記表：播放路徑（起播、會話恢復、視窗交接、FM、Stage）裡，每次等待之後、寫播放狀態之前，
// 必須先問一次本次起播的令牌，不新鮮就不寫（currentSong.ts、wholeQueueWrites.ts 的檔案頭；#619、#796、#1016、#760）。
// 由本地規則 dedicatus/stale-after-await（D311）和 restricted-apis（D312）檢查。

/** 适用的文件。 */
export const PLAYBACK_PATH_FILES = [
    'src/components/app/playback/start/**',
    'src/components/app/playback/restore/**',
    'src/components/app/playback/useStagePlaybackController.ts',
    'src/hooks/usePersonalFmModeController.ts',
];

export const PLAYBACK_TOKENS = {
    files: PLAYBACK_PATH_FILES,
    /** 發令牌的函式：呼叫它們本身也算“問了一次”（wholeQueueWritesSoFar() !== 起播時的值）。 */
    factories: ['startPlay', 'startRestore', 'wholeQueueWritesSoFar', 'queueStartsSoFar'],
    /**
     * 約定俗成的令牌變數名（作為引數傳進來時認不出出處，按名字認）。`stage…LoadIdRef`、`nowPlaying…RequestIdRef` 是
     * Stage / Now Playing 推送內容的載入序號（useStagePlaybackController），作用和起播令牌一樣。
     */
    namePattern: '^(stillWanted|isLatest\\w*|queueWritesAt\\w*|writesAt\\w*|startsAt\\w*|stage\\w*LoadIdRef|nowPlaying\\w*RequestIdRef)$',
    /** 別的複核寫法：問“還是不是剛才要的那首”（askedSongKeyRef、startOfAskedSong()）。算複核，不算拿了令牌。 */
    readers: ['askedSongKeyRef', 'startOfAskedSong'],
    /** 寫播放狀態的函式：等待之後、呼叫它們之前要先問令牌。 */
    writers: [
        'setPlayQueue', 'setCurrentSong', 'makeSongCurrent', 'showSong', 'askForSong', 'replaceShownSong',
        'setIsFmMode', 'setAudioSrc', 'setLyrics', 'setPlayerState', 'setActivePlaybackContext',
        'presentOnlineFailure', 'presentPlaybackFailure', 'applyPlaybackSnapshot', 'setCachedCoverUrl',
    ],
};
