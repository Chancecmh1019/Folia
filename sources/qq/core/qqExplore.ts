import type {
    FoliumSourceExplore,
    FoliumSourceExploreItem,
    FoliumSourceExplorePage,
    FoliumSourceExploreSection,
    FoliumSourceSong,
} from '@folia/folium';
import { createHandedOut, cursorWords, errorMessage, stampCursor } from '@folia/folium-source-kit';
import { isQqError, qqText } from './qqEnv';
import { qqRadioCollection, qqToplistCollection } from './qqLists';
import { normalizeQqCollection, normalizeQqSong, qqSongIdNumberOf } from './qqNormalize';
import { hasUsableQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqExplore.ts
// QQ 音樂的探索頁：個人化的在前，往下相似歌曲和公開的欄交替。
//  1. 第一頁：刷歌模式（`/recommend/radar`，客戶端的「雷達」，一頁約 10 首，沒登入也有，放最上面）、
//     每日 30 首（要登入）、客戶端首頁 feed 的幾架（`/recommend/feed`，要登入，只有第 1 頁，
//     只有歌曲與歌單；架子每次讀取都不同）、推薦歌單（`/recommend/playlists`）、
//     全部榜單的卡片（`/recommend/toplists`，點開讀那個榜的歌，見 qqLists.ts）。
//  2. 後面的幾部分，相似歌曲和公開的欄交替：相似歌曲 → 新歌速遞與新碟上架 → 相似歌曲 →
//     榜單的歌（照 QQ 的榜單順序每次輪 4 個）→ 相似歌曲 → 歌單分類 → 電臺。
//     「與《某首歌》相似」（`/song/similar`，要登入）問的歌先用聽的人在應用裡聽過的，再用每日 30 首；
//     一部分做三欄，一次讀取最多九欄。歌單分類每次輪到 3 個、各一欄。
//     電臺（要登入）每次輪到 2 組、各一欄電臺卡片，點開現給一批歌（`/radio/list`、`/radio/tracks`）；
//     「猜您喜歡」（電臺 99）和賬號的收聽記錄「最近」都不放。
// 「換一批」：大部分欄只有重讀才換得了（分類、電臺、相似歌曲的欄每次換一組），所以在第一頁宣告
// `refreshReadsAnew`，每次換一批都從頭重讀；每欄一次讀取交一批，交過什麼記在 exploreReads.ts 的共用記憶裡，
// 下一次先交沒交過的。一欄的游標只給「更多」用：把這一欄接著展開，不換內容。

/** 一欄一次交出的條數，「更多」每次也是這麼多。 */
const BATCH = 12;
// 一部分做幾欄相似歌曲、一次讀取最多幾欄（每欄一個請求），一欄至少要幾首不在別欄裡的歌。
const SIMILAR_A_PART = 3;
const MAX_SIMILAR = 9;
const SIMILAR_MIN = 4;
// 一次讀取輪到幾個分類、幾組電臺。
const CATEGORIES_A_READ = 3;
const RADIO_GROUPS_A_READ = 2;
// 榜單的歌一次讀取輪幾個榜，各一欄；照 QQ 的榜單順序（巔峰、地區、特色、全球）輪下去。
const CHARTS_A_READ = 4;
// 電臺 99 是「猜您喜歡」；私人 FM 讀 `/user/personal-fm`，只有舊後端才退回猜您喜歡。
const GUESS_YOU_LIKE_RADIO = 99;
// 賬號自己的收聽記錄（客戶端電臺頁的「最近」）不屬於探索頁（EXPLORE_ADAPTER.md 規則 4）。
const isListeningRecord = (title: string) => title.startsWith('最近');

// 首頁 feed 一架的標題。`{String}` 有兩種用法：放在開頭的是打招呼加暱稱，去掉只留後面的話（暱稱不進欄標題）；
// 夾在引號裡的（「{String}」也會喜歡）是作種子的歌名，填進去，填不了就用通用的「為您推薦」。
// 沒有佔位的標題後面接上填進去的字；沒有標題也用「為您推薦」。
const FEED_PLACEHOLDER = '{String}';
const QUOTED_PLACEHOLDER = /[「《“"]\{String\}[」》”"]/;
const feedTitleOf = (template: unknown, content: unknown): string => {
    const words = typeof template === 'string' ? template : '';
    const filled = typeof content === 'string' ? content.trim() : '';
    if (QUOTED_PLACEHOLDER.test(words)) {
        // 用函式替換：歌名裡的 `$` 原樣填進去，不當替換語法。
        return filled ? words.replace(FEED_PLACEHOLDER, () => filled).trim() : qqText('explore.feedForYou');
    }
    const at = words.indexOf(FEED_PLACEHOLDER);
    const title = (at >= 0 ? words.slice(at + FEED_PLACEHOLDER.length) : words).trim();
    if (!title) return qqText('explore.feedForYou');
    return at < 0 && filled ? `${title} · ${filled}` : title;
};

// 游標：讀取的序號之後，是頁面的下一部分，或一欄「更多」接著的位置（`HELD` 是這次讀取持有的整份列表，
// `PAGED` 是要接著向 QQ 讀的列表）。
const PART = 'part ';
const HELD = 'held ';
const PAGED = 'paged ';

const RADAR = 'radar';
const NEW_ALBUMS = 'new-albums';
const CHART = 'chart-';
const CATEGORY = 'category-';

const NEW_SONGS_ID = 'qq-new-songs';
const CHARTS_ID = 'qq-charts';
const DAILY_SONGS_ID = 'qq-daily-songs';
const PLAYLISTS_ID = 'qq-recommended-playlists';
// 交過什麼記在這幾個範圍下（`handedOut`）：問過的歌、輪過的分類、輪過的電臺組。
const SEEDS = 'seeds';
const CHART_TURN = 'charts';
const CATEGORIES = 'categories';
const RADIO_GROUPS = 'radio-groups';

// `id` 是數字歌曲 id（`/song/similar` 認它），`mid` 是這首歌在 Folia 裡的 id（songmid）。
interface Seed { id: string; mid: string; name: string }
interface Named { id: string; name: string }
interface RadioGroup { id: string; name: string; radios: FoliumSourceExploreItem[] }

const newMemory = () => ({
    /** 分頁讀的列表上一次停在哪裡（刷歌模式是第幾頁，其餘是位置）：下一次讀取從那裡接著讀。 */
    reached: new Map<string, number>(),
    /** 前幾次讀取交過的條目、問過的歌、輪過的分類和電臺組（exploreReads.ts）。 */
    handedOut: createHandedOut(),
});

const newRead = (number: number, memory: ReturnType<typeof newMemory>, signedIn: boolean, listened: FoliumSourceSong[] = []) => ({
    number,
    memory,
    signedIn,
    /** 聽的人在應用裡聽過的歌，拿來問相似歌曲。 */
    listened,
    /** 每日 30 首，一次讀取只要一次：一欄用它，問相似歌曲也用它。 */
    daily: undefined as Promise<FoliumSourceSong[]> | undefined,
    /** 這次讀取要問的歌，和已經用掉幾首。 */
    seeds: undefined as Promise<Seed[]> | undefined,
    seedsUsed: 0,
    /** 整份讀來的列表，按欄的範圍，按這次交出的順序：這一批，然後是「更多」接著給的。 */
    held: new Map<string, FoliumSourceExploreItem[]>(),
    /** 一首歌只出現在一欄相似歌曲裡。 */
    onShelf: new Set<string>(),
    /** 排行榜清單（按組），一次讀取只要一次。 */
    toplists: undefined as Promise<any[][]> | undefined,
});
type Read = ReturnType<typeof newRead>;

const present = <T>(value: T | null | undefined): value is T => value != null;
const keyOf = (item: FoliumSourceExploreItem): string => (item.kind === 'collection' ? `${item.collection.type}:${item.collection.id}` : `song:${item.song.id}`);
const countOf = (sections: FoliumSourceExploreSection[]) => sections.reduce((count, section) => count + section.items.length, 0);
const songItem = (song: FoliumSourceSong): FoliumSourceExploreItem => ({ kind: 'song', song });
const songsIn = (answer: any): FoliumSourceSong[] => (
    (Array.isArray(answer?.songs) ? answer.songs : []).map(normalizeQqSong).filter((song: FoliumSourceSong) => Boolean(song.lyricIds?.qq))
);
const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : []);

