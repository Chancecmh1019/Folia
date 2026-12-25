import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as LocalMetadataFill from '../../src/services/localMetadataFill';
import type { autoMatchedCoverLane as CoverLane } from '../../src/services/localMetadataCoverDownloads';
import type { useLocalLibrarySettingsStore as SettingsStore } from '../../src/stores/useLocalLibrarySettingsStore';
import type { LocalSong } from '../../src/types';
import { EMBEDDED_METADATA_VERSION } from '../../src/utils/localSongMetadata';
import { forgetOnlineMatch } from '../../src/utils/localSongFieldPlan';
import { explore, type FormalAction } from './explorer';

// test/formal/localMetadataFillWrites.model.test.ts
// 本地歌後設資料後臺補缺寫庫的一側的有界窮舉模型：真的佇列（localMetadataFillQueue.ts）、真的 process 與還原（localMetadataFill.ts）、
// 真的單首補缺（localSongMetadataMatchService.ts 的 fillLocalSongMetadataOnline）、真的封面那一路（localMetadataCoverDownloads.ts
// 的下載、寫快取和全應用一條的 localMetadataCoverLane）。搜尋寫完庫就放開名額，封面在那一路里下。動作：兩首歌各自入隊、
// 在跑的那次搜尋有結果 / 沒結果 / 出錯、封面下載完成 / 失敗、封面寫進快取（寫快取掛起到這個動作才寫）、還原一首、還原全部、
// 取消、四個後設資料開關全關和再開啟、只關 / 只開封面開關、a 的檔案變了（檔案自帶的封面勝出，線上封面關掉），這些動作的所有交錯。
// 每次搜尋的結果帶一張自己的封面（URL 按那次執行編號），同一首匹配兩次就是先後兩張封面。
// 還原（這裡都是全欄位還原）忘掉存著的自動匹配並記成 'restored'。'asks' 變體裡 a 可以不帶 force 地入隊（“全關後再開啟”也是不帶 force 的
// 入隊），讀庫和排進佇列是兩步，中間可以插進還原。
// 要保證的是：還原、取消、全關之後，在那之前開始的那次不再寫庫（欄位、匹配狀態）、它的封面不再開始下載、不再寫封面快取；
// 還原過的歌，還原前開始的那次寫不進匹配；在帶 force 的入隊或檔案變化之前，補缺不再碰它，不帶 force 的入隊讀在還原前、
// 排進在還原後也一樣（模型自己記哪些歌還原過，不看庫裡的標記）；
// 全關時不再發搜尋和封面下載；決定寫快取的那一刻庫裡顯示著這張；封面快取裡有某首的線上封面時，庫裡這首一定還顯示著這張
// （useOnlineCover 且 URL 相同），同一首先後兩張封面時快取裡只會是後一張；庫裡不再顯示的封面，還在下的、還在寫快取的都已 abort
// （只關封面開關、檔案變了也一樣）；每次寫庫都帶著那次執行的 signal。
//
// 寫庫的函式（localLibraryFieldPlanWrites.ts）換成替身，按真函式的約定在“事務裡”看 signal：已 abort 就不寫。所以這裡查的是
// 被檢查的程式碼有沒有把 signal 帶到每一次寫、還原/取消/全關有沒有真的 abort 掉在跑的那次、寫封面快取前後有沒有核對庫裡的現狀。
// 搜尋和封面下載交回由動作來了結的 promise。每個動作之後等到微任務全部跑完再看結果。

type Song = 'a' | 'b';
/**
 * 三個變體分開走，各自的狀態空間才走得完：'stops' 是兩首歌和還原 / 取消 / 全關，寫快取一呼叫就寫完；'cover' 只有 a 一首，
 * 寫快取掛起到“a cover stored”才寫，走還原 / 取消 / 只關和只開封面開關 / 檔案變了（這些都按歌或整路動，b 在場只會讓狀態翻倍；
 * 全關已由 'stops' 走過，它對封面那一路做的和只關封面開關一樣是取消整路）；'asks' 只有 a 一首、封面開關關著（不下封面），
 * 走帶 force 的入隊、拆成“讀庫”和“排進佇列”兩步的不帶 force 的入隊，和還原 / 取消 / 全關的交錯（放進 'stops' 狀態翻倍，走不完）。
 */
