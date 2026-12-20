import { getCoverIdentity, getSizedCoverUrl } from '../../../utils/coverUrl';

// src/library/suites/bravais/bravaisCoverFlight.ts
// 歌手頁 ↔ 專輯頁的封面飛行：點開專輯時，被點的那張專輯磁貼的封面飛到專輯海報上封面的位置（連同牆的傾斜，落到海報
// 封面自己的角度）；從這張專輯返回時，海報上的封面飛回牆上原來那一格。
// - 飛的是一張蓋在最上面的 fixed 圖（document.body 裡），不碰牆與海報的 DOM 結構；去程時海報自己的封面先藏著，落地才露出來。
// - 一段到底：飛行的圖在路上就變成海報封面的樣子（同一張圖，墨色硬陰影跟著長出來），落地同一幀換成海報自己的封面。
// - 兩頭都可能在動（相機補間、縫張開、傾斜），所以每幀重新量終點（measureQuad：在元素的三個角放零尺寸探針，讀出螢幕上的
//   角點，傾斜與縮放都算在內），起點是出發那一刻量好的。
// - 去程的起點在點磁貼時記下（noteCoverFlightSource），海報掛載時取走（1.5s 內、封面相同才算）；回程按記下的 slot 找牆上
//   那一格（返回時牆按記憶恢復，原來那一格還是這張專輯）。
// - 降低動態效果（lattice）時不飛。

type Point = { x: number; y: number };
/** 元素在螢幕上的樣子：中心、寬高（元素自己的座標系裡，已乘上縮放）、角度（弧度）。 */
export type BravaisQuad = { center: Point; width: number; height: number; angle: number };

const FLIGHT_MS = 640;
const BACK_FLIGHT_MS = 560;
const SOURCE_TTL_MS = 1500;
const BACK_WAIT_MS = 900;
const BASE_PX = 512;

const reducedMotion = () => (document.documentElement.dataset.reduceMotion ?? '').split(/\s+/).includes('lattice');

/**
 * 元素三個角在螢幕上的位置 → 中心、寬高、角度。元素要是定位元素（探針按 absolute 放）。
 * 三個探針一起掛上、一起讀、一起撤：一次測量只強制排一次版（飛行每幀都在量）。read 在探針還掛著、排版剛算完時調，
 * 順手讀的樣式與尺寸不會再觸發一次排版。
 */
const measureQuadWith = <T,>(element: Element, read: () => T): [BravaisQuad | null, T | null] => {
    if (!element.isConnected) return [null, null];
    const probes = [['0', '0'], ['100%', '0'], ['0', '100%']].map(([left, top]) => {
        const span = document.createElement('span');
        span.style.cssText = `position:absolute;left:${left};top:${top};width:0;height:0;margin:0;padding:0;border:0;pointer-events:none;`;
        element.appendChild(span);
        return span;
    });
    const [a, b, c] = probes.map(span => {
        const rect = span.getBoundingClientRect();
        return { x: rect.left, y: rect.top };
    });
    const extra = read();
    probes.forEach(span => span.remove());
    const width = Math.hypot(b.x - a.x, b.y - a.y);
    const height = Math.hypot(c.x - a.x, c.y - a.y);
    if (width < 1 || height < 1) return [null, extra];
    return [{
        center: { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 },
        width,
        height,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
    }, extra];
};

export const measureQuad = (element: Element): BravaisQuad | null => measureQuadWith(element, () => null)[0];

