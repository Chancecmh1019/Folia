// Copyright (c) 2026 chthollyphile
import type { Container } from 'pixi.js';
import type { Line } from '../../../../types';
import { compressLight, lightAt, type ResolvedBeam } from '../light/rig';
import type { LightSprites } from '../light/sprites';
import { hexOf, mixRgb, WHITE, type Rgb } from '../color';
import { createTextMeasurer, frameBand } from './lineWrap';
import { flashEnvelope } from './reveal';
import { MAX_WORD_SCALE } from './wordStyle';
import { keywordColorsOf, lineTimingOf, type LineView, type Point } from './windowLines';
import type { WordColorMatcher } from '../../wordColoring';
import { KEYWORD_HALO_GAIN } from './keywordColors';
import type { DecaySpec, LineTransform, WindowRegion, WindowTypography } from './windowTypes';
import {
    clamp01,
    decayAmount,
    DISSOLVE_FROM,
    DISSOLVE_SPAN,
    lerp,
    lerpPoint,
    LIGHT_UP,
    resolveSpotX,
    SLIDE,
    smooth,
    TRACK_SAMPLES,
    TRACK_TIME,
} from './windowTiming';
import { createWindowLineStore } from './windowLineStore';
import { createWindowGeometry, toWorld } from './windowGeometry';
import { createWindowProtection } from './windowProtection';

// src/components/visualizer/lumiere/text/lyricWindow.ts
// 區域性平鋪視窗：只排當前行附近的幾行（fume 的錯落版式，但不是整首歌）。未來行是未點亮的刻字，
// 過去行是餘光，當前行最大。當前行換到下一行時，各行換到新的槽位，最老的一行淡出進煙裡。
//
// 縱橫：每個字同時有橫排位置與豎排位置（各有單行與折成兩行 / 兩列兩種，見 lineWrap）。三種排版：橫排為主、豎排為主、縱橫交錯。縱橫交錯時中心是
// 當前行的橫排，周圍的行按種子各有落點（上一行在上半圈、下一行在下半圈，角度與遠近隨機，橫豎都可能、
// 還會傾斜）。換槽位時每個字沿自己的貝塞爾曲線飛過去（朝向不變也會甩出去再繞回來），身後拖一條細徑跡：
// 徑跡記錄的是字在畫面上真正走過的路（疊加了行本身的移動、轉動與縮放），像雲室裡的粒子。字號按分詞有差異。
//
// 崩解：字點亮一會兒之後開始沿各自的方向（多數向上）漂離排版位置並轉動，越往後越快；
// 還沒唱到的行反過來，字從散開的位置逐漸聚攏。所有字都有一點呼吸般的晃動。
//
// 間隙（lineClearance）：鄰行的漂移不朝當前行走，當前行只在槽位附近繞小圈；非當前行的字落進當前行的
// 墨跡框（外擴一點）時壓暗，當前行始終清楚。
//
// 按需建置（windowLines）：只有當前行附近幾行（還在滑動的行往前再多三行、往後三行）有字形紋理、排版與精靈，
// 往後預先建兩行（每幀最多一行），離開後釋放；整首歌一個單元時建置也只花幾行的錢。
//
// 點亮：每個字的亮度 = 點亮進度 × (底光 + 該字位置的光場強度)，唱到的一瞬有四芒閃點，受光強的字
// 下面墊一層柔光暈——這就是參考圖裡化學式被光柱照到的部分局部發光。全部是 t 的純函式。
//
// 拆分：時間與緩動 windowTiming、槽位 windowSlots、按需建置的行 windowLineStore、幾何（槽位、行變換、字位置）
// windowGeometry、當前行保護框 windowProtection；這裡只裝配各層、畫徑跡與每幀的字。
type PixiModule = typeof import('pixi.js');

export type { DecaySpec, WindowRegion, WindowTypography } from './windowTypes';
export { decayAmount, flightPoint, flightProgress, resolveLinePhase, resolveSpotX, resolveWindowCursor } from './windowTiming';
export { freePlacements } from './windowSlots';