type Variant = 'stops' | 'cover' | 'asks';
let variant: Variant = 'stops';
let SONGS: Song[] = ['a', 'b'];

interface Run {
    song: Song;
    /** 第幾次搜尋（從 0 數）：和這首歌最近一次還原時已開始的搜尋數比，看它是不是還原前開始的。 */
    index: number;
    signal: AbortSignal;
    /** 這次搜到的結果帶的封面。 */
    coverUrl: string;
    /** 還原、取消或全關時它還在跑、或它的封面可能還在下：從那以後它不能再寫任何東西，封面也不能再開始下。 */
    stopped: boolean;
}

interface Download {
    run?: Run;
    song: Song;
    coverUrl: string;
    signal?: AbortSignal;
    resolve: () => void;
    reject: () => void;
}

interface Store {
    song: Song;
    coverUrl: string;
    run?: Run;
    /** 它那次下載的 signal。 */
    signal?: AbortSignal;
    resolve: () => void;
}

const world = vi.hoisted(() => ({
    enabled: true,
    coverOn: true,
    songs: {} as Record<string, LocalSong>,
    /** 封面快取：歌 → 快取裡那張圖的 URL。 */
    cache: {} as Record<string, string>,
    runs: [] as Run[],
    /** 歌 → 它最近一次還原時已經開始了幾次搜尋：編號小於它的那些是還原前開始的。 */
    restoredAfterRuns: {} as Record<string, number>,
    /** 還原忘掉了自動匹配、之後還沒有帶 force 的入隊或檔案變化的歌：補缺不能自己再排它。 */
    restoredUnasked: [] as string[],
    /** 下一次 bulkGet（'asks' 變體裡入隊讀庫）掛起，讀到的是那一刻的記錄，到“讀完”這個動作才交回；值是這次帶不帶 force。 */
    holdNextRead: null as null | 'forced' | 'unforced',
    /** 這條路徑上 a 被不帶 force、帶 force 地問過幾次。 */
    unforcedAsks: 0,
    forcedAsks: 0,
    /** 掛起的讀：入隊讀到了記錄，還沒排進佇列。staleByRestore：讀之後這首被還原過（還原在後，以還原為準）。 */
    reads: [] as Array<{ song: Song; state: string | null; ask: 'forced' | 'unforced'; staleByRestore: boolean; resolve: () => void }>,
    searches: [] as Array<{ run: Run; resolve: (found: boolean) => void; reject: () => void }>,
    downloads: [] as Download[],
    /** 還沒寫完的封面快取（寫在了結的那一刻）；holdStores 關著時一呼叫就寫完。 */
    stores: [] as Store[],
    holdStores: false,
    /** 這一步裡發出的搜尋和下載。 */
    requests: 0,
    violations: [] as string[],
}));

const runOf = (signal: AbortSignal | undefined): Run | undefined => world.runs.find(run => run.signal === signal);
const runOfCover = (coverUrl: string): Run | undefined => world.runs.find(run => run.coverUrl === coverUrl);
/** 庫裡這首此刻顯示的線上封面；沒顯示線上封面時 undefined。 */
const shownCoverOf = (song: string): string | undefined => (
    world.songs[song]?.useOnlineCover ? world.songs[song].onlineMetadata?.coverUrl : undefined
);

/**
 * 替身寫庫的入口：沒帶 signal 記一筆違規；signal 已 abort 不寫（真函式在事務裡這樣做）；寫了的話，那次要是已被叫停、
 * 或是在這首最近一次還原之前開始的，也記違規。
 */
const guardWrite = (what: string, songId: string, signal: AbortSignal | undefined): boolean => {
    if (!signal) {
        world.violations.push(`${what} ${songId} 没带 signal`);
        return true;
    }
    if (signal.aborted) return false;
    const run = runOf(signal);
    if (run?.stopped) world.violations.push(`${what} ${songId}：那次已被叫停，signal 却没 abort`);
    if (run && run.index < (world.restoredAfterRuns[songId] ?? 0)) world.violations.push(`${what} ${songId}：还原前开始的那次写进了库`);
    return true;
};