// 422 是「上游成功但沒有資料」：這一欄這次沒有東西，不是失敗。
const isEmptyAnswer = (error: unknown): boolean => (
    isQqError(error, 'network') && error.httpStatus === 422
);
const orEmpty = async <T>(asked: Promise<T>, empty: T): Promise<T> => {
    try {
        return await asked;
    } catch (error) {
        if (isEmptyAnswer(error)) return empty;
        throw error;
    }
};

/** 幾個請求裡到了的，按位置，沒到的是 null。全都沒到才失敗（EXPLORE_ADAPTER.md 規則 6）。 */
const arrivedOf = async <T>(what: string, asked: Array<Promise<T>>): Promise<Array<T | null>> => {
    const answers = await Promise.allSettled(asked);
    const failed = answers.filter((answer): answer is PromiseRejectedResult => answer.status === 'rejected');
    if (failed.length > 0 && failed.length === answers.length) throw failed[0].reason;
    failed.forEach(answer => console.warn(`[QQ] Explore page: part of ${what} could not be read (${errorMessage(answer.reason)}); the page goes on without it`));
    return answers.map(answer => (answer.status === 'fulfilled' ? answer.value : null));
};

export const createQqExplore = (): FoliumSourceExplore => {
    let reads = 0;
    let memory = newMemory();
    // 畫面上那一次讀取。從頭讀的那一次在第一頁到了之後接替它。
    let page = newRead(0, memory, false);
    // 一次只有一個從頭讀：有效的游標是最後到的那次讀取的，它也得是最後要的那次。
    let lastRead: Promise<unknown> = Promise.resolve();
    // 相似歌曲、分類、電臺的欄每次讀取都是另一欄，靠做出來的先後認。
    let shelvesMade = 0;
    // 首頁 feed 的架子每次讀取都不同，靠做出來的先後認。
    let feedShelvesMade = 0;
    // 上一次讀取有沒有登入。登入狀態變了就另起一份記憶，訪客讀過的不排賬號的欄，反過來也一樣。
    let hadAccount: boolean | undefined;

    const stamp = (read: Read, words: string) => stampCursor(read.number, words);
    const wordsIn = (cursor: string): string | null => cursorWords(cursor, page.number);

    /**
     * 範圍 `scope` 下一整份列表的一批：這一欄沒交過的在前，交過的按最久以前交過的在前。
     * 比一批長的，剩下的留在這次讀取裡，「更多」接著給。
     */
    const handOut = (read: Read, scope: string, listed: FoliumSourceExploreItem[]): Pick<FoliumSourceExploreSection, 'items' | 'moreCursor'> => {
        const all = [...new Map(listed.map(item => [keyOf(item), item] as const)).values()];
        const inTurn = read.memory.handedOut.inTurn(scope, all, keyOf);
        const items = inTurn.slice(0, BATCH);
        read.memory.handedOut.note(scope, items.map(keyOf));
        read.held.set(scope, inTurn);
        return { items, ...(inTurn.length > BATCH ? { moreCursor: stamp(read, `${HELD}${BATCH} ${scope}`) } : {}) };
    };

    /** 一份整讀來的列表做成一欄；空的不出。`id` 不給就用範圍當 id。 */
    const listShelf = (read: Read, scope: string, title: string, all: FoliumSourceExploreItem[], made?: string): FoliumSourceExploreSection | null => (
        all.length > 0
            ? { id: made ?? scope, title, ...handOut(read, scope, all), ...(made ? { changesWithRead: true } : {}) }
            : null
    );

    /** 列表 `key` 從 `from` 起的一批，和下一批從哪裡起；`hasMore` 是 QQ 說後面還有。 */
    const readPaged = async (key: string, from: number): Promise<{ items: FoliumSourceExploreItem[]; hasMore: boolean; next: number }> => {
        if (key === RADAR) {
            // 刷歌模式按頁讀，`from` 是已經讀過幾頁。
            const answer = await orEmpty(requestQq<any>('recommend_radar', { page: from + 1 }), null);
            const items = songsIn(answer).map(songItem);
            return { items, hasMore: answer?.more === true, next: from + 1 };
        }
        if (key === NEW_ALBUMS) {
            const answer = await orEmpty(requestQq<any>('recommend_new_albums', { offset: from, limit: BATCH }), null);
            const albums = listOf(answer?.albums);
            const items = albums
                .map(album => normalizeQqCollection(album, 'album'))
                .filter(album => album.id !== '' && album.name)
                .map((collection): FoliumSourceExploreItem => ({ kind: 'collection', collection }));
            // 下一批從後端給了幾條算起，不從濾掉壞條目後剩幾條算：否則下一批會和這一批重疊。
            return { items, hasMore: answer?.more === true, next: from + albums.length };
        }
        if (key.startsWith(CATEGORY)) {
            // 分類歌單按頁碼讀：一頁一批。
            const answer = await orEmpty(requestQq<any>('recommend_category_playlists', {
                id: Number(key.slice(CATEGORY.length)),
                page: Math.floor(from / BATCH) + 1,
                limit: BATCH,
            }), null);
            const items = listOf(answer?.playlists)
                .map(playlist => normalizeQqCollection(playlist))
                .filter(playlist => playlist.id !== '' && playlist.name)
                .map((collection): FoliumSourceExploreItem => ({ kind: 'collection', collection }));
            return { items, hasMore: answer?.more === true, next: from + BATCH };
        }
        const answer = await orEmpty(requestQq<any>('recommend_toplist', { id: Number(key.slice(CHART.length)), offset: from, limit: BATCH }), null);
        const items = songsIn(answer).map(songItem);
        return { items, hasMore: answer?.more === true, next: from + listOf(answer?.songs).length };
    };

    /**
     * 分頁讀的列表 `key` 做成一欄：接著上一次讀取（自己或「更多」）交到的地方讀一批，讀到頭就從頭再來。
     * 後面還有就給游標。
     */
    const pagedShelf = async (read: Read, key: string, title: string, made?: string): Promise<FoliumSourceExploreSection | null> => {
        let from = read.memory.reached.get(key) ?? 0;
        let batch = await readPaged(key, from);
        // 列表比上次停的地方短了：從頭讀。
        if (batch.items.length === 0 && from > 0) {
            from = 0;
            batch = await readPaged(key, 0);
        }
        const goesOn = batch.hasMore && batch.items.length > 0;
        read.memory.reached.set(key, goesOn ? batch.next : 0);
        if (batch.items.length === 0) return null;
        return {
            id: made ?? `qq-${key}`,
            title,
            items: batch.items,
            ...(goesOn ? { moreCursor: stamp(read, `${PAGED}${batch.next} ${key}`) } : {}),
            ...(made ? { changesWithRead: true } : {}),
        };
    };

    /** 這次讀取的每日 30 首；沒登入不問，讀不到當沒有。 */
    const dailyOf = (read: Read): Promise<FoliumSourceSong[]> => {
        if (!read.daily) {
            read.daily = read.signedIn
                ? orEmpty(requestQq<any>('user_daily_songs'), null).then(songsIn).catch(error => {
                    console.warn(`[QQ] Explore page: the daily songs could not be read (${errorMessage(error)})`);
                    return [];
                })
                : Promise.resolve([]);
        }
        return read.daily;
    };

    /** 這次讀取要問的歌：聽過的在前，再來是每日 30 首；前幾次讀取問過的排後面，最多 `MAX_SIMILAR` 首。 */
    const seedsOf = (read: Read): Promise<Seed[]> => {
        read.seeds ??= collectSeeds(read);
        return read.seeds;
    };
    const collectSeeds = async (read: Read): Promise<Seed[]> => {
        const seeds: Seed[] = [];
        const known = new Set<string>();
        const add = (songs: FoliumSourceSong[]) => songs.forEach(song => {
            // `/song/similar` 認數字歌曲 id：歌裡記著的（data.songId），舊版存下的歌 id 本身就是數字。
            const numeric = qqSongIdNumberOf(song) ?? Number(song.id);
            const id = String(numeric);
            if (!song.title || !Number.isSafeInteger(numeric) || numeric <= 0 || known.has(id)) return;
            known.add(id);
            seeds.push({ id, mid: song.id, name: song.title });
        });
        // 宿主交來的就是在應用裡聽過的這個音源的歌。
        add(read.listened);
        if (seeds.length < MAX_SIMILAR) add(await dailyOf(read));
        return read.memory.handedOut.inTurn(SEEDS, seeds, seed => seed.id).slice(0, MAX_SIMILAR);
    };

    /** 和 `seed` 相似、又不在別欄裡的歌做成一欄；太少或讀不到就不出。 */
    const similarShelf = async (read: Read, seed: Seed): Promise<FoliumSourceExploreSection | null> => {
        try {
            const found = songsIn(await orEmpty(requestQq<any>('song_similar', { id: Number(seed.id) }), null));
            const met = new Set([seed.mid]);
            const songs = found.filter(song => {
                const id = song.id;
                if (met.has(id) || read.onShelf.has(id)) return false;
                met.add(id);
                return true;
            });
            if (songs.length < SIMILAR_MIN) {
                console.log(`[QQ] Explore songs like ${seed.id}: ${songs.length} on no other shelf, too few for a shelf`);
                return null;
            }
            songs.forEach(song => read.onShelf.add(song.id));
            console.log(`[QQ] Explore songs like ${seed.id}: a shelf of ${songs.length} songs`);
            return {
                id: `qq-similar-${++shelvesMade}`,
                title: qqText('explore.similar', { name: seed.name }),
                items: songs.slice(0, BATCH).map(songItem),
                // 下一次讀取問別的歌：它的欄接替這幾欄的位置。
                changesWithRead: true,
            };
        } catch (error) {
            console.warn(`[QQ] Explore songs like ${seed.id} could not be read (${errorMessage(error)}); the page goes on without them`);
            return null;
        }
    };

    const toplistsOf = (read: Read): Promise<any[][]> => {
        if (!read.toplists) {
            read.toplists = orEmpty(requestQq<any>('recommend_toplists'), null)
                .then(answer => listOf(answer?.groups).map(group => listOf(group?.toplists)));
            // 失敗的那次下回再要。
            read.toplists.catch(() => { read.toplists = undefined; });
        }
        return read.toplists;
    };

    const newPart = async (read: Read): Promise<FoliumSourceExploreSection[]> => (await arrivedOf('the new songs and albums', [
        orEmpty(requestQq<any>('recommend_new_songs'), null)
            .then(answer => listShelf(read, NEW_SONGS_ID, qqText('explore.newSongs'), songsIn(answer).map(songItem))),
        pagedShelf(read, NEW_ALBUMS, qqText('explore.newAlbums')),
    ])).filter(present);

    /** 下一部分的相似歌曲：接著這次讀取要問的歌往下用 `SIMILAR_A_PART` 首；沒登入沒有。 */
    const similarPart = async (read: Read): Promise<FoliumSourceExploreSection[]> => {
        if (!read.signedIn) return [];
        const seeds = (await seedsOf(read)).slice(read.seedsUsed, read.seedsUsed + SIMILAR_A_PART);
        read.seedsUsed += seeds.length;
        read.memory.handedOut.note(SEEDS, seeds.map(seed => seed.id));
        return (await Promise.all(seeds.map(seed => similarShelf(read, seed)))).filter(present);
    };

    /** 榜單的歌：照 QQ 的榜單順序，這次輪到的幾個榜各一欄；前幾次讀取輪過的排後面。 */
    const chartSongsPart = async (read: Read): Promise<FoliumSourceExploreSection[]> => {
        const charts = (await toplistsOf(read)).flat()
            .filter(toplist => Number.isSafeInteger(Number(toplist?.id)) && Number(toplist.id) > 0);
        const taken = read.memory.handedOut.inTurn(CHART_TURN, charts, toplist => String(Number(toplist.id))).slice(0, CHARTS_A_READ);
        read.memory.handedOut.note(CHART_TURN, taken.map(toplist => String(Number(toplist.id))));
        return (await arrivedOf('the songs of the charts', taken.map(toplist => (
            pagedShelf(read, `${CHART}${Number(toplist.id)}`, String(toplist.title ?? ''))
        )))).filter(present);
    };

    const categoriesPart = async (read: Read): Promise<FoliumSourceExploreSection[]> => {
        const answer = await orEmpty(requestQq<any>('recommend_categories'), null);
        // 熱門那一組（第一組）裡的分類輪流出。
        const categories: Named[] = listOf(listOf(answer?.groups)[0]?.categories)
            .map(category => ({ id: String(category?.id ?? ''), name: typeof category?.name === 'string' ? category.name.trim() : '' }))
            .filter(category => Number(category.id) > 0 && category.name);
        const taken = read.memory.handedOut.inTurn(CATEGORIES, categories, category => category.id).slice(0, CATEGORIES_A_READ);
        read.memory.handedOut.note(CATEGORIES, taken.map(category => category.id));
        return (await arrivedOf('the playlist categories', taken.map(category => (
            pagedShelf(read, `${CATEGORY}${category.id}`, category.name, `qq-category-${++shelvesMade}`)
        )))).filter(present);
    };

    const radioPart = async (read: Read): Promise<FoliumSourceExploreSection[]> => {
        if (!read.signedIn) return [];
        const answer = await orEmpty(requestQq<any>('radio_list'), null);
        const groups: RadioGroup[] = listOf(answer?.groups).map(group => ({
            id: String(group?.id ?? ''),
            name: typeof group?.title === 'string' ? group.title.trim() : '',
            radios: listOf(group?.radios)
                .filter(radio => Number(radio?.id) !== GUESS_YOU_LIKE_RADIO)
                .map(qqRadioCollection)
                .filter(present)
                .map((collection): FoliumSourceExploreItem => ({ kind: 'collection', collection, isMix: true })),
        })).filter(group => group.id && group.name && !isListeningRecord(group.name) && group.radios.length > 0);
        const taken = read.memory.handedOut.inTurn(RADIO_GROUPS, groups, group => group.id).slice(0, RADIO_GROUPS_A_READ);
        read.memory.handedOut.note(RADIO_GROUPS, taken.map(group => group.id));
        return taken
            .map(group => listShelf(read, `qq-radio-${group.id}`, group.name, group.radios, `qq-radio-made-${++shelvesMade}`))
            .filter(present);
    };

    const PARTS = [similarPart, newPart, similarPart, chartSongsPart, similarPart, categoriesPart, radioPart];

    // 從第 `from` 部分起，第一個有欄的部分。讀不到的部分略過，失敗記進 `failures`。
    const madeHere = async (read: Read, from: number, failures: unknown[] = []): Promise<FoliumSourceExplorePage> => {
        for (let index = from; index < PARTS.length; index += 1) {
            let sections: FoliumSourceExploreSection[] = [];
            try {
                sections = await PARTS[index](read);
            } catch (error) {
                failures.push(error);
                console.warn(`[QQ] Explore page: part ${index + 1} of ${PARTS.length} could not be read (${errorMessage(error)}); the page goes on without it`);
            }
            if (read !== page) return { sections: [] };
            if (sections.length === 0) continue;
            console.log(`[QQ] Explore page (part ${index + 1} of ${PARTS.length}): ${sections.length} shelves, ${countOf(sections)} entries`);
            return { sections, ...(index + 1 < PARTS.length ? { nextCursor: stamp(read, `${PART}${index + 1}`) } : {}) };
        }
        return { sections: [] };
    };

    /** 首頁 feed 的幾架（要登入）；舊後端沒有這條路由、沒有可用架子都只是不出。 */
    const feedShelvesOf = async (read: Read): Promise<FoliumSourceExploreSection[]> => {
        if (!read.signedIn) return [];
        // 舊後端沒有這條路由（404／舊 Serverless 的 501，transport 報成 unsupported）是常態，不當成讀失敗。
        const answer = await orEmpty(requestQq<any>('recommend_feed'), null).catch(error => {
            if (isQqError(error, 'unsupported')) return null;
            throw error;
        });
        return listOf(answer?.shelves).map((shelf, index) => {
            const items = listOf(shelf?.items).map((item): FoliumSourceExploreItem | null => {
                if (item?.type === 'song') {
                    const song = normalizeQqSong(item.song);
                    return song.lyricIds?.qq ? songItem(song) : null;
                }
                if (item?.type !== 'playlist') return null;
                const playlist = item.playlist ?? {};
                const collection = normalizeQqCollection({ tid: playlist.id, title: playlist.title, picurl: playlist.cover, desc: playlist.subtitle });
                return collection.id !== '' && collection.name ? { kind: 'collection', collection } : null;
            }).filter(present);
            return listShelf(read, `feed-${index}`, feedTitleOf(shelf?.titleTemplate, shelf?.titleContent), items, `qq-feed-${++feedShelvesMade}`);
        }).filter(present);
    };

    const firstPage = async (listened: FoliumSourceSong[]): Promise<FoliumSourceExplorePage> => {
        // 停用的會話（isQqSessionParked）請求不帶，照遊客讀。
        const signedIn = hasUsableQqSession();
        if (hadAccount !== undefined && hadAccount !== signedIn) {
            memory = newMemory();
            console.log(`[QQ] Explore page: read ${signedIn ? 'for an account after a guest' : 'for a guest after an account'}; what the shelves handed out before is forgotten`);
        }
        hadAccount = signedIn;
        const read = newRead(++reads, memory, signedIn, listened);
        const failures: unknown[] = [];
        const shelves = await Promise.allSettled([
            pagedShelf(read, RADAR, qqText('explore.radar')),
            dailyOf(read).then(songs => listShelf(read, DAILY_SONGS_ID, qqText('explore.dailySongs'), songs.map(songItem))),
            feedShelvesOf(read),
            requestQq<any>('recommend_playlists', { limit: BATCH }).catch(error => (isEmptyAnswer(error) ? null : Promise.reject(error)))
                .then(answer => listShelf(read, PLAYLISTS_ID, qqText('explore.recommendedPlaylists'), listOf(answer?.playlists)
                    .map(playlist => normalizeQqCollection(playlist))
                    .filter(playlist => playlist.id !== '' && playlist.name)
                    .map((collection): FoliumSourceExploreItem => ({ kind: 'collection', collection })))),
            toplistsOf(read).then(groups => listShelf(read, CHARTS_ID, qqText('explore.charts'), groups.flat()
                .map(qqToplistCollection).filter(present)
                .map((collection): FoliumSourceExploreItem => ({ kind: 'collection', collection })))),
        ]);
        for (const answer of shelves) {
            if (answer.status !== 'rejected') continue;
            failures.push(answer.reason);
            console.warn(`[QQ] Explore page: part of the first page could not be read (${errorMessage(answer.reason)}); the page goes on without it`);
        }
        const sections = shelves.flatMap(answer => (answer.status === 'fulfilled' ? [answer.value].flat() : [])).filter(present);
        page = read;
        console.log(`[QQ] Explore page: ${sections.length} shelves, ${countOf(sections)} entries; ${signedIn ? 'signed in' : 'a guest: no daily songs, no similar songs and no radio'}`);
        if (sections.length === 0) {
            // 第一頁什麼都沒有：直接給後面第一個有欄的部分。整頁都讀不到才算失敗（EXPLORE_ADAPTER.md 規則 6）。
            const rest = await madeHere(read, 0, failures);
            if (rest.sections.length === 0 && failures.length > 0) throw failures[0];
            return { ...rest, refreshReadsAnew: true };
        }
        return { sections, nextCursor: stamp(read, `${PART}0`), refreshReadsAnew: true };
    };

    return {
        async getFeed(cursor, listened = []) {
            if (!cursor) {
                const answer = lastRead.then(() => firstPage(listened), () => firstPage(listened));
                lastRead = answer.catch(() => undefined);
                return answer;
            }
            const words = wordsIn(cursor);
            if (words === null) {
                console.log('[QQ] Explore page: further shelves asked for with a cursor of a read before; none given');
                return { sections: [] };
            }
            if (words.startsWith(PART)) return madeHere(page, Number(words.slice(PART.length)) || 0);
            return { sections: [] };
        },
        // 一欄的「更多」：接著它交出的往下給。（換一批不走這裡：第一頁說了換一批要整頁重讀。）
        async getSectionItems(cursor): Promise<{ items: FoliumSourceExploreItem[]; moreCursor?: string }> {
            const read = page;
            const words = wordsIn(cursor);
            if (words === null) {
                console.log('[QQ] Explore shelf: further entries asked for with a cursor of a read before; none given');
                return { items: [] };
            }
            const placed = (rest: string): [number, string] => {
                const at = rest.indexOf(' ');
                return [Number(rest.slice(0, at)) || 0, rest.slice(at + 1)];
            };
            if (words.startsWith(HELD)) {
                const [place, scope] = placed(words.slice(HELD.length));
                const held = read.held.get(scope) ?? [];
                const end = place + BATCH;
                const items = held.slice(place, end);
                // 算這次讀取交過的：下一次讀取先給沒展開到的。
                read.memory.handedOut.note(scope, items.map(keyOf));
                console.log(`[QQ] Explore shelf ${scope}: ${items.length} further entries from place ${place}, ${Math.max(0, held.length - end)} after them`);
                return { items, ...(end < held.length ? { moreCursor: stamp(read, `${HELD}${end} ${scope}`) } : {}) };
            }
            if (words.startsWith(PAGED)) {
                const [from, key] = placed(words.slice(PAGED.length));
                const batch = await readPaged(key, from);
                if (read !== page) return { items: [] };
                const goesOn = batch.hasMore && batch.items.length > 0;
                // 下一次讀取接著「更多」讀到的地方；讀到頭就從頭再來。
                read.memory.reached.set(key, goesOn ? batch.next : 0);
                console.log(`[QQ] Explore shelf ${key}: ${batch.items.length} further entries from place ${from}${goesOn ? '' : ', the last of the list'}`);
                return { items: batch.items, ...(goesOn ? { moreCursor: stamp(read, `${PAGED}${batch.next} ${key}`) } : {}) };
            }
            return { items: [] };
        },
    };
};

