// Copyright (c) 2026 chthollyphile
import { clampInto, fitScale, type frameBand, shouldWrap, type LineVariant } from './lineWrap';
import { awayDrift, heldDrift } from './lineClearance';
import type { GlyphView, LineView, Point, Slot } from './windowLines';
import type { LyricWindowOptions } from './lyricWindow';
import type { LineTransform, WindowTypography } from './windowTypes';
import {
    clamp01,
    decayAmount,
    easeInOutCubic,
    easeInOutSine,
    flightPoint,
    flightProgress,
    GATHER,
    GATHER_LEAD,
    LEAD,
    lerp,
    lerpPoint,
    MAX_LAG,
    ORBIT,
    resolveLinePhase,
    resolveWindowCursor,
    SLIDE,
    smooth,
    TRACK_TIME,
} from './windowTiming';
import { awayOf, CROSSED_CLEARANCE, fixedSlot, sameSlot, stackX } from './windowSlots';

// src/components/visualizer/lumiere/text/windowGeometry.ts
// 歌詞視窗的幾何（只由 t 決定）：每行在當前行、排版下的槽位（含折行與放進畫框的整體偏移），
// 疊加式的行變換（滑動、漂移、讓開當前行），字在行內的位置（飛行、聚攏、崩解、呼吸），
// 以及這一幀要畫哪幾行。行按需從行儲存庫取。

/** 當前行前後各畫幾行。 */
const WINDOW_REACH = 3;

/** 行內座標 → 畫面座標（行的轉角、縮放、位置）。 */
export const toWorld = (transform: LineTransform, point: Point): Point => {
    const cos = Math.cos(transform.rotation);
    const sin = Math.sin(transform.rotation);
    return {
        x: transform.x + (point.x * cos - point.y * sin) * transform.scale,
        y: transform.y + (point.x * sin + point.y * cos) * transform.scale,
    };
};

export interface WindowGeometryDeps {
    options: LyricWindowOptions;
    lineCount: number;
    /** 畫框（高度單位）：橫排寬度上限、豎排列高上限都從它來。 */
    band: ReturnType<typeof frameBand>;
    columnCap: number;
    maxWidthOf: (kind: WindowTypography) => number;
    nextAlpha: number;
    lineOf: (index: number) => LineView;
}

export type WindowGeometry = ReturnType<typeof createWindowGeometry>;