vi.mock('../../src/services/appDatabase', () => {
    const get = async (id: string) => world.songs[id];
    return {
        appDatabase: {
            local_music: {
                get,
                toArray: async () => Object.values(world.songs),
                bulkGet: async (ids: string[]) => {
                    const snapshot = ids.map(id => world.songs[id]);
                    const ask = world.holdNextRead;
                    if (!ask) return snapshot;
                    world.holdNextRead = null;
                    return new Promise((resolve) => {
                        world.reads.push({
                            song: ids[0] as Song,
                            state: snapshot[0]?.metadataMatchState?.result ?? null,
                            ask,
                            staleByRestore: false,
                            resolve: () => resolve(snapshot),
                        });
                    });
                },
            },
            local_library_assignments: {
                get: async () => undefined,
                toArray: async () => [],
                bulkGet: async (ids: string[]) => ids.map(() => undefined),
            },
        },
    };
});

vi.mock('../../src/services/localLibraryFieldPlanWrites', () => {
    const turnCoversOff = (songIds: readonly string[] | 'all') => {
        const ids = songIds === 'all' ? Object.keys(world.songs) : songIds;
        const changed = ids.filter(id => world.songs[id]?.useOnlineCover);
        changed.forEach(id => { world.songs[id] = { ...world.songs[id], useOnlineCover: false }; });
        return { changedSongIds: changed, coverChanges: changed.map(songId => ({ songId, useOnlineCover: false })) };
    };
    return {
        applyAutoMatchedOnlineMetadata: async (songId: string, metadata: { coverUrl?: string }, settings: { autoMatchCover: boolean }, now: number, options?: { signal?: AbortSignal }) => {
            if (!guardWrite('写匹配', songId, options?.signal)) return { status: 'skipped' };
            const song = world.songs[songId];
            const useOnlineCover = settings.autoMatchCover && Boolean(metadata.coverUrl);
            world.songs[songId] = {
                ...song,
                onlineMetadata: { source: 'qq', artists: [], coverUrl: metadata.coverUrl, matchMode: 'strict', matchedAt: now, fileSignature: song.fileSignature },
                metadataMatchState: { attemptedAt: now, result: 'matched' },
                useOnlineCover,
            };
            // 同真函式：開關切了，或一直顯示著線上封面但換了一張，都算封面變了。
            const toggled = useOnlineCover !== Boolean(song.useOnlineCover);
            const moved = useOnlineCover && Boolean(song.useOnlineCover) && song.onlineMetadata?.coverUrl !== metadata.coverUrl;
            return {
                status: 'applied',
                changed: true,
                coverChange: toggled || moved ? { songId, useOnlineCover, coverUrl: metadata.coverUrl } : undefined,
            };
        },
        recordLocalSongMetadataMatchState: async (songId: string, next: (previous: unknown) => unknown, options?: { signal?: AbortSignal }) => {
            if (!guardWrite('记匹配状态', songId, options?.signal)) return;
            world.songs[songId] = { ...world.songs[songId], metadataMatchState: next(world.songs[songId].metadataMatchState) as LocalSong['metadataMatchState'] };
        },
        // 沒給 fields 是檔案變了：檔案自帶的封面勝出，線上封面關掉。
        reconcileLocalSongFieldPlans: async (songIds: readonly string[] | 'all', settings: { autoMatchCover: boolean }, fields?: readonly string[], options?: { mode?: string }) => (
            fields === undefined || (fields.includes('cover') && !settings.autoMatchCover && options?.mode !== 'fill')
                ? turnCoversOff(songIds)
                : { changedSongIds: [], coverChanges: [] }
        ),
        // 全欄位還原：自動匹配換上的封面關掉，存著的自動匹配忘掉並記成 'restored'（真函式的 forgetOnlineMatch），
        // 只忘掉了匹配的歌也算改了。只有一批；寫之前同真函式先把這一批交給 beforeBatch。
        restoreAutoMatchedFieldPlans: async (songIds: readonly string[] | 'all', _fields?: unknown, options?: { beforeBatch?: (ids: readonly string[]) => void }) => {
            const ids = songIds === 'all' ? Object.keys(world.songs) : songIds;
            options?.beforeBatch?.(ids);
            const result = turnCoversOff(songIds);
            const forgotten = ids.filter(id => world.songs[id]?.onlineMetadata?.matchMode === 'strict');
            forgotten.forEach(id => { world.songs[id] = forgetOnlineMatch(world.songs[id], 1); });
            world.restoredUnasked = [...new Set([...world.restoredUnasked, ...forgotten])];
            return { ...result, changedSongIds: [...new Set([...result.changedSongIds, ...forgotten])] };
        },
    };
});