/** 兩個狀態之間插值（角度走最近的那一邊）。 */
export const lerpQuad = (from: BravaisQuad, to: BravaisQuad, t: number): BravaisQuad => {
    let turn = to.angle - from.angle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const mix = (a: number, b: number) => a + (b - a) * t;
    return {
        center: { x: mix(from.center.x, to.center.x), y: mix(from.center.y, to.center.y) },
        width: mix(from.width, to.width),
        height: mix(from.height, to.height),
        angle: from.angle + turn * t,
    };
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

type Flight = { stop: () => void };
let current: Flight | null = null;

/** 封面下面那道硬陰影（海報封面的墨色陰影，元素自己座標系裡的偏移）。 */
export type BravaisHardShadow = { offset: number; color: string };
const NO_SHADOW: BravaisHardShadow = { offset: 0, color: 'transparent' };

/**
 * 飛一次：from 是固定的起點，target() 每幀給出終點（null = 終點沒了，停在最後量到的地方）。
 * 一段到底，沒有「飛到 → 再融合」的第二段：硬陰影從 shadow.from 一路變到 shadow.to，飛行中間疊一層抬起的軟陰影；
 * - landing = 'swap'（去程）：終點長得和飛行的圖一模一樣（同一張圖、同一道陰影），等終點的圖解碼好（最多再等 400ms），
 *   onDone 同步把終點露出來，下一幀撤掉飛行的圖，中間沒有淡入淡出；
 * - landing = 'fade'（回程）：終點是帶標題的磁貼，和飛行的圖不一樣。飛到後等那一格換好內容，onDone 讓它直接停在
 *   原位（結束它還沒放完的落回），飛行的圖再在它上面淡掉——封面就是這一格的入場，之後不會再落一次。
 */
const fly = ({ url, from, target, duration, shadow, landing, ready, lost, onDone }: {
    url: string;
    from: BravaisQuad;
    target: () => BravaisQuad | null;
    duration: number;
    /** 終點那頭可以是函式（每幀量：海報剛掛載時還沒縮放到位，開始時量的不準）；拿到的是這一幀量好的終點。 */
    shadow: { from: BravaisHardShadow; to: BravaisHardShadow | ((quad: BravaisQuad) => BravaisHardShadow) };
    landing: 'swap' | 'fade';
    /** swap：終點的圖解碼好了沒有；fade：終點（牆上那一格）換好內容了沒有。 */
    ready?: () => boolean;
    /** 終點沒了、不會再回來（去程飛到一半就返回了）：飛行的圖就地淡掉，不調 onDone。 */
    lost?: () => boolean;
    onDone?: () => void;
}) => {
    current?.stop();
    const image = document.createElement('div');
    image.className = 'bravais-cover-flight';
    image.setAttribute('aria-hidden', 'true');
    image.dataset.bravaisCoverFlight = '';
    image.style.cssText = `position:fixed;left:0;top:0;width:${BASE_PX}px;height:${BASE_PX}px;z-index:2147483000;pointer-events:none;`
        + `background:#222 center/cover no-repeat url("${getSizedCoverUrl(url, BASE_PX) || url}");transform-origin:0 0;will-change:transform;`;
    document.body.appendChild(image);
    const startedAt = performance.now();
    let frame = 0;
    let last = from;
    let finished = false;
    const remove = () => {
        image.remove();
        if (current === flight) current = null;
    };
    const finish = () => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(frame);
        try {
            onDone?.();
        } catch (error) {
            // 落地出錯也要把飛行的圖撤掉（它蓋在最上層，留下來就一直擋著）。
            console.error(error);
        }
        if (landing === 'fade') {
            // 終點已經停好（onDone 裡結束了它的入場），飛行的圖在它上面淡掉。
            const fade = image.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' });
            fade.onfinish = remove;
            return;
        }
        // 終點已經露出來（同一幀），下一幀再撤，不會空一幀。
        requestAnimationFrame(remove);
    };
    let shadowTo = typeof shadow.to === 'function' ? shadow.from : shadow.to;
    const draw = (quad: BravaisQuad, t: number) => {
        const lift = Math.sin(Math.PI * t);
        const to = shadowTo;
        const hard = shadow.from.offset + (to.offset - shadow.from.offset) * t;
        const color = t < 0.5 ? shadow.from.color : to.color;
        const alpha = Math.round((t < 0.5 ? 1 - t * 2 : t * 2 - 1) * 100);
        // 寬高直接寫（不按比例拉伸）：起點與終點比例不同時封面按 cover 裁切，不變形。
        image.style.width = `${quad.width}px`;
        image.style.height = `${quad.height}px`;
        image.style.transform = `translate(${quad.center.x}px, ${quad.center.y}px) rotate(${quad.angle}rad) scale(${1 + lift * 0.05}) translate(-50%, -50%)`;
        image.style.boxShadow = `${hard}px ${hard}px 0 color-mix(in srgb, ${color} ${alpha}%, transparent), `
            + `${lift * 10}px ${lift * 16}px ${lift * 30}px rgba(0,0,0,${(lift * 0.4).toFixed(3)})`;
    };
    const abandon = () => {
        finished = true;
        cancelAnimationFrame(frame);
        const fade = image.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' });
        fade.onfinish = remove;
    };
    const step = (now: number) => {
        if (lost?.()) {
            abandon();
            return;
        }
        const elapsed = now - startedAt;
        const t = Math.min(1, elapsed / duration);
        const to = target() ?? last;
        last = to;
        if (typeof shadow.to === 'function') shadowTo = shadow.to(to);
        draw(lerpQuad(from, to, easeInOut(t)), easeInOut(t));
        const waiting = ready && !ready() && elapsed < duration + 600;
        if (t >= 1 && !waiting) finish();
        else frame = requestAnimationFrame(step);
    };
    const flight: Flight = { stop: finish };
    current = flight;
    draw(from, 0);
    frame = requestAnimationFrame(step);
    return flight;
};

