import React, { useState } from 'react';
import ExploreSurface from '../../src/components/app/home/explore/ExploreSurface';
import { registerOnlineMusicProvider } from '../../src/services/onlineMusic/providerRegistry';
import { noteSongListened, noteSongPlayed, resetRecentPlays } from '../../src/components/app/home/explore/recentPlays';
import { useExploreFeedStore } from '../../src/stores/useExploreFeedStore';
import { useOnlineProviderAccountStore } from '../../src/stores/useOnlineProviderAccountStore';
import { bass, mid, treble } from '../../src/stores/motionSignals';
import { setCurrentSong, setPlayerState } from '../../src/stores/usePlaybackStore';
import { PlayerState } from '../../src/types';
import type { UnifiedSong } from '../../src/types';
import type { OnlineMusicProvider, ProviderCollection, ProviderExploreItem, ProviderExploreSection } from '../../src/types/onlineMusic';
import type { ProbeDefinition } from './definition';
// dev/probes/exploreSurface.probe.tsx

/**
 * 首頁的“探索”分頁只有登入了帶推薦頁的平臺才出現，整應用測試走不到。這裡掛一個假平臺：
 * 第一頁六欄（比視窗高，要滾動才到底），第一欄的“更多”再給三首。滾到底時，下一頁是空的，
 * 再下一頁第一次讀失敗、重試後給出最後一欄。
 * 用來看卡片排版、明暗兩套配色，以及點歌、點卡片、讀更多、讀失敗後重試、收起再回來這幾條路。
 * 每逢第二次讀第一頁，頭兩欄對調著給（真實平臺每次給的順序不一樣）；頁面該按第一次的順序排。
 * “換一批”平時不重讀頁面：第一欄換成“更多”後面那三首，別的欄沒有可換的。要看重讀頁面的那條路，
 * 先按“sections have no further items”（之後欄內“更多”答“沒有了”），再按“換一批”。
 * 頂上的按鈕還能讓下一次讀第一頁停住不答、放行，或者失敗一次，以及把“Playlist 1”當作剛被取消收藏。
 * “hear a song”當作剛在應用裡聽了一首新歌（應用自己的“最近播放”一欄就出現在最前面），
 * “hear the oldest again”當作把最早聽的那首又聽了一遍，“hear the second again”是第二首：
 * 聽過不止一次的歌另有一欄“再聽一次”，排在“最近播放”後面。每次開啟頁面，這份記錄從空開始。
 * 點一首歌，它就成了播放器上正在響的那首（真應用裡是播放器做的事）；“pause”讓它停住。
 * “hum”開始像播放器那樣每幀寫音量，是一段平平的低音；“kick”是這段低音裡的一記鼓。
 * 地址帶 `&slow=<毫秒>` 時，每次讀取都等這麼久才答，用來看讀取期間的樣子。
 *
 * 地址帶 `&sample=page` 時，第一頁換成照真實推薦頁的構成編的內容：歌曲和合輯是 16:9 的影片
 * 截圖，歌手是圓頭像，標題有長有短，有一欄只有一首，最後一欄只有一首但還有“更多”。不帶時是上面那六欄。
 * 再帶 `&stills=<影片 id>,<影片 id>…` 時，寬封面換成這些公開影片的真實截圖（要聯網）。
 */
const PROVIDER_ID = 'explore-probe';
const showsSamplePage = new URLSearchParams(window.location.search).get('sample') === 'page';
const stills = (new URLSearchParams(window.location.search).get('stills') ?? '').split(',').filter(id => /^[\w-]{11}$/.test(id));
const slowMs = Number(new URLSearchParams(window.location.search).get('slow')) || 0;
const slowly = () => new Promise<void>(resolve => { setTimeout(resolve, slowMs); });
// 應用自己的“最近播放”存在 localStorage 裡；每次開啟頁面從空開始，測試之間互不相干。
localStorage.removeItem('folia_recent_plays');
resetRecentPlays();
const ACCOUNT_ID = 'probe';
let songsHeard = 0;
let refusalsLeft = 1;
let firstPageReads = 0;
// 停住時，讀第一頁要等到放行；`refusesFirstPage` 讓下一次讀第一頁失敗一次。
let release: (() => void) | null = null;
let held: Promise<void> | null = null;
let refusesFirstPage = false;