vi.mock('../../src/services/onlineMetadataSearchService', () => ({
    isLocalMetadataAutoMatchEnabled: () => world.enabled,
    findAutomaticOnlineMetadataCandidate: (song: LocalSong, signal: AbortSignal) => new Promise((resolve, reject) => {
        world.requests += 1;
        const index = world.runs.length;
        const run = { song: song.id as Song, index, signal, coverUrl: `https://cover.test/${song.id}/${index}`, stopped: false };
        world.runs.push(run);
        world.searches.push({
            run,
            resolve: found => resolve(found ? {
                source: 'qq', songId: `mid-${song.id}`, title: 'Online', artists: [{ name: 'Artist' }], coverUrl: run.coverUrl,
                durationMs: 1, score: 90, titleMatched: true, artistMatched: true, albumMatched: true, durationMatched: true,
                raw: { id: 1, name: 'Online', artists: [], album: { id: 0, name: '' }, durationMs: 1 },
            } : null),
            reject: () => reject(new Error('search failed')),
        });
    }),
}));

vi.mock('../../src/services/coverCache', () => ({
    fetchCoverBlob: (coverUrl: string, signal?: AbortSignal) => new Promise((resolve, reject) => {
        world.requests += 1;
        if (!signal) world.violations.push(`下载封面 ${coverUrl} 没带 signal`);
        const run = runOfCover(coverUrl);
        if (run?.stopped) world.violations.push(`下载封面 ${coverUrl}：那次已被叫停，封面却开始下了`);
        const download: Download = {
            run,
            song: run?.song ?? 'a',
            coverUrl,
            signal,
            resolve: () => resolve({ url: coverUrl, run, signal }),
            reject: () => reject(new Error('download failed')),
        };
        world.downloads.push(download);
    }),
    storeLocalSongOnlineCover: (songId: string, blob: { url: string; run?: Run; signal?: AbortSignal }) => new Promise<boolean>((resolve) => {
        if (blob.run?.stopped) world.violations.push(`写封面缓存 ${songId}：那次已被叫停`);
        if (shownCoverOf(songId) !== blob.url) world.violations.push(`写封面缓存 ${songId}：库里此刻没显示这张`);
        if (!world.holdStores) {
            world.cache[songId] = blob.url;
            resolve(true);
            return;
        }
        world.stores.push({
            song: songId as Song,
            coverUrl: blob.url,
            run: blob.run,
            signal: blob.signal,
            resolve: () => {
                world.cache[songId] = blob.url;
                resolve(true);
            },
        });
    }),
    getLocalSongCoverCacheKey: (songId: string) => `cover_local_${songId}`,
    removeCachedCover: async (cacheKey: string) => { delete world.cache[cacheKey.replace('cover_local_', '')]; },
}));

vi.mock('../../src/services/onlineMusic/crossSource', () => ({ participants: () => ({ ready: ['qq'], skipped: [] }) }));
vi.mock('../../src/services/localLibraryEntityRepository', () => ({
    getLocalLibraryAssignment: async () => undefined,
    resolveEntityRedirect: async () => undefined,
}));
vi.mock('../../src/services/localSongMatchSelectionService', () => ({ applyLocalSongMatchSelection: vi.fn() }));
vi.mock('../../src/services/localMusicEvents', () => ({ notifyLocalMusicUpdated: () => {}, notifyLocalSongsPatched: () => {}, notifyLocalSongMatchStored: () => {} }));

