// src/library/suites/grid/transitions/morphGeometry.ts
// 「移形換影」的共享詞彙表：它搬運的矩形、各階段交換的載荷，以及卡片級聯入場背後的純幾何。
//
// 這個檔案不碰 DOM 也不碰 store，所以可以單獨單測。封面那一段飛行的關鍵幀在 morphFlight.ts。

export interface CollectionMorphRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** The box a card draws around its picture and title. */
export interface CollectionMorphFrame {
    rect: CollectionMorphRect;
    radius: number;
    /** How it is drawn, as CSS values read off the card. */
    background: string;
    border: string;
    shadow: string;
    /** The colour its outline is lit with while it flies: the theme's text colour, as the card has it. */
    edge: string;
}

/** A card's title line. */
export interface CollectionMorphTitle {
    /** Where it is drawn. */
    rect: CollectionMorphRect;
    text: string;
    /** The size it is laid out at; against `rect`, the scale its card is drawn at. */
    width: number;
    height: number;
    /** Its font size as laid out, in pixels. */
    fontSize: number;
    /** The text styles it is drawn with, as CSS values read off the card, by React's style names. */
    style: Record<string, string>;
}

/**
 * One end of a flight: a card as it stands on the page. Its picture always (`rect`, `radius`,
 * `url` and `proportions` are the picture's); its frame and its title where it has them.
 */
export interface CollectionMorphCard {
    rect: CollectionMorphRect;
    /** Corner radius as drawn, in pixels (half the shorter side for a round picture). */
    radius: number;
    url: string | null;
    /** The picture's width over its height; 0 where it is not known (not decoded yet). */
    proportions: number;
    frame: CollectionMorphFrame | null;
    title: CollectionMorphTitle | null;
    /**
     * The layer the card draws over its whole picture, as the CSS `background` read off the card.
     * Only a card that marks one has it (the poster wall's grown tile: its shade).
     */
    shade?: string | null;
}

/** Navigation state captured when a click gesture began. */
export interface CollectionMorphNavSnapshot {
    /** Whether a collection snapshot existed when the gesture began. */
    wasOpen: boolean;
    /** Navigation stack depth when the gesture began. */
    depth: number;
}

/** The card that was clicked. */
export interface CollectionMorphPending extends CollectionMorphCard {
    /**
     * Stable DOM handle of the clicked card (`grid3d:<index>` for home slider
     * cards, `item:<id>` for detail grid cards, `source:<key>` for a card that
     * names itself, as those of the explore page do, `lattice:<tile id>` for the
     * poster wall's grown tile). On back-out the card is
     * measured again through it, so the flight back lands on the card's CURRENT
     * place even if the surface was laid out anew while hidden.
     */
    sourceKey: string | null;
    /**
     * Navigation state when this click's gesture began. The overlay starts a
     * flight only when the CURRENT navigation shows an open this gesture caused;
     * a card click that merely plays/centers never changes the signature and
     * never morphs.
     */
    navAtGestureStart: CollectionMorphNavSnapshot;
    capturedAt: number;
}

/**
 * 交給 GridView / ArtistGridView 的入場計劃：
 *
 * - `morph`：一張卡片正飛向這一頁。GridView 在 hero 的槽位上放一張替身卡，畫著飛來的那張圖
 *   （`coverUrl`）和那行標題（`title`），卡片就落在它上面；曲目到了之後替身交給 hero 卡：
 *   兩張圖不同就翻面換成它，相同就淡出（standInHandover.ts）。
 * - `cascade`：只有卡片級聯，沒有卡片飛來（從搜尋/播放器進來的開啟）。hero 立刻可見。
 */
export interface CollectionMorphPlan {
    kind: 'morph' | 'cascade';
    /** With `morph`: the picture that lands. */
    coverUrl?: string | null;
    /** With `morph`: the title that lands with it; null where the clicked card has none. */
    title?: string | null;
}

