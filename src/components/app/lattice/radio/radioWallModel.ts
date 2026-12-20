import type { LatticeSongTile, LatticeTile } from '../latticeModel';

// src/components/app/lattice/radio/radioWallModel.ts
// 電臺牆（Lattice 的第二種形態；私人 FM 下總是它）擺哪幾張卡、每張擺在哪：一圈帶輕微弧度的卡牌，正在播放的
// 那張在弧頂揭開，左邊是剛聽過的幾張，右邊是接下來的幾首（私人 FM 時是已經拉到的、背面朝上）；越往兩邊越低、
// 越斜。左右瀏覽時這一圈整體沿弧挪動（位置可以是小數）。純函式，不碰 React 和 store。

export type RadioCardRole = 'played' | 'now' | 'upcoming';

export type RadioCard = {
    /**
     * 這張卡的身份（React key、軌道上的位置都按它）。通常就是歌的 id；列表迴圈時瀏覽得比一圈還遠，同一首歌會在
     * 另一圈再出現一張，那一張帶上圈數（`id@圈`）。
     */
    key: string;
    tile: LatticeSongTile;
    role: RadioCardRole;
    /** 相對正在播放那張的位置：負數在左（聽過的），正數在右（接下來的），0 是正在播放。 */
    offset: number;
};

/** 左邊留幾張聽過的；再往前的翻面銷燬。 */
export const RADIO_PLAYED_CARDS = 2;
/** 右邊擺幾張接下來的；電臺拉回來的更多的先不發，輪到時再補。 */
export const RADIO_UPCOMING_CARDS = 3;

/**
 * 從佇列牆的磁貼（buildLatticeTiles，按佇列順序、標好了 played / now / upcoming）裡挑出這一行卡。
 * 正在播放的不在佇列裡時（FM 剛開、還沒對上）沒有中間那張，右邊從隊首起擺。
 * wrap（普通佇列開著列表迴圈）：兩邊都按播放會走的順序繞過去——右邊放到隊尾之後接上隊首，左邊在隊首之前接上隊尾
 * （「上一首」會放的就是它），和切歌時卡的移動方向一致。先排右邊，左邊只取右邊沒用到的（佇列很短時右邊優先；
 * prefer 為 played 時反過來，算往左最遠能走到哪時用），同一首不出現兩次。
 */
export const buildRadioCards = (
    tiles: readonly LatticeTile[],
    {
        played = RADIO_PLAYED_CARDS,
        upcoming = RADIO_UPCOMING_CARDS,
        wrap = false,
        prefer = 'upcoming',
    }: { played?: number; upcoming?: number; wrap?: boolean; prefer?: 'played' | 'upcoming' } = {},
): RadioCard[] => {
    const songs = tiles.filter((tile): tile is LatticeSongTile => tile.kind === 'song');
    const currentIndex = songs.findIndex(tile => tile.section === 'now');
    // 不在佇列裡時把「正在播放」放在隊首之前，右邊從第一首起算。
    const anchor = currentIndex >= 0 ? currentIndex : -1;
    const used = new Set<number>(anchor >= 0 ? [anchor] : []);

    const upcomingIndices: number[] = [];
    const takeUpcoming = () => {
        for (let step = 1; step < songs.length + 1 && upcomingIndices.length < upcoming; step += 1) {
            const raw = anchor + step;
            if (raw >= songs.length && !(wrap && anchor >= 0)) break;
            const index = raw % songs.length;
            if (used.has(index)) break;
            upcomingIndices.push(index);
            used.add(index);
        }
    };
    const playedIndices: number[] = [];
    const takePlayed = () => {
        for (let step = 1; step < songs.length + 1 && playedIndices.length < played; step += 1) {
            const raw = anchor - step;
            if (raw < 0 && !(wrap && anchor >= 0)) break;
            const index = (raw + songs.length) % songs.length;
            if (used.has(index)) break;
            playedIndices.unshift(index);
            used.add(index);
        }
    };
    if (prefer === 'played') {
        takePlayed();
        takeUpcoming();
    } else {
        takeUpcoming();
        takePlayed();
    }

    return [
        ...playedIndices.map((index, position) => ({ key: songs[index].id, tile: songs[index], role: 'played' as const, offset: position - playedIndices.length })),
        ...(anchor >= 0 ? [{ key: songs[anchor].id, tile: songs[anchor], role: 'now' as const, offset: 0 }] : []),
        ...upcomingIndices.map((index, position) => ({ key: songs[index].id, tile: songs[index], role: 'upcoming' as const, offset: position + 1 })),
    ];
};