/** 海報封面 ::before 那道硬陰影的偏移（元素自己的畫素）與顏色，加上元素的佈局寬度（換算成螢幕上的縮放用）。 */
const readCoverShadowStyle = (cover: HTMLElement) => {
    const before = getComputedStyle(cover, '::before');
    const match = /matrix\(([^)]+)\)/.exec(before.transform);
    return {
        offset: match ? Number(match[1].split(',')[4]) || 0 : 0,
        color: before.backgroundColor || 'transparent',
        layoutWidth: cover.offsetWidth,
    };
};

/**
 * 海報封面的那道硬陰影（::before 的偏移與顏色，按元素此刻在螢幕上的縮放換算）。quad 是已經量好的封面（飛行每幀
 * 剛量過）：直接用它的寬度算縮放，樣式也不用再單獨排一次版去讀；沒給就自己量，讀樣式順帶在量的時候。
 */
export const readCoverShadow = (cover: HTMLElement, quad?: BravaisQuad | null): BravaisHardShadow => {
    const [measured, style] = quad === undefined
        ? measureQuadWith(cover, () => readCoverShadowStyle(cover))
        : [quad, readCoverShadowStyle(cover)];
    const scale = measured && style?.layoutWidth ? measured.width / style.layoutWidth : 1;
    return { offset: (style?.offset ?? 0) * scale, color: style?.color ?? 'transparent' };
};

/** 鍵盤焦點在那一格上時它放大一圈（bravais.css 的 --bravais-pop-x / -y）：飛回去落到放大後的大小。 */
const withFocusPop = (tile: HTMLElement, quad: BravaisQuad | null): BravaisQuad | null => {
    if (!quad || !tile.hasAttribute('data-bravais-focused')) return quad;
    const popX = Number(tile.style.getPropertyValue('--bravais-pop-x')) || 1;
    const popY = Number(tile.style.getPropertyValue('--bravais-pop-y')) || 1;
    return { ...quad, width: quad.width * popX, height: quad.height * popY };
};

/** background-size 的第一層 → 封面在面板裡畫多大（封面按正方形算）。 */
const drawnCoverSize = (size: string, width: number, height: number): [number, number] => {
    const [a = 'auto', b = 'auto'] = size.split(',')[0].trim().split(/\s+/);
    // 鋪滿：畫面就是整塊面板（飛行層自己也按 cover 鋪，同一塊框裡兩邊裁得一樣）。
    if (a === 'cover') return [width, height];
    if (a === 'contain') return [Math.min(width, height), Math.min(width, height)];
    const length = (token: string, of: number) => (
        token.endsWith('%') ? (of * parseFloat(token)) / 100 : token.endsWith('px') ? parseFloat(token) : null
    );
    const w = length(a, width);
    const h = length(b, height);
    if (w !== null && h !== null) return [w, h];
    if (w !== null) return [w, w];
    if (h !== null) return [h, h];
    return [width, height];
};