interface System {
    fill: typeof LocalMetadataFill;
    store: typeof SettingsStore;
    coverLane: typeof CoverLane;
}

interface Observed {
    enabled: boolean;
    coverOn: boolean;
    songs: Array<{ id: string; cover: boolean; state: string | null; restoredUnasked: boolean }>;
    /** 掛起的不帶 force 的入隊：讀的是哪首、讀到的狀態。 */
    reads: Array<{ song: Song; state: string | null; ask: 'forced' | 'unforced'; staleByRestore: boolean }>;
    unforcedAsks: number;
    forcedAsks: number;
    /** 歌 → 快取裡那張是不是庫里正顯示的那張（URL 按執行編號，只記相對關係，狀態才走得完）。 */
    cache: Record<string, 'shown' | 'stale'>;
    searches: Array<{ song: Song; aborted: boolean; stopped: boolean }>;
    /** 還在下的封面：是不是庫里正顯示的那張、是否已 abort、它那次是否已被叫停。 */
    downloads: Array<{ song: Song; shown: boolean; aborted: boolean; stopped: boolean }>;
    /** 還在寫的封面快取：是不是庫里正顯示的那張、它那次下載是否已 abort。 */
    stores: Array<{ song: Song; shown: boolean; aborted: boolean }>;
    /** 封面那一路里在等的歌（排在還沒了結的同一首後面的那張）。 */
    coverWaiting: string[];
    pending: string[];
    violations: string[];
    /** 不可列舉：這一步發出的請求數。 */
    requests?: number;
    /** 不可列舉：補缺此刻還要做的歌（在等、在搜或等重試），isLocalMetadataFillDueFor 說的。 */
    due?: string[];
}

const quiesce = () => new Promise<void>((resolve) => { setImmediate(resolve); });

const songRecord = (id: Song): LocalSong => ({
    id,
    fileName: `${id}.flac`,
    filePath: `Music/${id}.flac`,
    title: id,
    titleOrigin: 'import',
    importedMetadata: { title: id, titleSource: 'filename', artistNames: [], artistSource: 'none' },
    duration: 1,
    fileSize: 1,
    fileSignature: `sig-${id}`,
    mimeType: 'audio/flac',
    addedAt: 1,
    embeddedMetadataVersion: EMBEDDED_METADATA_VERSION,
});

const step = async (act: () => unknown) => {
    world.requests = 0;
    await act();
    await quiesce();
    await quiesce();
};

/** 還原、取消、全關時還在跑的那些：從此不許再寫。 */
const stopRuns = (songs: readonly Song[]) => {
    world.runs.forEach(run => { if (songs.includes(run.song) && !run.signal.aborted) run.stopped = true; });
};

/** 還原這幾首：這一刻之前開始的搜尋從此寫不進它們。 */
const noteRestore = (songs: readonly Song[]) => {
    stopRuns(songs);
    songs.forEach(song => { world.restoredAfterRuns[song] = world.runs.length; });
    world.reads.forEach(read => { if (songs.includes(read.song)) read.staleByRestore = true; });
};

const ALL_METADATA = (on: boolean) => ({ autoMatchTitle: on, autoMatchArtists: on, autoMatchAlbum: on, autoMatchCover: on });

