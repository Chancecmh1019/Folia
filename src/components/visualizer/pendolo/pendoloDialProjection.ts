// src/components/visualizer/pendolo/pendoloDialProjection.ts
// 錶盤傾斜與左右映象：把錶盤平面上的點（相對輪心的 CSS px）映到螢幕上。
// 傾斜是繞一條過輪心、躺在錶盤平面裡的軸轉出螢幕，再按透視投回螢幕，所以是一個 3x3 單應矩陣；
// 映象在傾斜之前先把平面左右翻過來。WebGL 的各個著色器、Canvas2D 回退和歌詞、擺輪圖示這些 DOM
// 都從這裡取同一個矩陣，畫出來的錶盤和壓在它上面的東西對得上。傾斜為 0 時矩陣是單位陣，各處直接
// 走原來的路徑，畫面和沒有這個功能時一樣。

/** 傾斜角度的可調範圍（度）；再往上接近側視，錶盤薄成一條線、遠側會越過視點。 */
export const PENDOLO_TILT_LIMIT_DEG = 70;

/** 視點到螢幕的距離按視口長邊的倍數算；1.2 和 CSS 裡常見的 perspective 觀感接近。 */
const PENDOLO_PERSPECTIVE_FACTOR = 1.2;

export interface PendoloDialProjection {
    /** 行主序 3x3：[x', y', w] = M · [x, y, 1]，螢幕上的點（相對輪心）= (x'/w, y'/w)。 */
    matrix: Float32Array;
    /** 傾斜是不是 0（映象不算）；是的話透視除法恆為 1，可以按原來的仿射路徑畫。 */
    flat: boolean;
    /**
     * 分層視差：離錶盤平面高 1px（朝觀看者）的點，在齊次座標裡多出來的那一份，[x', y', w]。
     * 就是傾斜後錶盤法線朝觀看者的方向（w 那一項已除過視距）。平放時是 (0, 0, -1/f)。
     */
    lift: [number, number, number];
    /** 1 / 視距，抬高 h 的一層先在平面內按 1 - h/f 縮一下，平放時正好抵掉透視放大。 */
    invFocal: number;
}

/**
 * 只有傾斜（不含映象）的投影。`tiltDeg` 為正時，傾斜軸上方的一側往螢幕裡退；
 * `axisDeg` 是傾斜軸在螢幕上的方向，0 是水平軸（前後俯仰），90 是豎直軸（左右偏轉）。
 */
export const buildPendoloTiltProjection = (
    tiltDeg: number,
    axisDeg: number,
    viewportWidth: number,
    viewportHeight: number,
): PendoloDialProjection => {
    const matrix = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const focal = PENDOLO_PERSPECTIVE_FACTOR * Math.max(1, viewportWidth, viewportHeight);
    if (!tiltDeg) return { matrix, flat: true, lift: [0, 0, -1 / focal], invFocal: 1 / focal };
    const theta = (Math.max(-PENDOLO_TILT_LIMIT_DEG, Math.min(PENDOLO_TILT_LIMIT_DEG, tiltDeg)) * Math.PI) / 180;
    const phi = (axisDeg * Math.PI) / 180;
    const ux = Math.cos(phi);
    const uy = Math.sin(phi);
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    // Rodrigues：平面上的點 p 繞軸 u 轉 θ 後，xy = p·cosθ + u(u·p)(1-cosθ)，深度 z = (uy·x - ux·y)·sinθ
    // （z 為正是離開觀看者）。透視：螢幕 = xy · f / (f + z)，寫成齊次就是第三行 z/f + 1。
    const k = 1 - cos;
    matrix[0] = cos + ux * ux * k;
    matrix[1] = ux * uy * k;
    matrix[3] = ux * uy * k;
    matrix[4] = cos + uy * uy * k;
    matrix[6] = (uy * sin) / focal;
    matrix[7] = (-ux * sin) / focal;
    // 上面的 z 對應繞 u 轉 -θ，法線 (0,0,1) 同樣轉過之後是 (-uy·sinθ, ux·sinθ, cosθ)（z 為正是離開觀看者），
    // 朝觀看者就取反；抬高的層在螢幕上往錶盤遠側挪，和真實 3D 一致，深度遮擋才對得上
    return {
        matrix,
        flat: false,
        lift: [uy * sin, -ux * sin, -cos / focal],
        invFocal: 1 / focal,
    };
};