/**
 * 這一行卡在一條連續軌道上的位置：anchor 是正在播放那張所在的格，每張卡在 anchor + offset。
 * 切歌時還在這一行裡的卡位置不變，只是 anchor 挪過去，於是整行沿弧滑過去，而不是每張卡各自跳到新位置。
 */
export type RadioRowPlacement = {
    anchor: number;
    positions: ReadonlyMap<string, number>;
};

/**
 * 按上一次的位置擺這一行：先找正在播放那張（往回點過、往前走過時它原來就在這一行裡），沒有就找任何一張
 * 還在的卡，由它的舊位置推出 anchor；一張都不在（換了佇列、換了模式）就在原地重新擺。
 */
export const placeRadioRow = (cards: readonly RadioCard[], previous: RadioRowPlacement | null): RadioRowPlacement => {
    const reference = previous
        ? cards.find(card => card.role === 'now' && previous.positions.has(card.key))
            ?? cards.find(card => previous.positions.has(card.key))
        : undefined;
    const anchor = reference && previous
        ? (previous.positions.get(reference.key) ?? 0) - reference.offset
        : previous?.anchor ?? 0;
    return { anchor, positions: new Map(cards.map(card => [card.key, anchor + card.offset])) };
};

/** 一段文字大約佔幾個全形字：中日韓字算一個，其餘（拉丁字母、數字、空格）算半個多一點。 */
const textUnits = (text: string) => {
    let units = 0;
    for (const char of text) units += /[⺀-鿿가-힯豈-﫿＀-￯]/u.test(char) ? 1 : 0.55;
    return units;
};

/**
 * 背面朝上的卡上那兩道打碼條的長度（佔卡寬的百分比）：按曲名、歌手的字數，長歌名長一點，但不超出卡面，
 * 也不短到看不出是一行字。
 */
export const radioRedactionWidths = (title: string, artist: string) => ({
    title: Math.round(Math.min(72, Math.max(24, 12 + textUnits(title) * 6.5))),
    artist: Math.round(Math.min(46, Math.max(14, 8 + textUnits(artist) * 4))),
});

/** 瀏覽時視野兩邊各多擺幾張卡（正中那張之外）：再寬的視窗也夠看到兩邊的邊。 */
const BROWSE_REACH = 3;

/**
 * 左右瀏覽能走到哪（相對正在播放那張的格數）：佇列裡已有的歌都能看（列表迴圈時往兩邊都能繞整整一圈），
 * 但只是佇列裡已有的——私人 FM 不為瀏覽去向電臺要新歌。
 */
export const radioBrowseRange = (tiles: readonly LatticeTile[], { wrap = false }: { wrap?: boolean } = {}) => {
    const right = buildRadioCards(tiles, { wrap, played: 0, upcoming: Number.POSITIVE_INFINITY });
    const left = buildRadioCards(tiles, { wrap, played: Number.POSITIVE_INFINITY, upcoming: 0, prefer: 'played' });
    // 兩邊的偏移都是按順序排的：最左一張、最右一張就是兩頭（不用展開求最值，很長的佇列會撐爆引數）。
    return {
        min: Math.min(0, left[0]?.offset ?? 0),
        max: Math.max(0, right.at(-1)?.offset ?? 0),
    };
};

