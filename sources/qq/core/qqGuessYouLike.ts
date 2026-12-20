import type { FoliumSourceCollection, FoliumSourceFmCatalog, FoliumSourceSong } from '@folia/folium';
import { personalFmModes } from '@folia/folium-source-kit';
import { isQqError, qqText, qqTextKey } from './qqEnv';
import { normalizeQqSong } from './qqNormalize';
import { hasUsableQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqGuessYouLike.ts
// 猜您喜歡（QQ 的電臺 99）作為 QQ 的額外電臺（station）：電臺頁多一張卡，點了開 FM；FM 模式選擇器在它播的時候
// 換成它自己的「聽歌模式」。手機上排的探索、預設、熟悉對上同名的模式，下面那一格（R&B、助眠、動感 DJ……）當場景，
// 場景的 id 就是模式的 poolId。取歌只帶 poolId，不寫賬號的模式設定；模式選擇只在記憶體裡，換臺、FM 結束、重開都回預設。
// 預設模式照官方 Android 帶 pool 1000 取歌；認不出的模式、或按 pool 取不到時讀 `/user/guess-you-like` 的預設一批。

export const QQ_GUESS_YOU_LIKE_STATION = 'guess-you-like';

const FAMILIAR_NAME = '熟悉';
const EXPLORE_NAME = '探索';
const OTHER_CATEGORY = 'qq-other';
const SUGGESTED_CATEGORY = 'qq-suggested';
// 場景照預設私人 FM 目錄的樣子分成情緒、場景、曲風、語種幾行，名字對不上的放「其他」；同一行裡還是手機給的順序。
// 名字取自手機上的那一格，比對時不分大小寫、不看空格。行名是模組自己的文字（fm.category.*）。
const SCENE_ROWS: { id: string; names: string[] }[] = [
    { id: 'mood', names: ['深夜emo', '放松', '提神'] },
    { id: 'activity', names: ['宅家', '助眠', '暴汗时刻', '专注', '放假', '散步', '旅行', '起床', '通勤'] },
    { id: 'genre', names: ['动感DJ', 'R&B', 'Kpop', 'Lo-fi音乐', '年代金曲', 'AI尝鲜'] },
    { id: 'language', names: ['粤语'] },
];
const OTHER_ROW = { id: OTHER_CATEGORY };
const SUGGESTED_ROW = { id: SUGGESTED_CATEGORY };
// The texts of a row: the four shared ones, and the station's own two.
const ROW_TEXTS: Readonly<Record<string, string>> = {
    mood: 'fm.category.mood',
    activity: 'fm.category.activity',
    genre: 'fm.category.genre',
    language: 'fm.category.language',
    [OTHER_CATEGORY]: 'guessYouLike.other',
    [SUGGESTED_CATEGORY]: 'guessYouLike.suggested',
};
type QqFmMode = 'DEFAULT' | 'FAMILIAR' | 'EXPLORE' | 'SCENE_RCMD';
const modesOf = (ids: readonly QqFmMode[]) => personalFmModes(ids, id => qqTextKey(`fm.mode.${id}`));
const sceneKey = (name: string): string => name.toLowerCase().replace(/\s+/g, '');
const ROW_OF_SCENE = new Map(SCENE_ROWS.flatMap(row => row.names.map(name => [sceneKey(name), row.id] as const)));
// 目錄裡的名字可能帶「模式」（「探索模式」），比對時去掉。
const modeNameOf = (entry: any): string => (typeof entry?.name === 'string' ? entry.name.trim().replace(/模式$/, '') : '');
const CATALOG_TTL_MS = 10 * 60_000;

interface QqStationPools { familiar?: string; explore?: string }
interface QqStationCatalog { catalog: FoliumSourceFmCatalog; pools: QqStationPools; cover?: string }

// 模式選擇器和命令面板的標籤用電臺自己的名字：「猜您喜歡模式」。
const stationName = () => qqTextKey('guessYouLike.name');

/** 只有預設一種模式：讀不到目錄（舊後端、讀失敗）時電臺照樣能放預設的一批。 */
const defaultOnly = (): QqStationCatalog => ({
    catalog: { name: stationName(), modes: modesOf(['DEFAULT']), scenes: [], categories: [] },
    pools: {},
});

let catalogTask: Promise<QqStationCatalog> | null = null;
let catalogAt = 0;
// 為卡片封面讀的那一批預設歌：猜您喜歡是動態推薦，封面用它第一首的圖；點卡片開播（預設模式）時先放這一批，
// 不白白多耗一批。只留幾分鐘，過了就不用。
const COVER_BATCH_TTL_MS = 5 * 60_000;
let coverBatch: { songs: FoliumSourceSong[]; at: number } | null = null;
// 清掉的次數：清掉之前就在路上的封面那一批，回來時不再記下（不讓上一個賬號的歌留給下一個賬號）。
let generation = 0;

/** 換賬號、登出時清掉：模式目錄和封面那一批都跟著賬號。 */
export const clearQqGuessYouLikeCatalog = (): void => {
    generation += 1;
    catalogTask = null;
    catalogAt = 0;
    coverBatch = null;
};

const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const poolOf = (entry: any): string | null => {
    const pool = Number(entry?.poolId);
    return Number.isSafeInteger(pool) && pool > 0 ? String(pool) : null;
};

const readCatalog = async (): Promise<QqStationCatalog> => {
    const answer = await requestQq<any>('user_guess_you_like_modes');
    const pools: QqStationPools = {};
    let cover: string | undefined;
    let defaultCover: string | undefined;
    // 上排先認：熟悉、探索變成同名模式，它們的 pool 不再在場景裡出現第二次（推薦那一格常常就是它們）。
    const seen = new Set<string>();
    for (const entry of listOf(answer?.primaryModes)) {
        const name = modeNameOf(entry);
        const pool = poolOf(entry);
        if (!cover && typeof entry?.cover === 'string' && entry.cover) cover = entry.cover;
        if (!defaultCover && name === '默认' && typeof entry?.cover === 'string' && entry.cover) defaultCover = entry.cover;
        if (!pool) continue;
        if (name === FAMILIAR_NAME && !pools.familiar) { pools.familiar = pool; seen.add(pool); }
        else if (name === EXPLORE_NAME && !pools.explore) { pools.explore = pool; seen.add(pool); }
    }
    const others = listOf(answer?.primaryModes).filter(entry => ![FAMILIAR_NAME, EXPLORE_NAME, '默认'].includes(modeNameOf(entry)));
    // 場景按名字分行（上排其餘的模式也算場景）；手機給的建議另排一行，和場景重複的不再出現，去完是空的就沒有這一行。
    const scenes: FoliumSourceFmCatalog['scenes'] = [];
    const add = (entries: any[], categoryOf: (name: string) => string) => {
        for (const entry of entries) {
            const pool = poolOf(entry);
            const name = modeNameOf(entry);
            if (!pool || !name || seen.has(pool)) continue;
            seen.add(pool);
            scenes.push({ id: pool, category: categoryOf(name), label: name, keywords: [name, pool] });
        }
    };
    add([...listOf(answer?.scenes), ...others], name => ROW_OF_SCENE.get(sceneKey(name)) ?? OTHER_CATEGORY);
    add(listOf(answer?.recommended), () => SUGGESTED_CATEGORY);
    const rows = [...SCENE_ROWS, OTHER_ROW, SUGGESTED_ROW].filter(row => scenes.some(scene => scene.category === row.id));
    // 選擇器按目錄裡場景的先後排；先按行排好，同一行裡保持原來的順序。
    scenes.sort((a, b) => rows.findIndex(row => row.id === a.category) - rows.findIndex(row => row.id === b.category));
    const modes = modesOf([
        'DEFAULT',
        ...(pools.familiar ? ['FAMILIAR' as const] : []),
        ...(pools.explore ? ['EXPLORE' as const] : []),
        ...(scenes.length > 0 ? ['SCENE_RCMD' as const] : []),
    ]);
    console.info(`[QQProvider] guess-you-like-modes:read ${modes.length} modes, ${scenes.length} scenes`);
    return {
        catalog: {
            name: stationName(),
            modes,
            categories: rows.map(({ id }) => ({ id, label: qqTextKey(ROW_TEXTS[id]) })),
            scenes,
        },
        pools,
        ...(defaultCover || cover ? { cover: defaultCover || cover } : {}),
    };
};

/** 模式目錄，十分鐘內共用一份。讀不到就只有預設：電臺照樣能放，只是不能換模式。 */
const stationCatalog = (): Promise<QqStationCatalog> => {
    if (!catalogTask || Date.now() - catalogAt > CATALOG_TTL_MS) {
        catalogAt = Date.now();
        const task = readCatalog().catch(error => {
            if (!isQqError(error, 'unsupported')) {
                console.warn('[QQProvider] guess-you-like-modes:failed', error);
            }
            // 失敗的不留著：下一次再讀。
            if (catalogTask === task) catalogTask = null;
            return defaultOnly();
        });
        catalogTask = task;
    }
    return catalogTask;
};

export const getQqGuessYouLikeCatalog = async (): Promise<FoliumSourceFmCatalog> => (await stationCatalog()).catalog;

/** What getPersonalFm is asked with. */
export interface QqFmRequest { mode?: string; submode?: string | null; station?: string | null }

/** 官方 Android 選「預設模式」時取歌帶的 poolId（3.3.6 抓包）。 */
const DEFAULT_MODE_POOL = '1000';

/** 選中的模式對應哪個 poolId；預設模式是 DEFAULT_MODE_POOL；認不出或目錄讀不到時是 null，讀預設的一批。 */
const poolOfSelection = async (selected: QqFmRequest): Promise<string | null> => {
    if (selected.mode === 'DEFAULT' || selected.mode === undefined) return DEFAULT_MODE_POOL;
    if (selected.mode === 'SCENE_RCMD') {
        const scene = String(selected.submode ?? '');
        return /^[1-9]\d{0,9}$/.test(scene) ? scene : null;
    }
    if (selected.mode !== 'FAMILIAR' && selected.mode !== 'EXPLORE') return null;
    const { pools } = await stationCatalog();
    return (selected.mode === 'FAMILIAR' ? pools.familiar : pools.explore) ?? null;
};

const songsOf = (response: any): FoliumSourceSong[] => (Array.isArray(response?.songs) ? response.songs : [])
    .map(normalizeQqSong)
    .filter((song: FoliumSourceSong) => Boolean(song.lyricIds?.qq));

/**
 * 這個電臺的一批：選了模式按 poolId 取。按模式取不到（後端沒有這條路由、這個 pool 沒給歌、請求失敗）都退回預設的
 * 一批：場景的 poolId 是先前從目錄記下的，目錄或 pool 後來讀不到時，電臺照樣接著放，不變成沒歌。
 */
export const getQqGuessYouLikeBatch = async (selected: QqFmRequest): Promise<FoliumSourceSong[]> => {
    if (!hasUsableQqSession()) return [];
    const pool = await poolOfSelection(selected);
    // 點卡片開播（預設模式）時先放卡片封面那一批，不白白多耗一批；之後照預設模式的 pool 要。
    if ((!pool || pool === DEFAULT_MODE_POOL) && coverBatch && Date.now() - coverBatch.at < COVER_BATCH_TTL_MS) {
        const kept = coverBatch.songs;
        coverBatch = null;
        return kept;
    }
    if (pool) {
        try {
            const songs = songsOf(await requestQq<any>('user_guess_you_like_tracks', { pool }));
            if (songs.length > 0) return songs;
            console.info('[QQProvider] guess-you-like-pool:empty, default batch');
        } catch (error) {
            if (!isQqError(error, 'unsupported')) {
                console.warn('[QQProvider] guess-you-like-pool:failed, default batch', error);
            }
        }
    }
    return songsOf(await requestQq<any>('user_guess_you_like'));
};

/**
 * 電臺頁上這個電臺的卡片：登入了才有。猜您喜歡是動態推薦，封面用預設一批第一首的圖（這一批留給開播用），
 * 讀不到歌才借預設模式的圖。
 */
export const getQqGuessYouLikeCard = async (): Promise<FoliumSourceCollection | null> => {
    if (!hasUsableQqSession()) return null;
    const mine = generation;
    const songs = await requestQq<any>('user_guess_you_like').then(songsOf).catch(error => {
        console.warn('[QQProvider] guess-you-like-cover:failed', error);
        return [] as FoliumSourceSong[];
    });
    if (songs.length > 0 && mine === generation) coverBatch = { songs, at: Date.now() };
    const cover = songs.find(song => song.album?.coverUrl)?.album?.coverUrl
        || (mine === generation ? (await stationCatalog()).cover : undefined);
    return {
        id: `station-${QQ_GUESS_YOU_LIKE_STATION}`,
        type: 'radio',
        name: qqText('guessYouLike.name'),
        description: qqText('guessYouLike.description'),
        ...(cover ? { coverUrl: cover } : {}),
        personalFm: { mode: 'DEFAULT', scene: null, station: QQ_GUESS_YOU_LIKE_STATION },
    };
};