const cover = (hue: number, wide = false) => {
    if (wide && stills.length > 0) return `https://i.ytimg.com/vi/${stills[hue % stills.length]}/hqdefault.jpg`;
    const width = 320;
    const height = wide ? 180 : 320;
    return `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
        + `<stop offset="0" stop-color="hsl(${hue},70%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,30%)"/></linearGradient></defs>`
        + `<rect width="${width}" height="${height}" fill="url(#g)"/>`
        + `<circle cx="${width * 0.72}" cy="${height * 0.3}" r="${height * 0.42}" fill="hsl(${(hue + 25) % 360},85%,70%)" opacity="0.35"/>`
        + `<circle cx="${width * 0.2}" cy="${height * 0.85}" r="${height * 0.5}" fill="hsl(${(hue + 320) % 360},60%,20%)" opacity="0.45"/></svg>`,
    )}`;
};

const song = (index: number): UnifiedSong => ({
    id: `song-${index}`, name: `Song number ${index}`, durationMs: 200000,
    artists: [{ id: '', name: index % 3 === 0 ? 'A rather long artist name that will not fit' : `Artist ${index}` }],
    album: { id: '', name: '', coverUrl: cover(index * 37) },
    sourceRef: { kind: 'online', providerId: PROVIDER_ID, mediaId: `song-${index}` },
});
const card = (type: string, index: number, extra: Partial<ProviderCollection> = {}): ProviderCollection => ({
    providerId: PROVIDER_ID, id: `${type}-${index}`, type, name: `${type[0].toUpperCase()}${type.slice(1)} ${index}`,
    coverUrl: index === 2 ? '' : cover(index * 53 + 120), ...extra,
});
const songs = (from: number, count: number): ProviderExploreItem[] => Array.from({ length: count }, (_, offset) => ({ kind: 'song', song: song(from + offset) }));

const classicSections = (): ProviderExploreSection[] => [
    { id: 'picks', title: 'Picked for you', items: songs(1, 6), moreCursor: 'more-picks' },
    { id: 'mixed', title: 'Playlists, albums and artists', items: [
        { kind: 'collection', collection: card('playlist', 1) },
        { kind: 'collection', collection: card('playlist', 2), isMix: true },
        { kind: 'collection', collection: card('album', 3, { artists: [{ id: '', name: 'Album Artist' }] }) },
        { kind: 'collection', collection: card('artist', 4) },
        ...songs(20, 8),
    ] },
    ...[50, 60, 70, 80].map(from => ({ id: `row-${from}`, title: `Shelf ${from}`, items: songs(from, 6) })),
];