/** 輪心視角相機高度、後退距離的可調範圍（輪盤半徑的倍數）。 */
export const PENDOLO_HUB_VIEW_HEIGHT_MIN = 0.4;
export const PENDOLO_HUB_VIEW_HEIGHT_MAX = 3;
// 後退距離不到 0 時相機就在輪心正上方，弧線兩端的句子貼近相機平面；留一點距離，配合兩端淡出
export const PENDOLO_HUB_VIEW_BACK_MIN = 0.2;
export const PENDOLO_HUB_VIEW_BACK_MAX = 3;

/** 輪心視角的視距按視口長邊的倍數算：比傾斜的 1.2 廣一些，左右兩側的歌詞也進得了畫面。 */
const PENDOLO_HUB_VIEW_FOCAL_FACTOR = 0.75;
/** 輪心視角下焦點句落在螢幕上的位置（視口寬、高的比例）：偏上一點，近處的齒輪留在下半屏。 */
const PENDOLO_HUB_VIEW_TARGET_X = 0.5;
const PENDOLO_HUB_VIEW_TARGET_Y = 0.42;

/**
 * 輪心視角：相機從輪心沿刻度針反方向後退 `backDistancePx`、抬高 `cameraHeightPx`，越過輪心看向焦點句
 * （離輪心 `targetDistancePx`，在針的方向上）；`side` 是針的朝向（1 朝右，映象時 -1）。點都是相對輪心的
 * 螢幕布局座標（和傾斜一樣，錶盤畫布再乘映象）。`hubX`/`hubY` 是輪心在螢幕上的位置，焦點句投到視口裡固定的一點。
 *
 * 相機在 (-s·B, 0, H)，到焦點句的水平距離 D' = D + B。相機座標：前方 f = (s·D', 0, -H)/L，
 * 右手 r = (0, s, 0)，上方 u = (s·H, 0, D')/L（L = √(D'²+H²)）。點 (x, y, h) 相對相機是 (x + s·B, y, h - H)，
 * 螢幕 = 焦點句的位置 + F·(右, -上)/前。整體除以 L，焦點句那裡 w = 1。高度方向是線性的，所以分層直接加
 * h·lift，不再按 1 - h/f 縮（invFocal 為 0）。w ≤ 0 的是相機背後的東西，著色器按齊次座標裁掉。
 */
export const buildPendoloHubViewProjection = (
    cameraHeightPx: number,
    backDistancePx: number,
    targetDistancePx: number,
    side: 1 | -1,
    hubX: number,
    hubY: number,
    viewportWidth: number,
    viewportHeight: number,
): PendoloDialProjection => {
    const s = side;
    const H = Math.max(1, cameraHeightPx);
    const B = Math.max(0, backDistancePx);
    const D = Math.max(1, targetDistancePx);
    const Dc = D + B;
    const L2 = Dc * Dc + H * H;
    const L = Math.sqrt(L2);
    const F = PENDOLO_HUB_VIEW_FOCAL_FACTOR * Math.max(1, viewportWidth, viewportHeight);
    // 焦點句在螢幕上相對輪心的位置
    const sx = viewportWidth * PENDOLO_HUB_VIEW_TARGET_X - hubX;
    const sy = viewportHeight * PENDOLO_HUB_VIEW_TARGET_Y - hubY;
    // w = 前 / L；x' = F·右/L + sx·w；y' = -F·上/L + sy·w
    const w0 = (s * Dc) / L2;
    const wc = (Dc * B + H * H) / L2;
    const matrix = new Float32Array([
        sx * w0, (F * s) / L, sx * wc,
        (-F * s * H) / L2 + sy * w0, 0, (F * D * H) / L2 + sy * wc,
        w0, 0, wc,
    ]);
    const lw = -H / L2;
    return {
        matrix,
        flat: false,
        lift: [sx * lw, (-F * Dc) / L2 + sy * lw, lw],
        invFocal: 0,
    };
};

/** 錶盤本身的投影：先映象（平面左右翻轉），再傾斜。 */
export const buildPendoloDialProjection = (
    tilt: PendoloDialProjection,
    mirror: boolean,
): PendoloDialProjection => {
    if (!mirror) return tilt;
    const m = tilt.matrix;
    // M · diag(-1, 1, 1)：第一列取反
    return {
        matrix: new Float32Array([-m[0], m[1], m[2], -m[3], m[4], m[5], -m[6], m[7], m[8]]),
        flat: tilt.flat,
        lift: tilt.lift,
        invFocal: tilt.invFocal,
    };
};