/** background-position 的一個分量 → 離面板邊多遠（剩餘空間 free）。 */
const coverOffset = (token: string | undefined, free: number) => {
    if (!token || token === 'center') return free / 2;
    if (token === 'left' || token === 'top') return 0;
    if (token === 'right' || token === 'bottom') return free;
    if (token.endsWith('%')) return (free * parseFloat(token)) / 100;
    return parseFloat(token) || 0;
};

/**
 * 磁貼上封面實際畫出來的那一塊：鋪滿裁切時就是整塊面板；封面只佔其中一塊時（不鋪滿的 background-size），飛行要從
 * 這一塊起飛、落回這一塊，不然整格當封面，長寬比一路在變。按面板的 background-size / -position 算（佈局尺寸，不含變換），焦點放大另外乘上。
 */
const tileCoverQuad = (tile: HTMLElement): BravaisQuad | null => {
    const face = tile.querySelector<HTMLElement>('.bravais-tile-face');
    // 面板的樣式與佈局尺寸在探針掛著時一起讀（同一次排版）。
    const [quad, layout] = measureQuadWith(tile, () => (face ? {
        style: getComputedStyle(face),
        tileW: tile.offsetWidth,
        tileH: tile.offsetHeight,
        faceW: face.offsetWidth,
        faceH: face.offsetHeight,
        faceX: face.offsetLeft,
        faceY: face.offsetTop,
    } : null));
    if (!quad || !layout || !layout.tileW || !layout.tileH || !layout.faceW || !layout.faceH) {
        return withFocusPop(tile, quad);
    }
    const { style, tileW, tileH, faceW, faceH, faceX, faceY } = layout;
    const [w, h] = style.backgroundImage === 'none' ? [faceW, faceH] : drawnCoverSize(style.backgroundSize, faceW, faceH);
    const [px, py] = style.backgroundPosition.split(',')[0].trim().split(/\s+/);
    const focused = tile.hasAttribute('data-bravais-focused');
    const popX = focused ? Number(tile.style.getPropertyValue('--bravais-pop-x')) || 1 : 1;
    const popY = focused ? Number(tile.style.getPropertyValue('--bravais-pop-y')) || 1 : 1;
    // 面板繞自己的中心放大：封面中心離面板中心的距離一起放大。
    const faceCx = faceX + faceW / 2;
    const faceCy = faceY + faceH / 2;
    const cx = faceCx + (coverOffset(px, faceW - w) + w / 2 - faceW / 2) * popX;
    const cy = faceCy + (coverOffset(py, faceH - h) + h / 2 - faceH / 2) * popY;
    const scale = quad.width / tileW;
    const dx = (cx - tileW / 2) * scale;
    const dy = (cy - tileH / 2) * scale;
    const cos = Math.cos(quad.angle);
    const sin = Math.sin(quad.angle);
    return {
        center: { x: quad.center.x + dx * cos - dy * sin, y: quad.center.y + dx * sin + dy * cos },
        width: w * popX * scale,
        height: h * popY * scale,
        angle: quad.angle,
    };
};

// ---- 去程：點專輯磁貼 → 專輯海報 ----

type Source = { cardKey: string; slotKey: string; coverUrl: string; quad: BravaisQuad; at: number };
let source: Source | null = null;

/** 點了一張專輯磁貼：記下它此刻的樣子（真正開啟專輯時海報來取）。 */
export const noteCoverFlightSource = (tile: Element, cardKey: string, slotKey: string, coverUrl: string | undefined) => {
    if (!coverUrl) return;
    const quad = tile instanceof HTMLElement ? tileCoverQuad(tile) : measureQuad(tile);
    source = quad ? { cardKey, slotKey, coverUrl, quad, at: performance.now() } : null;
};

