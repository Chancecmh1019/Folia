// src/utils/playerBottomBarLayout.ts
// 全域性底部基線的共享幾何：播放條、歌曲卡、操作按鈕、側邊面板和播放頁字幕
// 原本各自寫死 bottom 值，這裡把使用者調整產生的抬升量收斂成一處可計算的偏移量。

/** 現有 `bottom-8`，同時是偏移量的下限：使用者只能往上抬，不能壓得比現狀更低。 */
export const PLAYER_BOTTOM_BAR_BASE_OFFSET_PX = 32;

/**
 * 字幕層原本硬編碼的 `112` 減去基線 `32`，即膠囊之上要留出的淨空。
 * 抽出來是為了讓字幕跟著基線走，而不是繼續和一個魔數綁死。
 */
export const PLAYER_BOTTOM_BAR_SUBTITLE_CLEARANCE_PX = 80;

/** 展開態膠囊的高度預留（標題行 + 48px 播放按鈕行 + 進度行 + p-3），用於算上限。 */
const EXPANDED_CAPSULE_HEIGHT_PX = 132;

/**
 * 偏移量上限：膠囊頂邊不越過半屏。
 * 矮視口下 `viewportHeight/2 - 膠囊高度` 可能小於基線，此時上限塌回基線，range 變成一個點。
 */
export const resolvePlayerBottomBarMaxOffset = (viewportHeightPx: number): number => {
    if (!Number.isFinite(viewportHeightPx) || viewportHeightPx <= 0) {
        return PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;
    }
    return Math.max(
        PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
        Math.round(viewportHeightPx * 0.5 - EXPANDED_CAPSULE_HEIGHT_PX),
    );
};

/** 把偏移量夾進 [基線, 上限]；非有限值一律退回基線。 */
export const clampPlayerBottomBarOffset = (offsetPx: number, viewportHeightPx: number): number => {
    if (!Number.isFinite(offsetPx)) {
        return PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;
    }
    const max = resolvePlayerBottomBarMaxOffset(viewportHeightPx);
    return Math.min(max, Math.max(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX, Math.round(offsetPx)));
};

/** 保留元件原有底距，只疊加全域性基線相對預設值的抬升量。 */
export const resolvePlayerBottomComponentBottomPx = (
    globalOffsetPx: number,
    componentBaseBottomPx: number,
): number => componentBaseBottomPx + globalOffsetPx - PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;

/**
 * 字幕層的 bottom，把「控制條在不在」表達成 0..1 的連續量，好讓這一段單獨走 spring。
 *
 * 拖動改的是 offsetPx，要跟手；控制條出現/消失改的是 presence，要平滑。
 * 兩者混在一個 spring 裡的話，拖動會被阻尼拖慢，和另外三個硬跟手的元件脫節。
 *
 * presence 為 1 等同於控制條在場，0 等同於不在場，中間值是過渡中的插值。
 */
export const resolvePlayerSubtitleBottomFromPresence = (
    offsetPx: number,
    controlBarPresence: number,
    /** 膠囊的底距和它上面要留的淨空：桌面 32 + 80；緊湊檔（progress-bar v3）16 + 72。 */
    geometry: { baseBottomPx: number; clearancePx: number } = {
        baseBottomPx: PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
        clearancePx: PLAYER_BOTTOM_BAR_SUBTITLE_CLEARANCE_PX,
    },
): number => (
    geometry.baseBottomPx
    + controlBarPresence * (
        (offsetPx - PLAYER_BOTTOM_BAR_BASE_OFFSET_PX) + geometry.clearancePx
    )
);

/** 控制條在場時字幕離底邊的距離：基線 32 加淨空 80，即原來的 112。 */
export const PLAYER_SUBTITLE_BOTTOM_PX = PLAYER_BOTTOM_BAR_BASE_OFFSET_PX + PLAYER_BOTTOM_BAR_SUBTITLE_CLEARANCE_PX;

/*
 * 緊湊檔（progress-bar v3）：視窗窄於 960 時，卡片的封面歌名收進膠囊左端、面板按鈕或牆工具按鈕掛到膠囊右端，
 * 底部只剩一顆膠囊。寬屏照舊是現在的佈局。下面是這一檔的幾何，全是常量：位置靠 CSS 和這些數算，不量元素。
 */

/** 窄於它進緊湊檔。和退出線差 32：拖著視窗在 960 附近來回，佈局不會來回跳。 */
export const COMPACT_BOTTOM_LAYOUT_ENTER_BELOW_PX = 944;
/** 寬到它回桌面檔。 */
export const COMPACT_BOTTOM_LAYOUT_EXIT_AT_PX = 976;
/** 第一次判斷（沒有上一檔可依）時的分界線。 */
export const COMPACT_BOTTOM_LAYOUT_BREAKPOINT_PX = 960;
/** 緊湊檔膠囊的底距：比桌面的 32 低，窄屏上豎向空間更緊。 */
export const COMPACT_CAPSULE_BASE_BOTTOM_PX = 16;
/** 收起的緊湊膠囊高度。 */
export const COMPACT_CAPSULE_HEIGHT_PX = 56;
/** 收起時字幕離膠囊頂的淨空：基線 16 + 膠囊 56 + 16。 */
export const COMPACT_SUBTITLE_CLEARANCE_PX = COMPACT_CAPSULE_HEIGHT_PX + 16;
/** 掛在膠囊右端的按鈕（面板按鈕、牆工具按鈕）縮到的直徑，和膠囊裡的其他按鈕一樣大。 */
export const COMPACT_COMPANION_SIZE_PX = 40;

export type BottomLayout = 'compact' | 'desktop';

/**
 * 按視窗寬度定底部佈局，帶遲滯：944–975 之間沿用上一檔。prev 為空（第一次判斷）時按 960 一刀切。
 */
export const resolveBottomLayout = (viewportWidthPx: number, prev: BottomLayout | null): BottomLayout => {
    if (!Number.isFinite(viewportWidthPx) || viewportWidthPx <= 0) {
        return prev ?? 'desktop';
    }
    if (prev === null) {
        return viewportWidthPx < COMPACT_BOTTOM_LAYOUT_BREAKPOINT_PX ? 'compact' : 'desktop';
    }
    if (viewportWidthPx < COMPACT_BOTTOM_LAYOUT_ENTER_BELOW_PX) return 'compact';
    if (viewportWidthPx >= COMPACT_BOTTOM_LAYOUT_EXIT_AT_PX) return 'desktop';
    return prev;
};

/**
 * 縮放舞臺上要給字幕層的底欄偏移量，讓控制條在場時字幕離框底的距離是 distancePx（框內畫素）。
 * 預覽把整頁按 scale 縮小畫進框裡，而蓋在上面的底欄（Theme Park 的歌曲卡）不縮小：
 * 舞臺上的 112 縮到框裡只剩 112 × scale，字幕就落到底欄後面，所以那裡由預覽自己給出框內的距離。
 * 沒有底欄的預覽（歌詞樣式視窗）取 112 × 放大前的縮放比例，字幕停在不放大時的位置。
 * belowBoxPx 是舞臺底邊被裁在框底之下的那一截（框內畫素），放大裁切時字幕要多抬這麼多。
 */
export const resolveUnscaledSubtitleBarOffset = (scale: number, belowBoxPx = 0, distancePx = PLAYER_SUBTITLE_BOTTOM_PX): number => (
    (distancePx + belowBoxPx) / scale
    - PLAYER_BOTTOM_BAR_SUBTITLE_CLEARANCE_PX
);
