// dev/dedicatus/windowRebuild.mjs
// D610 的登記表：主程序重建主視窗（透明、桌布、遷移顯示器……）一律帶上播放交接快照。
// 快照是 `await requestWindowPlaybackHandoff()` 得到的變數；它讓新視窗接住正在放的歌、外部播放器（Apple Music companion、
// Spotify Soloist）和佇列。少了它，新視窗沒人接手，舊的外部播放器一直響（#1115 → #1122 → #1128 修了三次）。
// 由本地規則 dedicatus/window-rebuild-handoff 檢查（dev/dedicatus/eslint/plugin.mjs）。

export const WINDOW_REBUILD = {
    file: 'electron/main.cjs',
    call: 'recreateMainWindowWithTransparencyMode',
    handoffFactory: 'requestWindowPlaybackHandoff',
    /** 把呼叫方取好的快照原樣往下傳的函式。 */
    passthrough: {
        setMainWindowTransparentMode: '呼叫方（設定項、遙控視窗）先取好快照再傳進來',
    },
    /** 不帶快照也可以的地方：視窗剛建好，還沒開始放歌。 */
    withoutHandoff: {},
};