const actions = (system: System): FormalAction<System>[] => {
    // b 只從外面入隊一次：兩首歌對被檢查的程式碼是對稱的（同一個佇列、同一路、同樣的寫庫），同一首反覆匹配、新舊封面交錯由 a 來走就
    // 走遍了，b 只用來看“另一首不受影響”（別的歌的放棄、還原、取消不碰它），一次就夠。
    // 深度為什麼夠：a 的一輪“入隊 → 搜到 → 下完 → 寫快取”是 4 步，再要一輪新封面和舊的交錯又是 4 步，叫停類動作（還原、取消、
    // 開關、檔案變了）插在其中任一步之間、再加 b 的一輪，都在 20 步以內；而且 explore 要求最後一層不再出現新狀態才算走完
    // （exhausted），不夠深會直接不通過，不會悄悄漏掉。
    const list: FormalAction<System>[] = SONGS
        // 'cover' 變體裡 a 跑過兩次以後不再從外面入隊：先後兩張封面的交錯兩次就走遍了（開封面開關、檔案變了還會再排它）；
        // 'asks' 裡帶 force 的入隊另走下面拆成兩步的那個。
        .filter(() => variant !== 'asks')
        .filter(song => (song === 'a'
            ? variant === 'stops' || world.runs.filter(run => run.song === 'a').length < 2
            : !world.runs.some(run => run.song === song)))
        .map(song => ({
            label: `enqueue ${song}`,
            run: () => step(() => {
                world.restoredUnasked = world.restoredUnasked.filter(id => id !== song);
                return system.fill.enqueueLocalMetadataFill([song], { force: true });
            }),
        }));
    // 'asks' 裡兩種入隊（帶 force：使用者要求、檔案變了；不帶 force：開啟開關、播放前的插隊）都拆成兩步：讀庫（讀到那一刻的
    // 記錄）和排進佇列（“read lands”），中間可以插進還原等任何動作。不論這首還原過沒有都可以這樣問（還原沒打上標記時它也得
    // 看得出來）；只問 a，同時只掛一個讀，每種一條路徑上最多問兩次：一次在還原前讀、還原後排進，一次在還原後讀，就走遍了。
    // 帶 force 的入隊只有讀在最近一次還原之後，才讓這首重新可搜（還原在後，以還原為準）。
    // 沒走兩首歌的組合：各首之間只通過全部還原、取消、全關整體相連，這幾種在 'stops' 變體裡已經用兩首歌走過。
    if (variant === 'asks' && world.reads.length === 0) {
        if (world.forcedAsks < 2) list.push({
            label: 'enqueue a',
            run: () => step(() => {
                world.forcedAsks += 1;
                world.holdNextRead = 'forced';
                void system.fill.enqueueLocalMetadataFill(['a'], { force: true });
            }),
        });
        if (world.unforcedAsks < 2) list.push({
            label: 'enqueue a unforced',
            run: () => step(() => {
                world.unforcedAsks += 1;
                world.holdNextRead = 'unforced';
                void system.fill.enqueueLocalMetadataFill(['a']);
            }),
        });
    }
    world.reads.forEach(read => list.push({
        label: `${read.song} ${read.ask} read lands`,
        run: () => step(() => {
            world.reads = world.reads.filter(candidate => candidate !== read);
            if (read.ask === 'forced' && !read.staleByRestore) {
                world.restoredUnasked = world.restoredUnasked.filter(id => id !== read.song);
            }
            read.resolve();
        }),
    }));
    world.searches.forEach(search => {
        const take = () => { world.searches = world.searches.filter(candidate => candidate !== search); };
        list.push(
            { label: `${search.run.song} found`, run: () => step(() => { take(); search.resolve(true); }) },
            { label: `${search.run.song} none`, run: () => step(() => { take(); search.resolve(false); }) },
            { label: `${search.run.song} search fails`, run: () => step(() => { take(); search.reject(); }) },
        );
    });
    world.downloads.forEach(download => {
        const take = () => { world.downloads = world.downloads.filter(candidate => candidate !== download); };
        list.push(
            { label: `${download.song} cover`, run: () => step(() => { take(); download.resolve(); }) },
            { label: `${download.song} cover fails`, run: () => step(() => { take(); download.reject(); }) },
        );
    });
    world.stores.forEach(store => list.push({
        label: `${store.song} cover stored`,
        run: () => step(() => {
            world.stores = world.stores.filter(candidate => candidate !== store);
            store.resolve();
        }),
    }));
    // 只在開著時動封面開關：全關時開啟封面開關就不再是全關，那是 on again 走的路。
    if (variant === 'cover' && world.enabled) list.push(
        world.coverOn
            ? { label: 'cover off', run: () => step(() => { world.coverOn = false; system.store.setState({ autoMatchCover: false }); }) }
            : { label: 'cover on', run: () => step(() => { world.coverOn = true; system.store.setState({ autoMatchCover: true }); }) },
    );
    // 檔案變了只在 a 顯示著線上封面時有新東西可看（不顯示時它只是又把 a 排進去，和 enqueue a 一樣）。
    if (variant === 'cover' && world.songs.a.useOnlineCover) {
        list.push({
            label: 'file changed a',
            run: () => step(() => {
                world.restoredUnasked = world.restoredUnasked.filter(id => id !== 'a');
                return system.fill.handleLocalSongFilesChanged(['a']);
            }),
        });
    }
    SONGS.forEach(song => list.push({
        label: `restore ${song}`,
        run: () => step(() => { noteRestore([song]); return system.fill.restoreAutoMatchedMetadata([song]); }),
    }));
    if (variant === 'stops') list.push({
        label: 'restore all',
        run: () => step(() => { noteRestore(SONGS); return system.fill.restoreAutoMatchedMetadata('all'); }),
    });
    list.push({ label: 'cancel', run: () => step(() => { stopRuns(SONGS); system.fill.cancelLocalMetadataFill(); }) });
    if (variant === 'stops') list.push(
        world.enabled
            ? {
                label: 'all off',
                run: () => step(() => {
                    stopRuns(SONGS);
                    world.enabled = false;
                    world.coverOn = false;
                    system.store.setState(ALL_METADATA(false));
                }),
            }
            : {
                label: 'on again',
                run: () => step(() => {
                    world.enabled = true;
                    world.coverOn = true;
                    system.store.setState(ALL_METADATA(true));
                }),
            },
    );
    return list;
};