/**
 * 瀏覽到 from..to 之間（相對正在播放那張的格數，拖動時軌道可能橫跨幾格）時這一行要擺哪些卡：平時左邊兩張聽過的、
 * 右邊三張接下來的；往哪邊看，哪邊就多擺到視野之外 BROWSE_REACH 張。
 * 瀏覽時平常那一行的卡一張都不動（同一張卡不換位置、不換角色），只在瀏覽的那一邊往外接。列表迴圈時按播放順序
 * 一格一格往外接（第 k 格是佇列裡 current + k 那首，繞過隊頭隊尾），比一圈還遠時同一首歌會再出現一張，帶上圈數
 * 作 key。圈數按「平常那一行右端往左數一整圈」那一段算：這一段裡每首歌各一張（就是平常那一行，以及往左接的、
 * 平常沒擺的那些），段外的是別的圈。另一圈裡那張的角色跟著它在這一段裡的那張走：右邊接下來的歌在左邊再出現時
 * 仍算「接下來的」，蓋著的不會因為往左瀏覽而揭開。
 */
export const buildRadioBrowseCards = (
    tiles: readonly LatticeTile[],
    { from, to, wrap = false }: { from: number; to: number; wrap?: boolean },
): RadioCard[] => {
    const played = from < 0 ? Math.max(RADIO_PLAYED_CARDS, BROWSE_REACH - from) : RADIO_PLAYED_CARDS;
    const upcoming = to > 0 ? Math.max(RADIO_UPCOMING_CARDS, BROWSE_REACH + to) : RADIO_UPCOMING_CARDS;
    const row = buildRadioCards(tiles, { wrap });
    const now = row.find(card => card.role === 'now');
    // 不迴圈時兩邊各是佇列的一頭，不會撞上：直接多取。
    if (!wrap || !now) return buildRadioCards(tiles, { wrap, played, upcoming });

    const songs = tiles.filter((tile): tile is LatticeSongTile => tile.kind === 'song');
    const count = songs.length;
    const current = songs.indexOf(now.tile);
    const low = row[0].offset;
    const high = row[row.length - 1].offset;
    const first = from < 0 ? Math.min(low, -played) : low;
    const last = to > 0 ? Math.max(high, upcoming) : high;
    const firstOfLap = high - count + 1;
    const byOffset = new Map(row.map(card => [card.offset, card]));
    const cards: RadioCard[] = [];
    for (let offset = first; offset <= last; offset += 1) {
        const kept = byOffset.get(offset);
        if (kept) {
            cards.push(kept);
            continue;
        }
        const tile = songs[(((current + offset) % count) + count) % count];
        const lap = Math.floor((offset - firstOfLap) / count);
        const home = offset - lap * count;
        cards.push({
            key: lap === 0 ? tile.id : `${tile.id}@${lap}`,
            tile,
            role: offset > 0 || home > 0 ? 'upcoming' : 'played',
            offset,
        });
    }
    return cards;
};

/** 卡的外框（容器座標，未旋轉時的位置）和順著弧的傾斜角（度）。 */
export type RadioRect = { x: number; y: number; width: number; height: number; rotate: number };

export type RadioMetrics = {
    /** 正中那張（通常是正在播放的）的邊長。 */
    nowSize: number;
    /** 緊挨著正中那張的卡的邊長；再往外每一張按 RADIO_CARD_TAPER 縮小。 */
    cardSize: number;
    gap: number;
    centerX: number;
    /** 正中那張的中心高度：畫面偏下（RADIO_CENTER_HEIGHT），上方留給發射點和刻度。 */
    centerY: number;
    width: number;
    /** 兩邊弧的半徑：越大越平。 */
    radius: number;
    /** 兩邊的卡比弧再沉下去多少：從緊挨著正中那張起整排一起沉，不和大卡齊平。 */
    sideDrop: number;
};

/** 窄屏（手機）：正在播放那張佔滿寬度，兩邊的卡只從邊上露出一點。 */
export const RADIO_COMPACT_WIDTH = 640;

/** 往外每一張卡比裡面那張縮小到這個比例：從大卡到小卡一路漸變，接縫處不跳一大截。 */
export const RADIO_CARD_TAPER = 0.9;

/** 往外每一張卡多斜的角度（度）。不跟著弧的切線：相鄰兩張的角度差一大，卡縫就成了尖角。 */
export const RADIO_CARD_TILT_DEG = 1.6;