// What the real page was made of when it was measured (2026-10-07): video stills for songs and
// mixes, round pictures for artists, titles from 2 to 93 characters, artists' names often absent.
const TITLES = [
    'アイドル', '夜に駆ける', 'Never Gonna Give You Up (Official Video) (4K Remaster)', '群青',
    '【MV】あの夢をなぞって / YOASOBI — 小説「夢の雫と星の花」原作 Official Music Video Full Version', '晴天', 'Bling-Bang-Bang-Born',
    '怪物', 'Subtitle', '勇者', 'Blinding Lights', '花に亡霊', 'ただ声一つ', 'KICK BACK', '夜曲', '稻香',
    'Shape of You', 'ドライフラワー', '白日', 'Lemon', '打上花火', 'Pretender',
];
const ARTISTS = ['YOASOBI', 'Rick Astley', '周杰伦', 'Creepy Nuts', 'Official髭男dism', '米津玄師', 'ヨルシカ', 'The Weeknd', 'Ado', 'King Gnu'];
const previewSong = (index: number): ProviderExploreItem => ({
    kind: 'song',
    wideCoverUrl: cover(index * 47 + 10, true),
    song: {
        id: `song-${index}`, name: TITLES[index % TITLES.length], durationMs: 150000 + ((index * 37) % 140) * 1000,
        artists: index % 4 === 3 ? [] : [{ id: '', name: ARTISTS[index % ARTISTS.length] }],
        album: { id: '', name: '', coverUrl: cover(index * 47 + 10, true) },
        sourceRef: { kind: 'online', providerId: PROVIDER_ID, mediaId: `song-${index}` },
    },
});
const previewCard = (type: string, index: number, name: string, wide: boolean, extra: Partial<ProviderCollection> = {}): ProviderExploreItem => ({
    kind: 'collection',
    ...(wide ? { wideCoverUrl: cover(index * 61 + 200, true) } : {}),
    collection: { providerId: PROVIDER_ID, id: `${type}-${index}`, type, name, coverUrl: cover(index * 61 + 200, wide), ...extra },
});
const previewSections = (): ProviderExploreSection[] => [
    { id: 'picks', title: '为你推荐', items: [1, 2, 3, 4, 5, 6].map(previewSong), moreCursor: 'more-picks' },
    { id: 'vault', title: '猜你喜欢', items: [previewSong(7)] },
    { id: 'mixes', title: '为你打造的合辑', moreCursor: 'more-mixes', items: [
        '我的超级合辑', 'YOASOBI 合辑', '日语流行精选', '深夜放松', '专注工作', '华语经典',
    ].map((name, index) => ({ ...previewCard('playlist', index + 1, name, true), isMix: true })) },
    { id: 'artists', title: '你常听的艺人', items: ARTISTS.slice(0, 6).map((name, index) => previewCard('artist', index + 1, name, false)) },
    { id: 'fresh', title: '新歌速递', items: [
        previewSong(8), previewSong(9), previewSong(10), previewSong(11),
        previewCard('playlist', 20, '本周新歌', true), previewCard('playlist', 21, 'RELEASED', true),
    ] },
    { id: 'albums', title: '专辑', items: [
        ['THE BOOK', 'YOASOBI'], ['叶惠美', '周杰伦'], ['STRAY SHEEP', '米津玄師'], ['After Hours', 'The Weeknd'], ['盗作', 'ヨルシカ'],
    ].map(([name, artist], index) => previewCard('album', index + 1, name, false, { artists: [{ id: '', name: artist }] })) },
    { id: 'hits', title: '热门单曲', items: [12, 13, 14, 15].map(previewSong) },
    { id: 'next', title: '接着听', items: [previewSong(22)], moreCursor: 'more-next' },
];

// 開啟後，之後讀到的第一頁各欄的 id 和上一次讀到的一樣（契約沒有說 id 每次都換）。
let keepsSectionIds = false;
// 平臺有兩種：有的每次讀第一頁都給另一批條目，有的幾乎原樣給回來（實測 YouTube 是後一種）。
// 預設是前一種：第二次起讀到的條目另有一套 id（名字和圖不變），頁面把它們當成別的條目。開啟後是後一種。
let handsSameEntriesBack = false;
// “換一批”先換每一欄自己後面的條目，所有欄都沒有沒顯示過的條目了才從頭重讀頁面。開啟後，欄內“更多”
// 一律答“沒有了”：每次“換一批”都是重讀頁面。
let hasNoFurtherItems = false;
const ofRead = (item: ProviderExploreItem, read: number): ProviderExploreItem => {
    if (read === 1 || handsSameEntriesBack) return item;
    return item.kind === 'song'
        ? { ...item, song: { ...item.song, id: `${item.song.id}~${read}`, sourceRef: { kind: 'online', providerId: PROVIDER_ID, mediaId: `${item.song.id}~${read}` } } }
        : { ...item, collection: { ...item.collection, id: `${item.collection.id}~${read}` } };
};