export const createWindowGeometry = ({
    options, lineCount, band, columnCap, maxWidthOf, nextAlpha, lineOf,
}: WindowGeometryDeps) => {
    const { height, region, heroPx, typography, decay } = options;
    const fontH = heroPx / height;
    const driftScale = options.drift ?? 1;
    /** 第 c 行成為當前行時的排版（c = −1 即第一行之前，按第一行的排版）。 */
    const typographyAt = (c: number): WindowTypography => (
        options.typographyOf ? options.typographyOf(Math.max(0, Math.min(lineCount - 1, c))) : typography
    );

    /**
     * 第 index 行在槽位縮放 scale、朝向 orient 下落定的樣子：單行縮到 SINGLE_MIN_FIT 還放不下才折，
     * 折了還放不下再整體縮小（鄰行本身已經小，很少需要折）。
     */
    const settle = (index: number, kind: WindowTypography, orient: 0 | 1, scale: number) => {
        const flow = lineOf(index).flow[orient];
        const budget = orient === 1 ? columnCap : maxWidthOf(kind);
        const wrap = shouldWrap(flow, budget, scale) ? 1 : 0;
        const variant: LineVariant = flow[wrap];
        return { wrap, variant, scale: scale * fitScale(variant.along, budget, scale) };
    };
    /** 第 index 行垂直於行方向的厚度（高度單位，已縮放）；不存在的行（第一行之前）按一個字號。 */
    const acrossOf = (index: number, kind: WindowTypography, orient: 0 | 1, scale: number) => {
        if (index < 0 || index >= lineCount) return fontH * scale;
        const settled = settle(index, kind, orient, scale);
        return (settled.variant.across / height) * settled.scale;
    };
    /** 把當前行整塊放進畫框的偏移（高度單位）：整個視窗一起挪，行距不變。文字區的中心仍是錨點。 */
    const windowShift = (current: number, kind: WindowTypography): Point => {
        if (current < 0 || current >= lineCount) return { x: 0, y: 0 };
        const orient = kind === 'vertical' ? 1 : 0;
        const { variant, scale } = settle(current, kind, orient, 1);
        const w = (variant.inkWidth / height) * scale;
        const h = (variant.inkHeight / height) * scale;
        return {
            x: clampInto(region.cx, w, band.left, band.right) - region.cx,
            y: clampInto(region.cy, h, band.top, band.bottom) - region.cy,
        };
    };

    // 槽位是（行、當前行、排版）的純函式，每幀會反覆查（徑跡還要回溯幾十個時刻），快取起來。
    const slotCache = new Map<string, Slot>();
    /** 當前行為 current、排版為 kind 時第 index 行的槽位（含把當前行放進畫框的整體偏移與這一行的折行）。 */
    const slotOf = (index: number, current: number, kind: WindowTypography): Slot => {
        const key = `${index}|${current}|${kind}`;
        const cached = slotCache.get(key);
        if (cached) return cached;
        const view = lineOf(index);
        const clamped = Math.max(-2, Math.min(2, index - current));
        const shift = windowShift(current, kind);
        let slot: Slot;
        let wrap: number | null = null;
        if (kind === 'crossed' && clamped !== 0) {
            // 縱橫交錯：自由落點在當前行的上半圈 / 下半圈，但要讓開當前行（折成兩行時更高）：鄰行整塊的上下邊
            // 與當前行之間至少留一段空隙。豎著的鄰行很長，當前行與畫框之間放不下時先折成兩列，還放不下再縮小。
            const base = view.placements.get(clamped)!;
            const baseOrient = base.orient >= 0.5 ? 1 : 0;
            const sign = base.dy < 0 ? -1 : 1;
            const currentHalf = current >= 0 && current < lineCount
                ? (() => {
                    const settled = settle(current, kind, 0, 1);
                    return (settled.variant.inkHeight / height) * settled.scale / 2;
                })()
                : fontH / 2;
            const gap = fontH * CROSSED_CLEARANCE;
            const centerY = region.cy + shift.y;
            const room = sign < 0 ? centerY - currentHalf - gap - band.top : band.bottom - (centerY + currentHalf + gap);
            const flow = view.flow[baseOrient];
            const budget = baseOrient === 1 ? columnCap : maxWidthOf(kind);
            /** 在縮放 s、折法 w 下這一行整塊（含落點的傾斜）的高度（高度單位）。 */
            const tilt = Math.abs(base.rotation) + 0.03;
            const heightOf = (w: 0 | 1, s: number) => (
                ((flow[w].inkHeight * Math.cos(tilt) + flow[w].inkWidth * Math.sin(tilt)) / height) * s * fitScale(flow[w].along, budget, s)
            );
            let scale = base.scale;
            let w: 0 | 1 = settle(index, kind, baseOrient, scale).wrap ? 1 : 0;
            if (baseOrient === 1 && room > 0) {
                if (w === 0 && flow[1].lines > 1 && heightOf(0, scale) > room) w = 1;
                const tall = heightOf(w, scale);
                if (tall > room) scale = Math.max(base.scale * 0.5, scale * (room / tall));
            }
            wrap = w;
            const clearance = currentHalf + gap + heightOf(w, scale) / 2;
            const dy = sign * Math.max(Math.abs(base.dy), clearance);
            // 豎著的鄰行折成兩列時更寬，沿原來的方向再推開多出來的那一半。
            const wider = baseOrient === 1 ? Math.max(0, acrossOf(index, kind, 1, scale) - fontH * scale) / 2 : 0;
            slot = { ...base, scale, dy, dx: base.dx + Math.sign(base.dx) * wider };
        } else {
            const orient = kind === 'vertical' ? 1 : 0;
            slot = fixedSlot(kind === 'crossed' ? 'horizontal' : kind, clamped, region, fontH, nextAlpha, (offset, scale) => (
                acrossOf(offset === clamped ? index : current + offset, kind, orient, scale)
            ));
        }
        const result: Slot = {
            ...slot,
            dx: slot.dx + shift.x,
            dy: slot.dy + shift.y,
            wrap: wrap ?? settle(index, kind, slot.orient >= 0.5 ? 1 : 0, slot.scale).wrap,
        };
        slotCache.set(key, result);
        return result;
    };

    /**
     * 時刻 time 起還沒「走完多時」的第一次換行（current + 1 = 全都走完了）：更早的換行對每一行都已滑完、徑跡也已收攏
     * （按最晚的起步 SLIDE_LAG 估，保守）。行的開始時刻是升序的，從當前行往回找幾步就到。
     */
    const firstLiveChange = (time: number, current: number) => {
        let c = current;
        while (c >= 0 && options.lines[c]!.startTime - LEAD + MAX_LAG + SLIDE + TRACK_TIME > time) c -= 1;
        return c + 1;
    };

    /**
     * 第 index 行在時刻 time 的位置（邏輯畫素）、縮放、轉角、透明度與槽位切換資訊。純函式，徑跡與爆閃也用它。
     *
     * 疊加式：位置 = 第一行開始前的槽位 + Σ 每次換行帶來的槽位差 × 這次換行對這一行的緩動進度。
     * 每次換行對各行錯開起步（離場的先走），兩行間隔很短、上一次還沒走完時也連續，不會跳。
     * 已經走完多時的換行進度都是 1，前後相消（槽位差首尾相接），所以直接從它們之後的槽位起疊：
     * 與從頭疊加結果相同，只用到當前行附近幾行的排版（整首歌一個單元時不用建置前面所有的行）。
     */
    const lineTransform = (index: number, time: number): LineTransform => {
        const view = lineOf(index);
        const { current } = resolveWindowCursor(options.lines, time);
        const first = firstLiveChange(time, current);
        const base = first - 1;
        const initialKind = typographyAt(base);
        const initial = slotOf(index, base, initialKind);
        let dx = initial.dx, dy = initial.dy, scale = initial.scale, rotation = initial.rotation;
        let alpha = initial.alpha, orient = initial.orient, wrap = initial.wrap;
        // 最近一次正在（或剛剛）作用於這一行的換行：給字的飛行曲線與徑跡用。
        let latest: { before: Slot; after: Slot; phase: number; start: number; kind: WindowTypography } | null = null;
        let restOrient = initial.orient;
        let restWrap = initial.wrap;
        const moves: LineTransform['moves'] = [];
        // 隨排版變化的量（寬度上限、錯落）也跟著換行疊加，排版切換時不跳。
        let widthCap = maxWidthOf(initialKind);
        let jitterOn = initialKind === 'crossed' ? 0 : 1;
        // 間隙：背離當前行的方向（x、y 各一份，堆疊軸上的 ±1 × 作為鄰行的權重）與作為當前行的權重，
        // 同樣按換行疊加，換行與排版切換時連續。
        let awayX = stackX(initialKind) * awayOf(index, base, initialKind);
        let awayY = (1 - stackX(initialKind)) * awayOf(index, base, initialKind);
        let hero = index === base ? 1 : 0;
        // 槽位差為 0 的換行直接跳過。
        const last = Math.min(lineCount - 1, current);
        for (let c = first; c <= last; c += 1) {
            const beforeKind = typographyAt(c - 1);
            const afterKind = typographyAt(c);
            const before = slotOf(index, c - 1, beforeKind);
            const after = slotOf(index, c, afterKind);
            const kindChanged = beforeKind !== afterKind;
            if (sameSlot(before, after) && !kindChanged) continue;
            const { phase, start } = resolveLinePhase(options.lines, c, index - c, time);
            const k = easeInOutSine(phase);
            if (kindChanged) {
                widthCap += (maxWidthOf(afterKind) - maxWidthOf(beforeKind)) * k;
                jitterOn += ((afterKind === 'crossed' ? 0 : 1) - (beforeKind === 'crossed' ? 0 : 1)) * k;
            }
            const awayBefore = awayOf(index, c - 1, beforeKind);
            const awayAfter = awayOf(index, c, afterKind);
            awayX += (stackX(afterKind) * awayAfter - stackX(beforeKind) * awayBefore) * k;
            awayY += ((1 - stackX(afterKind)) * awayAfter - (1 - stackX(beforeKind)) * awayBefore) * k;
            hero += ((index === c ? 1 : 0) - (index === c - 1 ? 1 : 0)) * k;
            // 透明度不跟位移同一條曲線：要淡出的先走（前 60%），要淡入的後到（後 60%）。
            const fade = after.alpha < before.alpha
                ? easeInOutCubic(phase / 0.6)
                : after.alpha > before.alpha ? easeInOutCubic((phase - 0.4) / 0.6) : k;
            dx += (after.dx - before.dx) * k;
            dy += (after.dy - before.dy) * k;
            scale += (after.scale - before.scale) * k;
            rotation += (after.rotation - before.rotation) * k;
            alpha += (after.alpha - before.alpha) * fade;
            orient += (after.orient - before.orient) * phase;
            wrap += (after.wrap - before.wrap) * k;
            if (phase > 0) latest = { before, after, phase, start, kind: afterKind };
            if (phase >= 1) {
                restOrient = after.orient;
                restWrap = after.wrap;
                moves.length = 0;
            } else if (phase > 0) {
                moves.push({
                    toOrient: after.orient,
                    toWrap: after.wrap,
                    phase,
                    fly: options.alwaysFly === true || afterKind === 'crossed' || before.orient !== after.orient,
                });
            }
        }
        // 太長時整體縮小，不出畫框（橫排看寬度、豎排看長度；單行 / 折行按折行程度混合）。
        const o = clamp01(orient);
        const w = clamp01(wrap);
        const [hSingle, hWrapped] = view.flow[0];
        const [vSingle, vWrapped] = view.flow[1];
        const fitH = lerp(fitScale(hSingle.along, widthCap, scale), fitScale(hWrapped.along, widthCap, scale), w);
        const fitV = lerp(fitScale(vSingle.along, columnCap, scale), fitScale(vWrapped.along, columnCap, scale), w);
        const fitted = scale * lerp(fitH, fitV, o);
        // 錯落只作用在固定槽位的鄰行上（橫排時橫向、豎排時縱向），當前行居中。
        const jitter = jitterOn * view.jitter * region.w * clamp01((1 - scale) / 0.5);
        // 固定槽位裡每一行沿自己的方向不出畫框（橫排左右、豎排上下）：鄰行排在垂直於行的方向上，挪了也壓不到
        // 當前行。縱橫交錯的鄰行是自由落點，沿行挪可能挪進當前行裡，保持原樣（和錯落一樣只作用在固定槽位上）。
        // 漂移不算在里面，照常漂。
        const baseX = region.cx + dx + jitter * (1 - orient);
        const baseY = region.cy + dy + jitter * 0.5 * orient;
        const alongH = (lerp(hSingle.inkWidth, hWrapped.inkWidth, w) / height) * fitted;
        const alongV = (lerp(vSingle.inkHeight, vWrapped.inkHeight, w) / height) * fitted;
        const x = baseX + (clampInto(baseX, alongH, band.left, band.right) - baseX) * (1 - o) * jitterOn;
        const y = baseY + (clampInto(baseY, alongV, band.top, band.bottom) - baseY) * o * jitterOn;
        // 永不停止的漂移：以這一行開始唱的時刻為零點勻速漂（唱的時候正好在槽位上），再疊一點繞行、擺動與呼吸。
        // 讓開當前行（lineClearance）：鄰行朝當前行的那一份翻成背離；當前行不越漂越遠，繞一個小圓，速度不變。
        const age = time - view.line.startTime;
        const m = view.motionPhase;
        const { x: vx, y: vy } = view.velocity;
        const orbitX = Math.sin(time * 0.52 + m) * ORBIT;
        const orbitY = Math.cos(time * 0.41 + m * 1.3) * ORBIT * 0.7;
        const held = clamp01(hero);
        const driftX = lerp(awayDrift((vx * age + orbitX) * driftScale, awayX), (heldDrift(vx, vy, age, 0) + orbitX) * driftScale, held);
        const driftY = lerp(awayDrift((vy * age + orbitY) * driftScale, awayY), (heldDrift(vx, vy, age, 1) + orbitY) * driftScale, held);
        const settledOrient = latest ? latest.after.orient : initial.orient;
        const settledWrap = latest ? latest.after.wrap : initial.wrap;
        return {
            current,
            x: (x + driftX) * height,
            y: (y + driftY) * height,
            scale: fitted * (1 + 0.025 * Math.sin(time * 0.43 + m)),
            rotation: rotation + 0.03 * Math.sin(time * 0.23 + m * 0.7),
            alpha: clamp01(alpha),
            fromOrient: latest ? latest.before.orient : settledOrient,
            toOrient: settledOrient,
            fromWrap: latest ? latest.before.wrap : settledWrap,
            toWrap: settledWrap,
            wrap: w,
            orient: o,
            phase: latest ? latest.phase : 1,
            // 縱橫交錯時每次換槽位都飛；另兩種排版只在朝向變化時飛。
            fly: latest !== null && latest.phase < 1
                && (options.alwaysFly === true || latest.kind === 'crossed' || latest.before.orient !== latest.after.orient),
            slideStart: latest ? latest.start : Number.NEGATIVE_INFINITY,
            restOrient,
            restWrap,
            moves,
        };
    };

    /**
     * 字在行內的位置（未縮放）、轉角與縮放：換槽位時沿自己的貝塞爾曲線飛過去，途中縮小、轉動、發亮
     * （flying 為飛行強度 0..1）。再加上聚合、崩解與呼吸。
     */
    const glyphLocal = (view: LineView, glyph: GlyphView, time: number, transform: LineTransform) => {
        const at = (orient: number, wrap: number) => view.flow[orient >= 0.5 ? 1 : 0][wrap >= 0.5 ? 1 : 0].points[glyph.index]!;
        // 從上一次走完的換位的終點出發，依次疊上還在進行的換位：每一次都從上一次此刻的位置起飛（或滑過去），
        // 前一次還沒飛完就換行時，字接著從它在曲線上的位置出發，不會跳回起點。
        let point = at(transform.restOrient, transform.restWrap);
        let orientation = transform.restOrient;
        let flying = 0;
        for (const move of transform.moves) {
            const target = at(move.toOrient, move.toWrap);
            if (move.fly) {
                const s = flightProgress(glyph.flight, move.phase);
                point = flightPoint(glyph.flight, point, target, s);
                orientation = lerp(orientation, move.toOrient, s);
                flying = Math.max(flying, Math.sin(Math.PI * s));
            } else {
                // 不飛的時候，單行與折行之間（鄰行變成當前行、需要折開時）字隨滑動緩動過去。
                const k = easeInOutSine(move.phase);
                point = lerpPoint(point, target, k);
                orientation = lerp(orientation, move.toOrient, k);
            }
        }
        let x = point.x;
        let y = point.y;
        let rotation = glyph.vRotation * orientation + glyph.flight.spin * flying;
        const pulse = 1 - 0.28 * flying;
        // 聚合：未唱的行從散開的位置逐漸收攏。
        const gather = smooth((time - (view.line.startTime - LEAD - GATHER_LEAD)) / GATHER);
        const scatter = (1 - gather) ** 2 * decay.strength;
        x += glyph.scatter.x * heroPx * scatter;
        y += glyph.scatter.y * heroPx * scatter;
        // 崩解：點亮一會兒之後沿各自的方向漂離、轉動。
        const amount = decayAmount(decay, glyph.timing.start, time) * glyph.drift.speed;
        x += glyph.drift.dx * heroPx * amount;
        y += glyph.drift.dy * heroPx * amount;
        rotation += glyph.drift.spin * amount * 0.18;
        // 呼吸：一直有一點輕微晃動。
        const breath = heroPx * 0.022 * Math.min(1, decay.strength + 0.3);
        x += Math.sin(time * 0.9 + glyph.phase) * breath;
        y += Math.cos(time * 1.13 + glyph.phase * 1.7) * breath;
        return { x, y, rotation, gather, flying, scale: glyph.scale * pulse };
    };

    /**
     * 這一幀要畫的行：當前行前後各 WINDOW_REACH 行，還在滑動（或徑跡還沒收攏）的換行再往前 WINDOW_REACH 行——
     * 槽位要看當前行 ±2 行的排版，更遠的行透明度都是 0。只由時刻決定。
     */
    const activeRange = (time: number) => {
        const { current } = resolveWindowCursor(options.lines, time);
        const first = firstLiveChange(time, current);
        return {
            current,
            low: Math.max(0, Math.min(current, first) - WINDOW_REACH),
            high: Math.min(lineCount - 1, Math.max(current, 0) + WINDOW_REACH),
        };
    };

    return { fontH, lineTransform, glyphLocal, activeRange };
};