/** 正中那張的中心在視窗高度的哪裡。 */
export const RADIO_CENTER_HEIGHT = 0.55;

/** 由容器大小算出卡的尺寸。只在容器尺寸變時算一次。 */
export const resolveRadioMetrics = (width: number, height: number): RadioMetrics => {
    const compact = width < RADIO_COMPACT_WIDTH;
    const nowSize = Math.max(160, Math.round(compact
        ? Math.min(width - 48, height * 0.62)
        : Math.min(height * 0.56, width * 0.46, 760)));
    const cardSize = Math.max(88, Math.round(nowSize * (compact ? 0.4 : 0.58)));
    const gap = compact ? 12 : Math.round(Math.min(36, Math.max(16, nowSize * 0.06)));
    const radius = Math.max(900, width * (compact ? 1.6 : 1.5));
    const sideDrop = Math.round(nowSize * 0.12);
    return { nowSize, cardSize, gap, centerX: width / 2, centerY: height * RADIO_CENTER_HEIGHT, width, radius, sideDrop };
};

/** 離正中那張第 steps 張卡的邊長（steps ≥ 1）。 */
const sideCardSize = (steps: number, metrics: RadioMetrics) => (
    Math.max(56, Math.round(metrics.cardSize * RADIO_CARD_TAPER ** (steps - 1)))
);

/** 整數位置上的卡（offset 為整數）。 */
const slotRect = (offset: number, metrics: RadioMetrics): RadioRect => {
    const { nowSize, gap, centerX, centerY, radius, sideDrop } = metrics;
    if (offset === 0) {
        return { x: centerX - nowSize / 2, y: centerY - nowSize / 2, width: nowSize, height: nowSize, rotate: 0 };
    }
    const steps = Math.abs(offset);
    const sign = Math.sign(offset);
    // 沿弧從大卡邊緣走到這張卡的中心。
    let along = 0;
    let size = 0;
    for (let step = 1; step <= steps; step += 1) {
        const next = sideCardSize(step, metrics);
        along += size / 2 + gap + next / 2;
        size = next;
    }
    const angle = along / radius;
    const cardCenterX = centerX + sign * (nowSize / 2 + radius * Math.sin(angle));
    const cardCenterY = centerY + radius * (1 - Math.cos(angle)) + sideDrop;
    return {
        x: cardCenterX - size / 2,
        y: cardCenterY - size / 2,
        width: size,
        height: size,
        rotate: sign * steps * RADIO_CARD_TILT_DEG,
    };
};

/** 弧上最遠算到第幾張：再往外的位置按這一張算（離場、瀏覽越界時不會飛到很遠的地方）。 */
const MAX_SLOT = 6;

/**
 * 一張卡在這一圈裡的位置。正中那張直立；兩邊的弧從它的左右邊緣起彎，整排比弧再沉 sideDrop，
 * 越往外越低、越小，每張多斜 RADIO_CARD_TILT_DEG。卡與卡之間沿弧隔一個間距。
 * offset 可以是小數（拖動瀏覽、切歌途中）：取兩邊整數位置之間按比例插值，卡沿弧連續地變大變小。
 */
export const radioCardRect = (offset: number, metrics: RadioMetrics): RadioRect => {
    const clamped = Math.max(-MAX_SLOT, Math.min(MAX_SLOT, offset));
    const low = Math.floor(clamped);
    const t = clamped - low;
    const from = slotRect(low, metrics);
    if (t === 0) return from;
    const to = slotRect(low + 1, metrics);
    const mix = (a: number, b: number) => a + (b - a) * t;
    return {
        x: mix(from.x, to.x),
        y: mix(from.y, to.y),
        width: mix(from.width, to.width),
        height: mix(from.height, to.height),
        rotate: mix(from.rotate, to.rotate),
    };
};

/** 拖過多遠算走一格（px）：大約是正中那張和旁邊一張的中心距。 */
export const radioStepPx = (metrics: RadioMetrics) => metrics.nowSize / 2 + metrics.gap + metrics.cardSize / 2;