const provider: OnlineMusicProvider = {
    id: PROVIDER_ID, displayName: 'Explore probe',
    capabilities: {
        search: false, playback: false, lyrics: false, auth: false, userLibrary: false, playlists: false, albums: false,
        artists: false, recommendations: false, mutations: false, wordByWordLyrics: false, explore: true,
    },
    normalizeSong: raw => raw as UnifiedSong,
    explore: {
        async getFeed(cursor) {
            if (slowMs > 0) await slowly();
            if (cursor === 'page-2') return { sections: [], nextCursor: 'page-3' };
            if (cursor) {
                if (refusalsLeft > 0) { refusalsLeft -= 1; throw new Error('The probe refuses this page once'); }
                return { sections: [{ id: 'later', title: 'A shelf from the next page', items: songs(40, 5) }] };
            }
            await held;
            if (refusesFirstPage) { refusesFirstPage = false; throw new Error('The probe refuses this read once'); }
            firstPageReads += 1;
            // 真實平臺的欄目除了標題沒有別的標識，每次讀到的 id 都是新的。
            const sections = (showsSamplePage ? previewSections() : classicSections()).map(section => ({
                ...section, id: keepsSectionIds ? section.id : `${section.id}-${firstPageReads}`, items: section.items.map(item => ofRead(item, firstPageReads)),
            }));
            const ordered = firstPageReads % 2 === 0 ? [sections[1], sections[0], ...sections.slice(2)] : sections;
            return { nextCursor: 'page-2', sections: ordered };
        },
        async getSectionItems(cursor) {
            if (slowMs > 0) await slowly();
            if (hasNoFurtherItems) return { items: [] };
            return { items: showsSamplePage ? [16, 17, 18, 19, 20, 21].map(previewSong) : songs(10, 3) };
        },
    },
};
registerOnlineMusicProvider(provider);
// 一首剛聽過的歌：樣例頁裡是它那種頻寬截圖的歌。
const heardSong = (index: number): UnifiedSong => {
    const sample = showsSamplePage ? previewSong(index) : null;
    return sample?.kind === 'song' ? sample.song : song(index);
};
// 應用裡一首歌從頭聽過一半時，播放記錄先後收到的就是這兩句：響夠幾秒算播放過，聽夠一半算聽過一次。
// 交給它的歌長是 1 毫秒：播放記錄把“隔得比歌本身還短”的兩次收聽算作同一次，探針裡連著按兩次按鈕要算兩次收聽。
const hearThrough = (index: number) => {
    noteSongPlayed(heardSong(index), ACCOUNT_ID);
    noteSongListened(heardSong(index), ACCOUNT_ID, 1, false);
};
useOnlineProviderAccountStore.getState().setActiveProviderId(PROVIDER_ID);
// 播放器每幀往全應用寫一次各頻段的音量。“hum”從此照樣每幀寫：一段平平的低音（兩個相鄰的數來回，
// 連寫同一個數不算變化，聽的人收不到）；“kick”讓接下來的兩幀頂到最高，是一記鼓。
let kickFrames = 0;
let humming = false;
const hum = () => {
    if (humming) return;
    humming = true;
    let frames = 0;
    const write = () => {
        frames += 1;
        bass.set(kickFrames > 0 ? 255 : 80 + (frames % 2));
        mid.set(120 + (frames % 2));
        treble.set(60 + (frames % 2));
        if (kickFrames > 0) kickFrames -= 1;
        requestAnimationFrame(write);
    };
    write();
};

