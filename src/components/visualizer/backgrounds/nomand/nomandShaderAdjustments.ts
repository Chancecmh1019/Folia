// src/components/visualizer/backgrounds/nomand/nomandShaderAdjustments.ts
// Pure helpers shared by the Nomand shader layer: the daylight-aware luminance inversion the
// dithering effect has always used, and the pre-zoom the distorting shaders need so their warped
// sampling never runs past the image edge and uncovers the backdrop.

/** 預放大的上限。再高只是把封面裁沒，而極端 bulge 下 shader 自己就會把四角淡出，放大也救不回來。 */
const MAX_OVERSCAN = 1.8;
/** 在反解出的最小倍率之上留的餘量，避免浮點誤差在邊緣留下一畫素縫。 */
const OVERSCAN_MARGIN = 0.01;
/**
 * 估算可見區域用的寬高比。shader 裡的邊角半徑同時取決於畫布和圖片的寬高比，
 * 執行時拿不到圖片原始尺寸，這裡取常見寬屏做保守估計：更窄的畫布只會多裁一點，不會重新露邊。
 */
const REFERENCE_ASPECT = 16 / 9;

/** PaperTexture 裡與外觀相關、不開放給使用者的固定形狀引數；overscan 的係數依賴這裡的取值。 */
export const NOMAND_PAPER_TEXTURE_SHAPE = {
    fiberSize: 0.2,
    crumples: 0.35,
    crumpleSize: 0.35,
    folds: 0.65,
    foldCount: 5,
    drops: 0.2,
    seed: 5.8,
} as const;

/** LensDistortion 裡固定的鏡頭形狀引數；overscan 需要讀 focusEdges。 */
export const NOMAND_LENS_SHAPE = {
    perspective: 0.4,
    count: 20,
    focusCenter: 0.55,
    focusEdges: 0.8,
    swirl: 0.08,
    lensCircle: 0.1,
} as const;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const clampOverscan = (scale: number) => Math.min(MAX_OVERSCAN, Math.max(1, scale));

/** 只在確實需要放大時才補餘量，免得不產生位移的引數組合也被無謂地裁掉一圈。 */
const applyOverscanMargin = (scale: number) => (scale <= 1 ? 1 : clampOverscan(scale + OVERSCAN_MARGIN));

/** 影像 UV 每側被推出去 `margin` 時，遮住裁切邊所需的最小放大倍率。 */
const overscanForMargin = (margin: number) => applyOverscanMargin(1 / (1 - 2 * Math.min(Math.max(margin, 0), 0.45)));

/**
 * 明暗自適應反色。淺色主題下背景底色是亮的，沿用深色主題的亮度方向會讓畫面主體糊成一團，
 * 所以在非原色模式下把亮度翻轉一次。畫素畫（dithering）一直是這個規則，半調網點沿用同一套。
 */
export const resolveDaylightInversion = (
    inverted: boolean,
    originalColors: boolean,
    isDaylight?: boolean,
) => (isDaylight && !originalColors ? !inverted : inverted);

/**
 * 半調網點的亮度約定和畫素畫相反：網點半徑按 `mix(.25 * baseR, 0., lum)` 隨亮度收縮，而網點畫的是
 * colorFront。深色主題下 colorFront 比 colorBack 亮，於是影像越暗的地方越亮，整張圖看起來是負片
 * （originalColors 模式同理，亮部會縮成網點消失在底色裡）。所以基準值先翻一次，讓“關閉反色”得到
 * 畫素畫那種正常觀感，使用者再按需要用開關翻回去；明暗自適應疊加在這之上。
 */
export const resolveHalftoneInversion = (
    inverted: boolean,
    originalColors: boolean,
    isDaylight?: boolean,
) => resolveDaylightInversion(!inverted, originalColors, isDaylight);

/**
 * PaperTexture 會把紙張法線直接加到影像 UV 上（shader 中 `imageUV += .02 * normalImage`），
 * 邊緣畫素因此取樣到圖外、被 getUvFrame 淡出，露出紙張底色。
 * 這裡按 shader 裡 normalImage 各項的係數估出最大位移，換算成需要的預放大倍率。
 * 副作用是紙張紋理本身也會跟著放大同樣的比例，一成左右的差別在背景上看不出來。
 */
export const getPaperTextureOverscan = (roughness: number, fiber: number) => {
    const { folds, crumples, drops } = NOMAND_PAPER_TEXTURE_SHAPE;
    const maxNormal = 2 * folds
        + 1.5 * crumples
        + 0.2 * drops
        + 0.75 * clamp01(roughness)
        + 0.1 * clamp01(fiber);
    return overscanForMargin(0.02 * maxNormal);
};

/**
 * LensDistortion 用 lensWarp 沿半徑把取樣點推出去（bulge > 0 時是 tan 對映），推到圖外就露底色。
 *
 * 反解條件是“可見區域四角被推到的位置仍落在圖內”，即 push(cornerRn) <= scale * headroom；
 * cornerRn 隨 scale 變小，所以約束隨 scale 單調放鬆，可以直接二分。
 * 另外先把 scale 抬到 shader 開始淡出四角（rn * bulge >= 1.45）之前，
 * 一來避免四角被淡成透明，二來讓 tan 對映停在未飽和區間，二分才是單調的。
 * bulge <= 0 是向內收縮，只需為邊緣殘留的色散留餘量。
 */
export const getLensDistortionOverscan = (bulge: number, spread: number) => {
    const outRadius = 0.5 * Math.hypot(REFERENCE_ASPECT, 1);
    const clampedSpread = clamp01(spread);
    const reach = 0.7 * Math.pow(clampedSpread, 1.3 + 2.7 * clampedSpread);
    // focusEdges 已經把邊緣處的色散壓到 (1 - focusEdges)，只需為這點殘量留位置。
    const edgeReach = reach * (1 - NOMAND_LENS_SHAPE.focusEdges);
    const headroom = Math.max(0.35, 1 - edgeReach / outRadius);

    if (bulge <= 0) return applyOverscanMargin(1 / headroom);

    const bulgeAmount = Math.min(bulge, 1) * 1.4;
    // inradius 在參考寬高比 >= 1 時恆為 .5，所以 cornerRn = cornerRadius / .5 = 2 * outRadius / scale。
    const cornerPush = (scale: number) => {
        const cornerRn = (2 * outRadius) / scale;
        return Math.tan(cornerRn * bulgeAmount) / Math.tan(bulgeAmount) / cornerRn;
    };

    let low = Math.max(1, (2 * outRadius * bulgeAmount) / 1.45);
    if (low >= MAX_OVERSCAN || cornerPush(MAX_OVERSCAN) > MAX_OVERSCAN * headroom) return MAX_OVERSCAN;
    if (low === 1 && cornerPush(1) <= headroom) return applyOverscanMargin(1 / headroom);

    let high = MAX_OVERSCAN;
    for (let step = 0; step < 32; step += 1) {
        const mid = (low + high) / 2;
        if (cornerPush(mid) > mid * headroom) low = mid;
        else high = mid;
    }
    return applyOverscanMargin(high);
};