/** 電波同心圓（和卡牌那一圈弧同心）的圓心：在正中下方一個半徑處，跟著兩邊的卡一起沉。 */
export const radioWaveCenter = (metrics: RadioMetrics) => ({
    x: metrics.centerX,
    y: metrics.centerY + metrics.radius + metrics.sideDrop,
});

/** 電臺帶（radioStationRadius）落在緊挨著正中那張的卡下沿以下多遠（px）：那張卡的臺線就這麼長。 */
export const RADIO_STATION_TICK_PX = 14;

/** 卡的下沿中點和卡自己的「向下」方向（跟著卡的傾斜轉）。 */
const cardBottom = (rect: RadioRect) => {
    const theta = rect.rotate * Math.PI / 180;
    const down = { x: -Math.sin(theta), y: Math.cos(theta) };
    return {
        x: rect.x + rect.width / 2 + down.x * rect.height / 2,
        y: rect.y + rect.height / 2 + down.y * rect.height / 2,
        down,
    };
};

/**
 * 電臺帶：和電波同心的一道弧，從兩邊卡牌的下面穿過（正中那張大，弧在它背後穿過），每張卡垂一根臺線落在上面，
 * 卡就像刻度盤上的一個個臺。半徑按緊挨著正中那張的卡定：它的下沿往下 RADIO_STATION_TICK_PX。
 */
export const radioStationRadius = (metrics: RadioMetrics) => {
    const center = radioWaveCenter(metrics);
    const bottom = cardBottom(slotRect(1, metrics));
    return Math.hypot(bottom.x - center.x, bottom.y - center.y) - RADIO_STATION_TICK_PX;
};

/**
 * 一張卡的臺線有多長（px）：從卡的下沿中點順著卡自己的「向下」走到電臺帶上。卡的下沿已經在電臺帶以下（正中那張）
 * 時為 0，那張卡不畫臺線。rect 可以是軌道上任意位置（拖動、切歌途中），臺線的端點始終落在電臺帶上。
 */
export const radioStationDrop = (rect: RadioRect, metrics: RadioMetrics) => {
    const center = radioWaveCenter(metrics);
    const radius = radioStationRadius(metrics);
    const { x, y, down } = cardBottom(rect);
    // |bottom + t·down − center| = radius，取最小的正根：從卡下沿往下第一次碰到電臺帶。
    const px = x - center.x;
    const py = y - center.y;
    const b = down.x * px + down.y * py;
    const c = px * px + py * py - radius * radius;
    if (c <= 0) return 0;
    const disc = b * b - c;
    if (disc < 0) return 0;
    return Math.max(0, -b - Math.sqrt(disc));
};

/** 卡牌每走一格，同心圓、刻度、上部軌道跟著轉的角度（度）。 */
export const RADIO_WAVE_TURN_DEG = 3;

/** 上部軌道的圓頂在正中那張卡上沿以上的哪裡（佔卡上沿到視窗頂的比例，從上往下）。 */
const UPPER_RING_TOPS = [0.2, 0.45, 0.7] as const;

/**
 * 畫面上半部的幾道軌道（和電波同心）：卡牌那一圈的同心圓半徑都很大，落在正中那張卡上方的幾乎沒有，上半屏只剩
 * 兩側的弧邊。這幾道按卡上方的空白定半徑，圓頂落在空白裡。
 */
export const radioUpperRings = (metrics: RadioMetrics): number[] => {
    const center = radioWaveCenter(metrics);
    const cardTop = metrics.centerY - metrics.nowSize / 2;
    return UPPER_RING_TOPS.map(top => center.y - cardTop * top);
};

/**
 * 這張卡在不在窗口裡（左右各留半張小卡的餘量，傾斜的卡外框會比 rect 稍寬）。整張在視窗外的卡不掛：
 * 窄視窗（手機）上兩邊遠處的卡看不見，掛著只佔封面解碼和圖層。走進視窗時再從弧上發進來。
 */
export const radioCardInView = (rect: RadioRect, metrics: RadioMetrics): boolean => {
    const margin = metrics.cardSize / 2;
    return rect.x + rect.width > -margin && rect.x < metrics.width + margin;
};