export interface LyricWindowOptions {
    width: number;
    height: number;
    lines: Line[];
    font: string;
    weight: number;
    resolution: number;
    region: WindowRegion;
    /** 當前行的字號（邏輯畫素）。 */
    heroPx: number;
    /** 當前行之外顯示幾行：1 = 上一行，2 = 上一行 + 下一行。 */
    neighbors: 1 | 2;
    /** 預設排版。 */
    typography: WindowTypography;
    /**
     * 逐鏡頭的排版：第 lineIndex 行成為當前行時用哪種排版（它所在鏡頭的排版）。不給則全都用 typography。
     * 每次換行的起點槽位用上一次換行的排版，所以排版切換處也連續，字沿曲線飛過去。
     */
    typographyOf?: (lineIndex: number) => WindowTypography;
    decay: DecaySpec;
    /** 每次換槽位都讓字沿曲線飛、拖出徑跡（不給則只有縱橫交錯或朝向變化時才飛）。 */
    alwaysFly?: boolean;
    /** 漂移與繞行的倍率（片尾卡用 0：字停在原位，只留呼吸）。預設 1。 */
    drift?: number;
    seed: string;
    sprites: LightSprites;
    letterSpacing?: number;
    /** 關鍵字著色的匹配器（主題 wordColors，prepareLumiereKeywords）；不給或為空則不著色。 */
    keywords?: readonly WordColorMatcher[];
}

export interface LyricWindowFrame {
    time: number;
    beams: readonly ResolvedBeam[];
    litColor: Rgb;
    unlitColor: Rgb;
    unlitAlpha: number;
    /** 整體亮度（進退場）。 */
    intensity: number;
    /** 隱藏全部徑跡，不改變字的飛行路徑；不給時保持原有效果。 */
    hideTrails?: boolean;
}

export type { GlyphFlight } from './windowLines';

export interface GlyphAnchor {
    x: number;
    y: number;
    fontPx: number;
}

export interface LyricWindow {
    view: Container;
    /** 徑跡、光暈、字、閃點幾層；bloom 掛在 view 上。 */
    update: (frame: LyricWindowFrame) => void;
    /** 每行可見字（非空白）的點亮時刻，給爆閃選引爆的字。 */
    glyphTimes: (lineIndex: number) => Array<{ glyphIndex: number; start: number }>;
    /** 某個字在時刻 time 的位置（邏輯畫素，含崩解偏移）與字號。 */
    glyphAnchor: (lineIndex: number, glyphIndex: number, time: number) => GlyphAnchor;
    /** 某一行在時刻 time 的中心（邏輯畫素）、整行縮放與透明度（除錯與連貫性檢查用）。 */
    lineAnchor: (lineIndex: number, time: number) => { x: number; y: number; scale: number; alpha: number };
    /** 某個字的關鍵字色（不是關鍵字為 null），給十字爆閃取色。 */
    glyphKeyword: (lineIndex: number, glyphIndex: number) => Rgb | null;
    destroy: () => void;
}