const observe = (system: System): Observed => {
    const observed: Observed = {
        enabled: world.enabled,
        coverOn: world.coverOn,
        songs: SONGS.map(id => ({
            id,
            cover: Boolean(world.songs[id].useOnlineCover),
            state: world.songs[id].metadataMatchState?.result ?? null,
            restoredUnasked: world.restoredUnasked.includes(id),
        })),
        reads: world.reads.map(read => ({ song: read.song, state: read.state, ask: read.ask, staleByRestore: read.staleByRestore })),
        unforcedAsks: world.unforcedAsks,
        forcedAsks: world.forcedAsks,
        cache: Object.fromEntries(Object.entries(world.cache).map(([song, url]) => [song, url === shownCoverOf(song) ? 'shown' : 'stale'])),
        searches: world.searches.map(search => ({ song: search.run.song, aborted: search.run.signal.aborted, stopped: search.run.stopped })),
        downloads: world.downloads.map(download => ({
            song: download.song,
            shown: download.coverUrl === shownCoverOf(download.song),
            aborted: Boolean(download.signal?.aborted),
            stopped: Boolean(download.run?.stopped),
        })),
        stores: world.stores.map(store => ({
            song: store.song,
            shown: store.coverUrl === shownCoverOf(store.song),
            aborted: Boolean(store.signal?.aborted),
        })),
        coverWaiting: system.coverLane.getState().pending.map(request => request.songId),
        pending: [...system.fill.getLocalMetadataFillProgress().pending ? ['pending'] : []],
        violations: [...world.violations],
    };
    Object.defineProperty(observed, 'requests', { value: world.requests, enumerable: false });
    Object.defineProperty(observed, 'due', { value: SONGS.filter(song => system.fill.isLocalMetadataFillDueFor(song)), enumerable: false });
    return observed;
};