const ExploreSurfaceProbe: React.FC = () => {
    const [isDaylight, setIsDaylight] = useState(false);
    const [isShown, setIsShown] = useState(true);
    const [played, setPlayed] = useState('');
    const [queued, setQueued] = useState('');
    const [opened, setOpened] = useState('');

    return (
        <div
            className="flex h-screen flex-col"
            style={{
                backgroundColor: isDaylight ? '#f5f5f4' : '#09090b',
                ['--bg-color' as string]: isDaylight ? '#f5f5f4' : '#09090b',
                ['--text-primary' as string]: isDaylight ? '#1c1917' : '#f4f4f5',
                color: isDaylight ? '#1c1917' : '#f4f4f5',
            }}
            data-probe-played={played}
            data-probe-queue={queued}
            data-probe-opened={opened}
        >
            <div className="flex gap-2 self-start p-2 text-xs">
                <button data-probe-toggle="daylight" onClick={() => setIsDaylight(value => !value)}>toggle daylight</button>
                {/* 首頁被播放頁蓋住時整個解除安裝，回來時重新掛上。 */}
                <button data-probe-toggle="surface" onClick={() => setIsShown(value => !value)}>toggle surface</button>
                {/* 切換平臺時正在讀的那一頁作廢，store 裡什麼都不留。 */}
                <button data-probe-forget onClick={() => useExploreFeedStore.getState().clear()}>forget page</button>
                <button data-probe-hold onClick={() => { held = new Promise(resolve => { release = resolve; }); }}>hold reads</button>
                <button data-probe-release onClick={() => { release?.(); held = null; }}>release</button>
                <button data-probe-refuse onClick={() => { refusesFirstPage = true; }}>refuse next read</button>
                {/* 在集合介面取消收藏之後，探索頁收到的就是這一句。 */}
                <button data-probe-take-out onClick={() => useExploreFeedStore.getState().noteSaved({ providerId: PROVIDER_ID, type: 'playlist', id: 'playlist-1' }, false)}>take Playlist 1 out</button>
                <button data-probe-hear onClick={() => { songsHeard += 1; hearThrough(100 + songsHeard); }}>hear a song</button>
                <button data-probe-hear-again onClick={() => hearThrough(101)}>hear the oldest again</button>
                <button data-probe-hear-second-again onClick={() => hearThrough(102)}>hear the second again</button>
                <button data-probe-keep-ids onClick={() => { keepsSectionIds = true; }}>platform names its sections alike in every read</button>
                <button data-probe-same-entries onClick={() => { handsSameEntriesBack = true; }}>platform hands the same entries back in every read</button>
                <button data-probe-no-further onClick={() => { hasNoFurtherItems = true; }}>sections have no further items: every refresh reads the page</button>
                <button data-probe-pause onClick={() => setPlayerState(PlayerState.PAUSED)}>pause</button>
                <button data-probe-hum onClick={hum}>hum</button>
                <button data-probe-kick onClick={() => { kickFrames = 2; }}>kick</button>
            </div>
            <div className="min-h-0 flex-1">
                {isShown && (
                    <ExploreSurface
                        providerId={PROVIDER_ID}
                        accountId={ACCOUNT_ID}
                        scope="probe:en"
                        onPlaySong={(picked, queue) => {
                            setPlayed(`${picked.id} of ${queue.length}`);
                            setQueued(queue.map(entry => entry.id).join(' '));
                            setCurrentSong(picked);
                            setPlayerState(PlayerState.PLAYING);
                        }}
                        onOpenCollection={collection => setOpened(`${collection.type}:${collection.id}`)}
                    />
                )}
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'exploreSurface',
    title: '首页 · 探索',
    description: '平台推荐页的分栏卡片。验证排版、明暗配色，以及点歌、点卡片、栏内“更多”、换一批（旧页留到新页读到、栏目顺序不变）、滚到底读下一页（含读失败后重试）、收起再回来时停在原处、应用自己的两栏（“最近播放”，以及听过不止一次的歌“再听一次”）。地址加 &sample=page 看照真实推荐页编的内容，加 &slow=800 看读取期间的样子。',
    Component: ExploreSurfaceProbe,
};

export default definition;
