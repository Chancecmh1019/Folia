// sources/qq/core/qqMusicuCalls.ts
// 這個音源向 QQ 的 musicu 發的每一種子請求（module 與 method）。QqMusicuRequest 和 qqLyricProvider 的 requestQQ 只收這裡的，
// 多發一種就要先登記在這裡；網頁版經歌詞中轉發出，中轉只放行 shared/lyricProxyHosts.mjs 列出的子請求，
// test/unit/services/lyricProxyRelays.test.ts 核對這張表和那張表一一對應。

export const QQ_MUSICU_CALLS = {
    /** 精簡版客戶端的匿名搜歌（qqLyricProvider.ts）。 */
    liteSearch: { module: 'music.search.SearchCgiService', method: 'DoSearchForQQMusicLite' },
    /** 歌詞（qqLyricProvider.ts）。 */
    lyrics: { module: 'music.musichallSong.PlayLyricInfo', method: 'GetPlayLyricInfo' },
    /** 按 id 查歌（qqSongDetail.ts）。 */
    songDetail: { module: 'music.pf_song_detail_svr', method: 'get_song_detail_yqq' },
    /** 歌單詳情的回退（qqMusicuPlaylist.ts）。 */
    playlist: { module: 'music.srfDissInfo.aiDissInfo', method: 'uniform_get_Dissinfo' },
    /** 歌手資料裡的別名（qqArtistAliases.ts）。 */
    singerDetail: { module: 'music.musichallSinger.SingerInfoInter', method: 'GetSingerDetail' },
} as const;

/** One kind of musicu call this source makes. */
export type QqMusicuCall = (typeof QQ_MUSICU_CALLS)[keyof typeof QQ_MUSICU_CALLS];
