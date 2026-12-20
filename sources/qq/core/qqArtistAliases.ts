import type { FoliumSourceSong } from '@folia/folium';
import { QQ_MUSICU_CALLS } from './qqMusicuCalls';
import { requestQqMusicu, type QqMusicuRequest } from './qqTransport';

// sources/qq/core/qqArtistAliases.ts
// lyrics@1.getArtistAliases：歌手在 QQ 資料裡登記的別名（原文名），給宿主的匹配用（あいみょん 在 QQ 叫「愛繆」）。
// 只讀歌手自己的資料：musicu `GetSingerDetail` 的 `ex_info.foreign_name`，和 `basic_info.name` 末尾括號裡的名字
// （「愛繆 (あいみょん)」，只收像名字的，見 looksLikeName）。歌的 `desc`（翻唱寫「原唱: 愛繆」）、歌詞頭、專輯名都說的是別人，一律不讀。
// 2026-12-13 實測：匿名、經 requestQqMusicu 的網頁 comm 可答；一次 40 個 mid 照答；沒有外文名的歌手 foreign_name 為空串。

type Mid = string;

// 一個子請求最多帶幾個歌手 mid（實測 40 個照答）；再多分成幾個子請求，仍是一次 musicu。
const QQ_SINGER_MIDS_PER_REQUEST = 40;
// 歌手 mid 的樣子（字母數字）。別的 id 不問：網頁中轉按 shared/lyricProxyHosts.mjs 校驗 singer_mids，一個不像 mid 的
// 會讓整次被拒，其餘歌手也就沒有答案。
const QQ_SINGER_MID = /^[0-9A-Za-z]{1,32}$/;
// foreign_name 列幾個名字時的分隔。不按逗號、斜槓分：「Earth, Wind & Fire」「AC/DC」這類名字本身就帶它們。
const FOREIGN_NAME_SEPARATOR = /[、；;]/u;
// 名字末尾括號裡的，只在它像一個名字時才收。QQ 也拿這個括號寫說明（「某人 (臺灣男歌手)」這一類，用來區分同名的人），
// 說明裡總有說身份、性別、來歷的詞；帶這些詞的一律不收。寧可少收一個名字（「女王蜂」這樣含這些字的名字只靠 foreign_name），
// 也不把一句說明當成別名。長度也限住：名字不會寫到 40 個字。
const DESCRIBING_WORDS = /歌手|乐队|樂隊|乐团|樂團|组合|組合|男|女|艺人|藝人|演员|演員|主唱|成员|成員|原唱|翻唱|配音|声优|聲優|作曲|作词|作詞|制作|製作|音乐人|音樂人|歌姬|偶像|团体|團體/u;
const BRACKET_NAME_MAX_LENGTH = 40;
const looksLikeName = (text: string): boolean => text.length <= BRACKET_NAME_MAX_LENGTH && !DESCRIBING_WORDS.test(text);
const TRAILING_BRACKET = /^(.*?)\s*[（(]([^（()）]+)[)）]\s*$/u;

const singerRequest = (mids: Mid[]): QqMusicuRequest => ({
    ...QQ_MUSICU_CALLS.singerDetail,
    param: { singer_mids: mids, ex_singer: 1, wiki_singer: 0, group_singer: 0, pic: 0, photos: 0 },
});

const sameName = (a: string, b: string) => a.normalize('NFKC').toLowerCase() === b.normalize('NFKC').toLowerCase();

/** 一位歌手資料裡的別名：foreign_name 拆開，加上名字末尾括號裡的；和名字本身相同的去掉。 */
export const readQqSingerAliases = (singer: unknown): { mid: Mid; aliases: string[] } | null => {
    const basic = (singer as { basic_info?: { singer_mid?: unknown; name?: unknown } } | null)?.basic_info;
    const mid = typeof basic?.singer_mid === 'string' ? basic.singer_mid : '';
    if (!mid) return null;
    const written = typeof basic?.name === 'string' ? basic.name.trim() : '';
    const bracket = written.match(TRAILING_BRACKET);
    const name = bracket ? bracket[1].trim() : written;
    const foreign = (singer as { ex_info?: { foreign_name?: unknown } }).ex_info?.foreign_name;
    const listed = [
        ...(typeof foreign === 'string' ? foreign.split(FOREIGN_NAME_SEPARATOR) : []),
        ...(bracket && looksLikeName(bracket[2].trim()) ? [bracket[2]] : []),
    ].map(alias => alias.trim()).filter(alias => alias && !sameName(alias, name));
    const aliases: string[] = [];
    for (const alias of listed) if (!aliases.some(kept => sameName(kept, alias))) aliases.push(alias);
    return { mid, aliases };
};

/**
 * 這些歌的歌手在 QQ 資料裡的別名，按歌手 mid（歌的 artists[].id）。沒有 mid（或 id 不像 mid）的歌手不問；沒有別名的不列。
 * 一次 musicu；整次被拒、子請求被拒時沒有答案的歌手不列（宿主當作沒有別名，過一會兒再問）。
 */
export const getQqArtistAliases = async (songs: FoliumSourceSong[]): Promise<Record<string, string[]>> => {
    const mids = [...new Set(songs.flatMap(song => (Array.isArray(song.artists) ? song.artists : [])).map(artist => artist.id).filter((id): id is string => typeof id === 'string' && QQ_SINGER_MID.test(id)))];
    if (mids.length === 0) return {};
    const groups: Mid[][] = [];
    for (let start = 0; start < mids.length; start += QQ_SINGER_MIDS_PER_REQUEST) groups.push(mids.slice(start, start + QQ_SINGER_MIDS_PER_REQUEST));
    const answers = await requestQqMusicu(Object.fromEntries(groups.map((group, index) => [index === 0 ? 'singers' : `singers${index}`, singerRequest(group)])));
    const asked = new Set(mids);
    const aliases: Record<string, string[]> = {};
    for (const answer of Object.values(answers)) {
        if (answer.code !== 0) continue;
        const singers = (answer.data as { singer_list?: unknown } | null | undefined)?.singer_list;
        if (!Array.isArray(singers)) continue;
        for (const singer of singers) {
            const read = readQqSingerAliases(singer);
            if (read && asked.has(read.mid) && read.aliases.length > 0) aliases[read.mid] = read.aliases;
        }
    }
    return aliases;
};
