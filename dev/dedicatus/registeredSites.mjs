// dev/dedicatus/registeredSites.mjs
// 登記過的寫入點：某種寫法只能出現在登記過的檔案（allowFiles），或登記過的“檔案 → 函式”（sites）裡。
// 由本地規則 dedicatus/registered-sites 檢查（dev/dedicatus/eslint/plugin.mjs），按所在的有名字的函式放行
// （匿名回撥算外層函式）。每個登記都寫原因；新加一處要改這張表，審查時看得見。

/** “哪首歌是當前歌曲”只在這兩個檔案裡改（D310）。 */
const CURRENT_SONG_FILES = [
    { path: 'src/components/app/playback/currentSong.ts', why: '改當前歌曲的模組本身' },
    { path: 'src/stores/usePlaybackStore.ts', why: 'store 本身：定義那個模組呼叫的 setter' },
];

/**
 * @typedef {{ code: string, message: string, selectors: string[], include: string[],
 *   allowFiles?: { path: string, why: string }[], sites?: Record<string, Record<string, string>>, allowInsideDevGuard?: boolean }} RegisteredSite
 * @type {RegisteredSite[]}
 */
export const REGISTERED_SITES = [
    {
        code: 'D121',
        message: '“已下架”只能來自平臺明確的下架記錄：會員、地區、網路失敗、空地址、空答覆都不能推斷成下架（#619、#891）。在登記的函數里給出，並寫明依據的平臺欄位',
        // 'taken-down' 出現在任何給出值的位置（物件的值、return、箭頭函式的返回值、變數、成員賦值、三元的一支、
        // 交給別的函式……）；讀不算：比較（=== 'taken-down'、case 'taken-down':）、陣列元素、物件的鍵和下標（TEXTS['taken-down']）、
        // 型別，以及交給查詢函式（.includes / .has / .get / .indexOf…，isX / hasX）。
        // 靜態的 state: 'unavailable' 只認物件的值和成員賦值（'unavailable' 這個詞在別處還有別的意思）。
        selectors: [
            "Literal[value='taken-down']:not(BinaryExpression > Literal, SwitchCase > Literal.test, Property > Literal.key, ArrayExpression > Literal, TSLiteralType > Literal, TSEnumMember > Literal, MemberExpression[computed=true] > Literal.property, CallExpression[callee.property.name=/^(includes|has|get|indexOf|lastIndexOf|startsWith|endsWith|delete)$/] > Literal, CallExpression[callee.name=/^(is|has)[A-Z]/] > Literal, CallExpression[callee.property.name=/^(is|has)[A-Z]/] > Literal)",
            "Property[key.name='state'] > Literal.value[value='unavailable']",
            "Property[key.name='state'] > ConditionalExpression.value > Literal[value='unavailable']",
            "AssignmentExpression[left.property.name='state'] > Literal.right[value='unavailable']",
        ],
        // Folium 2.0：平臺逐家搬進 sources/<id>/（S5），一起查。
        include: ['src/**', 'electron/**', 'sources/**'],
        allowFiles: [
            { path: 'src/types/**', why: '型別與契約' },
            { path: 'src/services/onlineMusic/failure/onlineFailureCase.ts', why: '失敗種類的行為表，不判斷是不是下架' },
            { path: 'src/services/onlineMusic/failure/onlineFailureTexts.ts', why: '文案表' },
            { path: 'src/mods/folium/**', why: 'Folium 的契約和 DTO：把已經確定的狀態原樣透傳給模組' },
            { path: 'src/mods/runtime/omni/omniDto.ts', why: '把已經確定的可用性對映成模組看到的值，不自己判斷' },
        ],
        sites: {
            'sources/bodian/client/bodianProvider.ts': { bodianSongAvailability: '波點自己標的 off-shelf（offline / online 0，normalizeBodianSong 記成 availability）' },
            'sources/qq/core/qqAvailability.ts': { qqSongAvailabilityOf: 'QQ 歌曲條目 action.switch 的 bit 27（0x8000000），normalizeQqSong 記成 data.takenDown；對照官方客戶端，帶這一位的歌各端都放不了' },
            'src/components/app/playback/start/usePlaybackQueueController.ts': { playSong: '只在 isSongUnavailable(song) 為真時：那是 provider 依據平臺記錄給的靜態可用性，這裡只是呈現' },
        },
    },
    {
        code: 'D120',
        message: 'provider 只有真正讀完了才能回 whole: true；中途某頁失敗、只讀了一部分要拋 OnlineProviderError 或回 whole: false（#874、#1069），否則沒讀到的資料會被當成已刪除',
        selectors: ["Property[key.name='whole'] > Literal.value[value=true]"],
        include: ['src/services/onlineMusic/**', 'sources/**'],
        sites: {
            'sources/kugou/core/kugouProvider.ts': { getLikedSongIds: 'getKugouLikedPlaylistTracks 讀到底，讀不完就拋錯' },
        },
    },
    {
        code: 'D442',
        message: '除錯掛件（window.__*、globalThis.__* 賦值）只能放在 src/dev/ 里，或者 import.meta.env.DEV 守衛的分支裡，不能進正式包（#987、#304）',
        // `window.__x =`、`window['__x'] =`、`(window as …).__x =`（TS 裡最常見的寫法，#987 原始碼就是這樣）、
        // `Object.assign(window, { __x })`
        selectors: [
            'AssignmentExpression > MemberExpression.left:matches([property.name=/^__/], [property.value=/^__/]):matches([object.name=/^(window|globalThis|self)$/], [object.expression.name=/^(window|globalThis|self)$/], [object.expression.expression.name=/^(window|globalThis|self)$/])',
            "CallExpression[callee.object.name='Object'][callee.property.name='assign']:matches([arguments.0.name=/^(window|globalThis|self)$/], [arguments.0.expression.name=/^(window|globalThis|self)$/], [arguments.0.expression.expression.name=/^(window|globalThis|self)$/]) > ObjectExpression > Property[key.name=/^__/]",
        ],
        include: ['src/**'],
        allowFiles: [{ path: 'src/dev/**', why: '開發專用程式碼' }],
        allowInsideDevGuard: true,
        sites: {
            'src/components/visualizer/machi/createMachiRuntime.ts': { installDebugHook: '只在 import.meta.env.DEV 時呼叫（呼叫處守衛）' },
            'src/services/beatFx/beatFxLive.ts': { '(module)': 'debug 只在 DEV 或使用者開啟除錯開關（readDebugFlag）時存在' },
            'src/mods/export/modExportPage.tsx': { ModExportPage: '不是除錯掛件：匯出視窗和主程序 exportService.cjs 之間的協議（executeJavaScript 調 window.__foliaModExport）' },
        },
    },
    {
        code: 'D310',
        message: '被要求播放的那首歌的鍵只在 src/components/app/playback/currentSong.ts 里改：換歌用 makeSongCurrent(song)',
        selectors: [
            'AssignmentExpression > MemberExpression.left[computed=false][property.name=\'current\']:matches([object.name=/^(currentSongRef|currentSongKeyRef|askedSongKeyRef)$/], [object.property.name=/^(currentSongRef|currentSongKeyRef|askedSongKeyRef)$/])',
        ],
        include: ['src/**'],
        allowFiles: [
            ...CURRENT_SONG_FILES,
            { path: 'src/hooks/useNavidromeScrobbleReporter.ts', why: '同名的另一個 ref：它自己的，存整首歌給 scrobble 上報用，不是鍵' },
        ],
    },
    {
        code: 'D310',
        message: '當前歌曲只在 src/components/app/playback/currentSong.ts 裡換：別處不拿一首歌或 null 調 setCurrentSong（給函式是修補同一首歌，可以），也不繞過 setter 寫 usePlaybackStore.setState；換歌用 makeSongCurrent(song)',
        selectors: [
            "CallExpression:matches([callee.name='setCurrentSong'], [callee.property.name='setCurrentSong']):not([arguments.0.type=/Function/])",
            "CallExpression[callee.object.name='usePlaybackStore'][callee.property.name='setState']",
        ],
        include: ['src/**'],
        allowFiles: CURRENT_SONG_FILES,
    },
    {
        code: 'D310',
        message: 'askForSong / showSong 分兩步走只在登記的函數里：別處用 makeSongCurrent(song) 一次做完，否則顯示的歌換了、鍵卻留在原地',
        selectors: [
            'CallExpression:matches([callee.name=/^(askForSong|showSong)$/], [callee.property.name=/^(askForSong|showSong)$/])',
        ],
        include: ['src/**'],
        allowFiles: CURRENT_SONG_FILES,
        sites: {
            'src/components/app/playback/start/usePlaybackQueueController.ts': { playSong: '在要歌和顯示之間等存著的歌詞狀態' },
            'src/components/app/playback/start/useLibraryPlaybackController.ts': {
                onPlayLocalSong: '本地歌曲：在要歌和顯示之間寫歌詞',
                onPlayNavidromeSong: 'Navidrome 歌曲：在要歌和顯示之間寫歌詞',
            },
            'src/components/app/playback/useStagePlaybackController.ts': { loadStageSessionIntoPlayback: 'Stage 的媒體會話在要歌和顯示之間等歌詞解析完' },
            'src/App.tsx': { cancelBlendToDisplayedTrack: '取消過渡時先顯示退出的那首歌，最後才把鍵挪回去' },
        },
    },
    {
        code: 'D514',
        message: '不經確認直接進桌布模式（applyWallpaperMode、saveSettings(\'wallpaper_mode\')）只在 useDesktopSettingsStore 里：使用者發起的進入都走 handleToggleWallpaperMode，第一次要先確認',
        selectors: [
            "Identifier[name='applyWallpaperMode']",
            "CallExpression:matches([callee.name='saveSettings'], [callee.property.name='saveSettings'])[arguments.0.value='wallpaper_mode']",
        ],
        include: ['src/**'],
        allowFiles: [{ path: 'src/stores/useDesktopSettingsStore.ts', why: '確認這道關本身：confirmWallpaperEntry 和啟動恢復從這裡進' }],
    },
];