const exploreWrites = async (which: Variant) => {
    variant = which;
    SONGS = which === 'stops' ? ['a', 'b'] : ['a'];
    world.holdStores = which === 'cover';
    const result = await explore<System, Observed>({
        name: `localMetadataFillWrites/${which}`,
        // 'asks' 只有 a 一首、沒有封面那一路：最長的有趣路徑（兩次帶 force、兩次不帶 force 的入隊各自讀完、其間還原、搜尋了結）
        // 也在 14 步以內，走完靠最後一層不再出新狀態來保證。
        maxDepth: which === 'asks' ? 14 : 20,
        maxStates: 40000,
        setup: async () => {
            world.enabled = true;
            world.coverOn = which !== 'asks';
            world.stores = [];
            world.songs = { a: songRecord('a'), b: songRecord('b') };
            world.cache = {};
            world.runs = [];
            world.restoredAfterRuns = {};
            world.restoredUnasked = [];
            world.holdNextRead = null;
            world.unforcedAsks = 0;
            world.forcedAsks = 0;
            world.reads = [];
            world.searches = [];
            world.downloads = [];
            world.requests = 0;
            world.violations = [];
            vi.resetModules();
            const store = (await import('../../src/stores/useLocalLibrarySettingsStore')).useLocalLibrarySettingsStore;
            store.setState({ autoMatchLyrics: true, ...ALL_METADATA(true), autoMatchCover: world.coverOn });
            const fill = await import('../../src/services/localMetadataFill');
            const { autoMatchedCoverLane } = await import('../../src/services/localMetadataCoverDownloads');
            return { fill, store, coverLane: autoMatchedCoverLane };
        },
        teardown: async (system) => {
            await system.fill.resetLocalMetadataFill();
        },
        actions,
        observe,
        invariants: {
            '每次写库和下载都带着那次运行的 signal，叫停之后的那次不再写': ({ violations }) => (violations.length > 0 ? violations.join('；') : null),
            '封面缓存里有的在线封面，库里这首一定还显示着（先后两张时只会是后一张）': ({ cache }) => {
                const stale = Object.entries(cache).filter(([, shown]) => shown === 'stale');
                return stale.length > 0 ? `缓存着库里没在显示的封面：${stale.map(([songId]) => songId).join('、')}` : null;
            },
            '库里不再显示的封面，还在下的、还在写缓存的都已 abort': ({ downloads, stores }) => {
                const live = downloads.filter(download => !download.shown && !download.aborted);
                if (live.length > 0) return `${live.map(download => download.song).join('、')} 的封面库里已不显示，却还在下`;
                const writing = stores.filter(store => !store.shown && !store.aborted);
                return writing.length > 0 ? `${writing.map(store => store.song).join('、')} 的封面库里已不显示，却还在写缓存且没 abort` : null;
            },
            '叫停的那次都已 abort': ({ searches }) => {
                const live = searches.filter(search => search.stopped && !search.aborted);
                return live.length > 0 ? `${live.map(search => search.song).join('、')} 被叫停了却没 abort` : null;
            },
        },
        transitions: {
            '全关时不发搜索、不下封面': (before, _label, after) => (
                !before.enabled && !after.enabled && (after.requests ?? 0) > 0 ? `全关着却发了 ${after.requests} 个请求` : null
            ),
            '还原、取消、全关、关封面这一步本身不发请求': (_before, label, after) => (
                /^(restore|cancel|all off|cover off)/.test(label) && (after.requests ?? 0) > 0 ? `${label} 这一步发了请求` : null
            ),
            // 看的是模型自己記的“還原後還沒人要求過”，不是庫裡的 'restored'：還原沒打上這個標記，也抓得到。
            '还原过的歌，在带 force 的入队或文件变化之前，补缺不再碰它': (before, label, after) => {
                const touched = after.songs.filter(song => (
                    song.restoredUnasked && !before.due?.includes(song.id) && after.due?.includes(song.id)
                ));
                return touched.length > 0 ? `${label} 把还原过的 ${touched.map(song => song.id).join('、')} 排进了补缺` : null;
            },
        },
    });
    expect(result.exhausted).toBe(true);
};

describe('formal: local metadata fill writes', () => {
    beforeAll(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    it('writes nothing for a run once it was restored, cancelled or switched off, and caches only the cover the library shows', async () => {
        await exploreWrites('stops');
    }, 600_000);

    it('downloads and caches no cover once only the cover switch is off or the file brings its own', async () => {
        await exploreWrites('cover');
    }, 600_000);

    it('does not search a restored song again on an ask that read it before the restore, forced or not', async () => {
        await exploreWrites('asks');
    }, 600_000);
});
