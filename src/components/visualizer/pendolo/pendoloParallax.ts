// src/components/visualizer/pendolo/pendoloParallax.ts
// 時計的分層視差：錶盤傾斜時，每一層按自己離錶盤平面的高度浮起來（pendoloDialProjection.ts 的
// buildPendoloLayerProjection 和著色器裡同一個公式），近的層錯開得多。高度按輪盤半徑的比例給，
// 再乘「分層視差」的強度。不傾斜時高度不起作用，畫面和原來一樣。

/** 錶盤平面上的東西：中心漸變、封面、外圈刻度環。 */
const DIAL_FACE = 0;

/** 幾根軸上最上面那層齒輪的頂面高度（輪盤半徑的比例）；中心環和寶石跟著它們。行星輪、惰輪的寶石按字首和齒輪同高。 */
const MAIN_SUN_TOP = 0.09;
const SECOND_TOP = 0.1;
const TRANS_TOP = 0.14;
/** 擺輪（最高的齒輪）頂面的高度。 */
const PENDOLO_BALANCE_TOP = 0.2;

/** 網格各部件離錶盤平面的高度（輪盤半徑的比例）；按 pendoloClockworkMeshes 裡 pushPart 的 key 字首找。 */
const PART_HEIGHTS: Array<[prefix: string, height: number]> = [
    ['main-static', DIAL_FACE],
    // 各齒輪中心的環和寶石都和那根軸上最上面一層齒輪同高：高低不一時傾斜下各自往不同方向挪，
    // 看著不在齒輪正中。同高也不會被齒輪自己的面擋住（遮擋面那一遍往下壓了一點）
    ['main-jewel', MAIN_SUN_TOP],
    ['main-ticks', 0.02],
    ['main-esc', 0.05],
    ['main-sun', MAIN_SUN_TOP],
    ['idler', 0.08],
    ['second-spin', SECOND_TOP],
    ['second-spoke', SECOND_TOP],
    ['second-jewel', SECOND_TOP],
    ['planet-', 0.11],
    ['trans-spin', TRANS_TOP],
    ['trans-jewel', TRANS_TOP],
    // 遊絲和擺輪上的圖示也和擺輪頂面同高
    ['balance-static', PENDOLO_BALANCE_TOP],
    ['balance-gear', PENDOLO_BALANCE_TOP],
    ['hairspring', PENDOLO_BALANCE_TOP],
    // 刻度針（焦點軸）指著焦點句，和歌詞在同一層，略高於主輪，傾斜時一起浮起來
    ['axis', 0.1],
];

/**
 * 歌詞弧線那一層：和刻度針同高，針尖始終指著焦點句。只略高於主輪：浮得太高（之前 0.28），
 * 傾斜加上視差強度後整層會被甩離錶盤，看起來錯位。
 */
export const PENDOLO_LYRIC_LAYER_HEIGHT = 0.1;
/** 擺輪上的主題圖示：和擺輪頂面同高，傾斜時才正好落在擺輪中心。 */
export const PENDOLO_BALANCE_ICON_HEIGHT = PENDOLO_BALANCE_TOP;
/** 隨拍的疊加層（刻度點亮、寶石閃光、火花）：貼著刻度。 */
export const PENDOLO_BEAT_OVERLAY_HEIGHT = 0.02;

/** 齒輪的厚度（輪盤半徑的比例）：低處線比高處線低這麼多，不低於錶盤平面。0.05 時小齒輪顯得太厚。 */
export const PENDOLO_GEAR_THICKNESS = 0.025;

/** 部件 key 加上它，就是這個齒輪的低處線（齒輪底面那圈齒形）。 */
export const PENDOLO_PART_BASE_SUFFIX = '#base';

/** 一個網格部件的高度（輪盤半徑的比例）；沒登記的部件留在錶盤平面上。 */
export const resolvePendoloPartHeight = (partKey: string): number => {
    if (partKey.endsWith(PENDOLO_PART_BASE_SUFFIX)) {
        const top = resolvePendoloPartHeight(partKey.slice(0, -PENDOLO_PART_BASE_SUFFIX.length));
        return Math.max(0, top - PENDOLO_GEAR_THICKNESS);
    }
    for (const [prefix, height] of PART_HEIGHTS) {
        if (partKey.startsWith(prefix)) return height;
    }
    return DIAL_FACE;
};