/** The flight back, armed right before backing out. */
export interface CollectionMorphExit {
    /** The card at the centre of the page being left, as it stood when back was pressed. */
    from: CollectionMorphCard;
    /**
     * Where it lands. Top-level back: the card the collection was opened from,
     * measured once its surface is shown again. Nested back (album -> the page
     * before): null; the page before remounts with a stand-in at its hero slot,
     * and that is the landing.
     */
    sourceKey: string | null;
    /** True when this back returns to the previous collection instead of home. */
    nested: boolean;
    /** How deep the navigation was when back was pressed; the flight starts once it is shallower. */
    armedDepth: number;
    armedAt: number;
}

/** 確定性抖動的輸入：一次飛入裡同時給位移、旋轉和延遲用。 */
export interface CollectionMorphFlyIn {
    x: number;
    y: number;
    rotate: number;
    delay: number;
}

// zIndex sits above the detail backdrop (z-[49]) so the flying cover rides in
// front of it while the backdrop fades in underneath. It is below the detail
// grids' own z-index (GridView z-[110] / ArtistGridView z-50) on purpose: the
// overlay is portalled to <body> while the whole home surface sits inside the
// home mount point's `z-10` stacking context, so the cover still paints
// above the detail view. Raising this constant past the home mount point would
// put the flight on top of the app chrome instead.
export const COLLECTION_MORPH_Z_INDEX = 50;
export const COLLECTION_MORPH_MIN_RECT_WIDTH = 48;
export const COLLECTION_MORPH_OBSERVATION_WINDOW_MS = 450;
// A plan auto-expires after the entrance window so a stale plan can never
// re-trigger entrances on later grid mounts. Generous enough to cover a
// remounting previous grid whose data restore takes a moment. Note that it only
// bounds how long a plan may START an entrance — the overlay's own lifecycle is
// deliberately independent of it.
export const COLLECTION_MORPH_PLAN_TTL_MS = 2400;

/**
 * 級聯入場的推進距離。**刻意比視口對角線短得多。**
 *
 * Apple 的網格入場是「就位」，不是「從螢幕外飛進來」：短距離 + 輕微縮放 + 緊錯峰，讀起來是
 * 被安排好的；把幾十張卡從螢幕外甩進來則是爆炸感，而且要同時餵飽幾十條長距離運動。上限 260px
 * 同時壓掉兩件事：觀感（不再是爆炸）和單幀成本（併發的動畫量與總時長都下來了）。
 */
export const collectionMorphEntranceTravel = (viewport: { width: number; height: number }): number => (
    Math.min(Math.min(viewport.width, viewport.height) * 0.32, 260)
);

/** 確定性的字串種子（0..1），跨 render 穩定，所以卡片不會每次重渲染都換一個歪角。 */
export const collectionMorphSeed = (key: string): number => {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    return (hash % 1000) / 1000;
};

/**
 * 一張卡片推進到網格槽位所需的 transform 與錯峰。
 *
 * 三條都是 Apple 那套「就位」的語言：
 * - **不傾斜**：網格入場讓每一格各自歪一個角度，讀起來是「隨機」而不是「被安排好的」；
 * - 距離越遠啟動越晚（ease-out 歸一化），但錯峰上限收在 0.32s 內，整片網格是一起到達的；
 * - 只留 0.04s 的確定性抖動做呼吸感，不給「機械橫掃」留餘地。
 */
export const collectionMorphFlyIn = (
    card: { x: number; y: number },
    origin: { x: number; y: number },
    spacing: number,
    reach: number,
    seed: number,
): CollectionMorphFlyIn => {
    const dx = card.x - origin.x;
    const dy = card.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const direction = distance > 1
        ? { x: dx / distance, y: dy / distance }
        : { x: 0, y: -1 };
    const normalized = Math.min(distance / (spacing * 14), 1);
    const eased = normalized * normalized * (3 - 2 * normalized);
    return {
        x: direction.x * reach,
        y: direction.y * reach,
        rotate: 0,
        delay: Math.min(0.04 + eased * 0.34 + seed * 0.04, 0.32),
    };
};