export const createLyricWindow = (pixi: PixiModule, options: LyricWindowOptions): LyricWindow => {
    const { height, heroPx, decay } = options;
    const view = new pixi.Container();
    const trackLayer = new pixi.Graphics();
    const halos = new pixi.Container();
    const glyphLayer = new pixi.Container();
    const stars = new pixi.Container();
    const spots = new pixi.Container();
    // 徑跡層幾乎每幀重畫。Pixi 8 裡重畫過的 Graphics 會讓它所在的渲染組把繪製指令整組重排，原來就是整個舞臺；
    // 給它一個自己的渲染組，重排的只有這一層。畫的先後不變（還在 spots 與 halos 之間）。
    const trackHolder = new pixi.Container({ isRenderGroup: true });
    trackHolder.addChild(trackLayer);
    view.addChild(spots, trackHolder, halos, glyphLayer, stars);
    const lineCount = options.lines.length;
    const nextAlpha = options.neighbors >= 2 ? 0.95 : 0;
    // 長度上限：橫排用畫框內的整個寬度（縱橫交錯留一成給四周的行），豎排用畫框內的整個高度（避開底部字幕）。
    // 文字區只決定中心，不再限制行長。
    const band = frameBand(options.width, height);
    const columnCap = (band.bottom - band.top) * height;
    const maxWidthOf = (kind: WindowTypography) => (band.right - band.left) * height * (kind === 'crossed' ? 0.9 : 1);
    const measurer = createTextMeasurer(options.font, options.weight, options.letterSpacing ?? 0);
    const KEYWORDS = options.keywords && options.keywords.length > 0 ? options.keywords : undefined;

    const lines = createWindowLineStore({
        pixi,
        options,
        lineCount,
        measurer,
        limits: { horizontal: maxWidthOf('horizontal'), vertical: columnCap },
        keywords: KEYWORDS,
        nextAlpha,
        glyphLayer,
        halos,
        stars,
        spots,
    });
    const { metas, lineOf } = lines;
    const geometry = createWindowGeometry({ options, lineCount, band, columnCap, maxWidthOf, nextAlpha, lineOf });
    const { lineTransform, glyphLocal, activeRange } = geometry;
    const protection = createWindowProtection({ lines: options.lines, heroPx, lineOf });
    const frameTransforms: LineTransform[] = new Array<LineTransform>(lineCount);

    /**
     * 徑跡：字在畫面上過去 TRACK_TIME 秒裡真正走過的路（疊加了行本身的移動、轉動與縮放），加一點
     * 垂直方向的抖動，像雲室裡的粒子徑跡；字到位後尾端追上來，徑跡收攏消失。只畫這一次滑動開始之後的部分。
     */
    let tracksDrawn = false;
    const drawTracks = (index: number, view: LineView, time: number, transform: LineTransform, alpha: number, color: number) => {
        if (alpha <= 0.003 || !Number.isFinite(transform.slideStart)) return;
        if (time > transform.slideStart + SLIDE + TRACK_TIME) return;
        const from = Math.max(transform.slideStart, time - TRACK_TIME);
        if (time - from < 1e-3) return;
        const samples = Array.from({ length: TRACK_SAMPLES + 1 }, (_, i) => from + ((time - from) * i) / TRACK_SAMPLES);
        const transforms = samples.map(sample => lineTransform(index, sample));
        if (!transforms.some(sample => sample.fly)) return;
        const width = 1.2;
        tracksDrawn = true;
        view.glyphs.forEach(glyph => {
            if (glyph.blank) return;
            let length = 0;
            let previous: Point | null = null;
            let fontPx = heroPx;
            let flying = 0;
            samples.forEach((sample, i) => {
                const local = glyphLocal(view, glyph, sample, transforms[i]!);
                const world = toWorld(transforms[i]!, local);
                fontPx = heroPx * transforms[i]!.scale * local.scale;
                flying = local.flying;
                const wobble = Math.sin(i * 0.9 + glyph.flight.wobble + sample * 6) * heroPx * 0.02;
                const x = world.x + wobble;
                const y = world.y - wobble * 0.6;
                if (previous) {
                    length += Math.hypot(x - previous.x, y - previous.y);
                    trackLayer.lineTo(x, y);
                } else {
                    trackLayer.moveTo(x, y);
                }
                previous = { x, y };
            });
            // 徑跡越長（字飛得越快）越亮；幾乎不動的字不留徑跡。字頭落在當前行的保護框裡時，整條徑跡跟字一起壓暗
            // （與字身同一條規則，飛行途中不壓）。
            const strength = Math.min(1, length / (heroPx * 3));
            const head = previous as Point | null;
            const shield = head ? protection.shield(index, head.x, head.y, fontPx / 2, flying) : 1;
            // 幾乎不動的字不留徑跡：路徑直接丟掉，不讓一條看不見的線也去三角化。
            if (strength > 0.05) trackLayer.stroke({ width, color, alpha: alpha * 0.55 * strength * shield, cap: 'round', join: 'round' });
            else trackLayer.beginPath();
        });
    };

    const update = (frame: LyricWindowFrame) => {
        const { time, beams, litColor, unlitColor, unlitAlpha, intensity } = frame;
        trackLayer.visible = frame.hideTrails !== true;
        // 徑跡只在行滑動時有；空著的層不再每幀 clear（clear 一個空 Graphics 也會讓它重新合批）。
        if (tracksDrawn) {
            trackLayer.clear();
            tracksDrawn = false;
        }
        if (KEYWORDS) lines.refreshKeywordTints(litColor);
        const litHex = hexOf(litColor);
        const starHex = hexOf(mixRgb(litColor, WHITE, 0.5));
        const { low, high, current: cursor } = activeRange(time);
        lines.syncBuilt(low, high);
        for (let index = low; index <= high; index += 1) frameTransforms[index] = lineTransform(index, time);
        protection.build(time, cursor, low, frameTransforms);

        for (let index = low; index <= high; index += 1) {
            const view = lines.viewAt(index)!;
            const transform = frameTransforms[index]!;
            const { current, scale } = transform;
            const lineAlpha = transform.alpha * intensity;
            const visible = lineAlpha > 0.003;
            view.holder.visible = visible;
            view.haloLayer.visible = visible;
            view.starLayer.visible = visible;
            view.holder.position.set(transform.x, transform.y);
            view.holder.scale.set(scale);
            view.holder.rotation = transform.rotation;
            const passed = index < current || (index === current && time > view.line.endTime);
            const passedAge = passed ? time - view.line.endTime : 0;
            const passedDim = passed ? lerp(1, 0.75, clamp01(passedAge / 2.5)) : 1;
            const lineFontPx = heroPx * scale;
            if (trackLayer.visible) drawTracks(index, view, time, transform, lineAlpha * passedDim, litHex);

            for (const glyph of view.glyphs) {
                if (glyph.blank) continue;
                if (!visible) {
                    glyph.glyph.visible = false;
                    glyph.halo.visible = false;
                    glyph.star.visible = false;
                    continue;
                }
                const local = glyphLocal(view, glyph, time, transform);
                glyph.glyph.position.set(local.x, local.y);
                glyph.glyph.rotation = local.rotation;
                glyph.glyph.scale.set(local.scale / MAX_WORD_SCALE);
                // 這個字實際的字號（光暈、閃點按它定大小）。
                const fontPx = lineFontPx * local.scale;
                const { x: gx, y: gy } = toWorld(transform, local);
                const lit = smooth((time - glyph.timing.start) / Math.max(glyph.timing.end - glyph.timing.start, LIGHT_UP));
                const flash = flashEnvelope(glyph.timing, time, 0.45);
                const illumination = compressLight(lightAt(beams, gx / height, gy / height));
                // 閃點主要由星形小亮點表現，字身只略微提亮：字身一旦接近白色，文字組的強 bloom 會把筆畫糊在一起。
                const heat = clamp01(illumination * 1.3 + flash * 0.2);
                // 崩解得越遠越淡，像散進煙裡。
                const dissolve = 1 - clamp01((decayAmount(decay, glyph.timing.start, time) * glyph.drift.speed - DISSOLVE_FROM) / DISSOLVE_SPAN);
                // 落進當前行的保護框就壓暗（字身、光暈、閃點一起），當前行始終清楚。飛行途中的字一閃而過、本來就在發亮，
                // 不壓（按飛行強度漸變）：否則它們高速穿過框邊時透明度會一幀一幀地陡變。
                const shield = protection.shield(index, gx, gy, fontPx / 2, local.flying);
                const glyphAlpha = lineAlpha * passedDim * dissolve * (0.35 + 0.65 * local.gather) * shield;

                glyph.glyph.visible = true;
                // 沒唱到的字也會被光柱照出來（冷色、半亮），唱到之後才是暖金色並帶輝光；飛行中的字像帶電粒子一樣發亮。
                const revealed = Math.min(1, unlitAlpha + illumination * 0.45 + local.flying * 0.4);
                glyph.glyph.alpha = glyphAlpha * (revealed * (1 - lit) + lit * Math.min(1, 0.55 + 0.4 * heat + 0.3 * local.flying));
                // 關鍵字：點亮後的字身、光暈、閃點換成關鍵字光色（未唱時仍是冷色）。
                const tints = glyph.tints;
                const hot = mixRgb(tints ? tints.glyph : litColor, WHITE, clamp01(0.08 * illumination + 0.1 * flash + 0.25 * local.flying));
                const cold = mixRgb(unlitColor, litColor, illumination * 0.35);
                glyph.glyph.tint = hexOf(mixRgb(cold, hot, lit));

                // bloom 已經很強，光暈與閃點只做「區域性更亮」的那一點，不能疊成一團白。
                const haloAlpha = glyphAlpha * lit * (0.03 + 0.14 * illumination + 0.08 * flash) * (tints ? KEYWORD_HALO_GAIN : 1);
                // 光暈與閃點在一行裡此起彼伏地亮滅。用 visible 藏的話，每亮滅一次 Pixi 都要把整個渲染組的繪製指令重排一遍；
                // 所以行可見時它們一直留在繪製指令裡，不亮的縮成零大小：零面積的四邊形不出任何畫素，畫面與藏起來一樣。
                glyph.halo.visible = true;
                if (haloAlpha > 0.003) {
                    glyph.halo.position.set(gx, gy);
                    const size = fontPx * (2.2 + 0.8 * illumination);
                    glyph.halo.width = size;
                    glyph.halo.height = size * 0.9;
                    glyph.halo.alpha = haloAlpha;
                    glyph.halo.tint = tints ? tints.halo : litHex;
                } else {
                    glyph.halo.scale.set(0);
                }

                const starAlpha = lineAlpha * flash * 0.55 * shield;
                glyph.star.visible = true;
                if (starAlpha > 0.003) {
                    // 亮點避開筆畫中心，按種子上下錯落；閃的過程中略微轉動。
                    const star = glyph.starShape;
                    glyph.star.position.set(gx + fontPx * star.dx, gy + fontPx * star.dy);
                    glyph.star.rotation = star.rotation * (1 + (1 - flash) * 0.6);
                    const size = fontPx * star.size * (0.8 + 0.5 * flash);
                    glyph.star.width = size;
                    glyph.star.height = size;
                    glyph.star.alpha = starAlpha;
                    glyph.star.tint = tints ? tints.star : starHex;
                } else {
                    glyph.star.scale.set(0);
                }
            }

            // 追字光斑：沿行內連續移動，並對過去 SPOT_WINDOW 秒的位置取平均（仍只由 t 決定），
            // 字與字之間的停頓、快慢變化都被抹平；唱前 0.3s 淡入，唱完 0.6s 淡出。
            const spotAlpha = visible
                ? lineAlpha * smooth((time - view.singStart + 0.3) / 0.3) * (1 - smooth((time - view.singEnd) / 0.6))
                : 0;
            view.spot.visible = spotAlpha > 0.003;
            if (view.spot.visible) {
                // 光斑沿行心線（橫排）或列心線（豎排）按閱讀順序走：折行時走完一行（一列）跳到下一行（下一列）的開頭，
                // 兩個座標用同一套插值，跳的那一下也被時間平均抹平。
                const vertical = transform.toOrient >= 0.5;
                const spotOf = (wrap: 0 | 1): Point => {
                    const path = view.flow[vertical ? 1 : 0][wrap].spots;
                    return {
                        x: resolveSpotX(view.glyphs.map(glyph => ({ timing: glyph.timing, center: path[glyph.index]!.x })), time),
                        y: resolveSpotX(view.glyphs.map(glyph => ({ timing: glyph.timing, center: path[glyph.index]!.y })), time),
                    };
                };
                const local = transform.wrap <= 0 ? spotOf(0) : transform.wrap >= 1 ? spotOf(1) : lerpPoint(spotOf(0), spotOf(1), transform.wrap);
                const position = toWorld(transform, local);
                const size = lineFontPx * 5;
                view.spot.position.set(position.x, position.y);
                view.spot.rotation = transform.rotation;
                view.spot.width = size * (vertical ? 1 : 1.6);
                view.spot.height = size * (vertical ? 1.6 : 1);
                view.spot.alpha = 0.07 * spotAlpha;
                view.spot.tint = litHex;
            }
        }
        lines.prebuild(high);
    };

    return {
        view,
        update,
        glyphTimes: lineIndex => {
            const meta = metas[lineIndex];
            if (!meta) return [];
            return meta.graphemes.flatMap((char, glyphIndex) => (
                char.trim().length === 0 ? [] : [{ glyphIndex, start: (lineTimingOf(meta).timings[glyphIndex] ?? { start: meta.line.startTime }).start }]
            ));
        },
        glyphAnchor: (lineIndex, glyphIndex, time) => {
            const transform = lineTransform(lineIndex, time);
            const view = lineOf(lineIndex);
            const local = glyphLocal(view, view.glyphs[glyphIndex]!, time, transform);
            const world = toWorld(transform, local);
            return { x: world.x, y: world.y, fontPx: heroPx * transform.scale * local.scale };
        },
        lineAnchor: (lineIndex, time) => {
            const transform = lineTransform(lineIndex, time);
            return { x: transform.x, y: transform.y, scale: transform.scale, alpha: transform.alpha };
        },
        glyphKeyword: (lineIndex, glyphIndex) => {
            const meta = metas[lineIndex];
            if (!meta || (meta.graphemes[glyphIndex] ?? '').trim().length === 0) return null;
            return keywordColorsOf(meta, KEYWORDS)?.[glyphIndex] ?? null;
        },
        destroy: () => {
            lines.releaseAll();
            // trackLayer 是自建 context 的 Graphics，帶 context: true 才會連 GPU 批資料一起放掉（見 lineArt 的 destroy）。
            view.destroy({ children: true, context: true });
        },
    };
};