/** 專輯海報掛載：封面相同、剛點過的，取走它。 */
export const takeCoverFlightSource = (coverUrl: string | undefined): Source | null => {
    const taken = source;
    source = null;
    if (!taken || !coverUrl || reducedMotion()) return null;
    if (performance.now() - taken.at > SOURCE_TTL_MS) return null;
    return getCoverIdentity(taken.coverUrl) === getCoverIdentity(coverUrl) ? taken : null;
};

/** 從起點飛到海報上的封面（每幀量它）；落地時 onLand 同步讓海報露出自己的封面。 */
export const flyCoverToPoster = (from: Source, cover: HTMLElement, onLand: () => void) => fly({
    url: from.coverUrl,
    from: from.quad,
    target: () => measureQuad(cover),
    duration: FLIGHT_MS,
    shadow: { from: NO_SHADOW, to: quad => readCoverShadow(cover, quad) },
    landing: 'swap',
    lost: () => !cover.isConnected,
    ready: () => {
        const image = cover.querySelector('img');
        return !image || (image.complete && image.naturalWidth > 0);
    },
    onDone: onLand,
});

// ---- 回程：專輯海報 → 牆上原來那一格 ----

type BackOrigin = { slotKey: string; cardKey: string };
let parkedBackOrigin: { layerKey: string; origin: BackOrigin } | null = null;

/** 海報解除安裝了但還在這張專輯上（開過濾、收起縫、開面板）：記下回程的終點，海報回來時接著用。 */
export const parkCoverBackOrigin = (layerKey: string, origin: BackOrigin) => {
    parkedBackOrigin = { layerKey, origin };
};

/** 海報掛載：同一張專輯之前記下的回程終點（換了專輯就作廢）。 */
export const takeParkedCoverBackOrigin = (layerKey: string): BackOrigin | null => {
    const parked = parkedBackOrigin;
    parkedBackOrigin = null;
    return parked?.layerKey === layerKey ? parked.origin : null;
};

/**
 * 海報解除安裝時調。起點用海報事先量好的封面樣子（from）——解除安裝那一刻換層已經開始，海報的佈局不可靠。下一幀封面真的不在了
 * （不是開發模式下 effect 重跑）才出發，等牆上那一格出現（換層後 slot 重新渲染），飛回去。
 */
export const flyCoverBack = ({ cover, from, shadow, slotKey, cardKey, coverUrl }: {
    cover: Element;
    cardKey: string;
    from: BravaisQuad;
    shadow: BravaisHardShadow;
    slotKey: string;
    coverUrl: string;
}) => {
    if (reducedMotion()) return;
    const find = () => document.querySelector(`.bravais-tile[data-bravais-slot="${CSS.escape(slotKey)}"]`);
    const startedAt = performance.now();
    const wait = () => {
        if (cover.isConnected) return;
        const tile = find();
        if (tile instanceof HTMLElement) {
            const face = () => tile.querySelector<HTMLElement>('.bravais-tile-face');
            fly({
                url: coverUrl,
                from,
                target: () => (tile.isConnected ? tileCoverQuad(tile) : null),
                duration: BACK_FLIGHT_MS,
                shadow: { from: shadow, to: NO_SHADOW },
                landing: 'fade',
                // 那一格的內容換成這張專輯了（整牆波次在抬起時換內容）。
                ready: () => tile.dataset.libraryCard === cardKey,
                onDone: () => {
                    // 等到超時那一格也沒換成這張專輯（去了別的牆）：別動它的動畫，飛行的圖淡掉就好。
                    if (tile.dataset.libraryCard !== cardKey) return;
                    face()?.getAnimations().forEach(animation => {
                        // 無限迴圈的動畫（載入中的呼吸）finish() 會拋錯，跳過。
                        if (animation.effect?.getComputedTiming().endTime === Infinity) return;
                        animation.finish();
                    });
                },
            });
            return;
        }
        if (performance.now() - startedAt < BACK_WAIT_MS) requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
};