/**
 * 分層視差：離錶盤平面高 `heightPx`（朝觀看者）的一層的投影。平面內先縮 1 - h/f，再加上抬高的
 * 那一份；平放時 w = 1 - h/f 正好抵掉縮放，和高度 0 完全一樣，所以只有傾斜時各層才錯開。
 */
export const buildPendoloLayerProjection = (
    projection: PendoloDialProjection,
    heightPx: number,
): PendoloDialProjection => {
    if (projection.flat || !heightPx) return projection;
    const m = projection.matrix;
    const shrink = 1 - heightPx * projection.invFocal;
    const [lx, ly, lw] = projection.lift;
    return {
        ...projection,
        matrix: new Float32Array([
            m[0] * shrink, m[1] * shrink, m[2] + heightPx * lx,
            m[3] * shrink, m[4] * shrink, m[5] + heightPx * ly,
            m[6] * shrink, m[7] * shrink, m[8] + heightPx * lw,
        ]),
    };
};

/** 把相對輪心的點投到螢幕上（仍相對輪心）；`depthScale` 是這一點的透視縮放（近大遠小）。 */
export const projectPendoloDialPoint = (
    projection: PendoloDialProjection,
    x: number,
    y: number,
): { x: number; y: number; depthScale: number } => {
    const m = projection.matrix;
    const w = m[6] * x + m[7] * y + m[8];
    const safeW = w > 1e-3 ? w : 1e-3;
    return {
        x: (m[0] * x + m[1] * y + m[2]) / safeW,
        y: (m[3] * x + m[4] * y + m[5]) / safeW,
        depthScale: 1 / safeW,
    };
};

/** 3x3 求逆（行主序），給中心漸變從螢幕畫素反查回錶盤平面用；奇異時返回單位陣。 */
export const invertPendoloProjectionMatrix = (m: Float32Array): Float32Array => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-9) return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const inv = 1 / det;
    return new Float32Array([
        A * inv, -(b * i - c * h) * inv, (b * f - c * e) * inv,
        B * inv, (a * i - c * g) * inv, -(a * f - c * d) * inv,
        C * inv, -(a * h - b * g) * inv, (a * e - b * d) * inv,
    ]);
};

/**
 * 輪心視角下歌詞立起來用的 CSS matrix3d：和 resolvePendoloPlaneCssTransform 一樣把平面點投到螢幕，再把
 * z（離錶盤平面的高度，朝觀看者為正）接到抬高方向上，子元素用 preserve-3d 立起來時也按同一個相機投影。
 * 只對 invFocal 為 0 的投影（輪心視角）成立：那時高度是純線性的一項，不再按 1 - h/f 縮。
 * 輸出的 z 就是輸入的 z：只用來讓矩陣可逆（不可逆的變換瀏覽器整層不畫），螢幕位置只看 x、y、w。
 */
export const resolvePendoloSpaceCssTransform = (projection: PendoloDialProjection): string => {
    const [a, b, c, d, e, f, g, h, i] = projection.matrix;
    const [lx, ly, lw] = projection.lift;
    return `matrix3d(${a}, ${d}, 0, ${g}, ${b}, ${e}, 0, ${h}, ${lx}, ${ly}, 1, ${lw}, ${c}, ${f}, 0, ${i})`;
};

/**
 * 同一個投影寫成 CSS matrix3d（transform-origin 要放在輪心）：平面點 (x, y, 0, 1) 映成
 * (M·[x,y,1] 的 x', y', 0, w)，瀏覽器做透視除法，和著色器裡的結果一致。
 */
export const resolvePendoloPlaneCssTransform = (projection: PendoloDialProjection): string => {
    const [a, b, c, d, e, f, g, h, i] = projection.matrix;
    // matrix3d 按列給：第一列是 x 的係數，第二列 y，第三列 z（保持不動），第四列常數項
    return `matrix3d(${a}, ${d}, 0, ${g}, ${b}, ${e}, 0, ${h}, 0, 0, 1, 0, ${c}, ${f}, 0, ${i})`;
};
