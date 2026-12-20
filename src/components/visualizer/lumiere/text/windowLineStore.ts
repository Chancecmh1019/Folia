// Copyright (c) 2026 chthollyphile
import type { Container } from 'pixi.js';
import { createRng, createRngAt } from '../lumiereRandom';
import type { Rgb } from '../color';
import { keywordTints } from './keywordColors';
import { buildLineMetas, buildLineView, type LineView } from './windowLines';
import { DRIFT_SPEED } from './windowTiming';
import { freePlacements } from './windowSlots';
import type { LyricWindowOptions } from './lyricWindow';
import type { TextMeasurer } from './lineWrap';
import type { WordColorMatcher } from '../../wordColoring';

// src/components/visualizer/lumiere/text/windowLineStore.ts
// 歌詞窗口裡按需建置的行：建（按行號插進各層）、藏、釋放、往後預建，以及關鍵字在當前光色下的著色。
// 建置結果只由（行、種子）決定，與建置順序無關。
type PixiModule = typeof import('pixi.js');

/** 按需建置：當前行前後各畫幾行、往後預先建幾行、離開視窗多遠才釋放。 */
const PREBUILD = 2;
const KEEP_MARGIN = 2;

export interface WindowLineStoreDeps {
    pixi: PixiModule;
    options: LyricWindowOptions;
    lineCount: number;
    measurer: TextMeasurer;
    limits: { horizontal: number; vertical: number };
    keywords: readonly WordColorMatcher[] | undefined;
    nextAlpha: number;
    /** 各層：字、光暈、閃點、光斑；每個已建置的行在每層各有一個子節點，按行號排。 */
    glyphLayer: Container;
    halos: Container;
    stars: Container;
    spots: Container;
}

export type WindowLineStore = ReturnType<typeof createWindowLineStore>;

/** 歌詞視窗的行儲存庫：metas 每行都有，LineView 按需建置、離開視窗後釋放。 */
export const createWindowLineStore = ({
    pixi, options, lineCount, measurer, limits, keywords: KEYWORDS, nextAlpha, glyphLayer, halos, stars, spots,
}: WindowLineStoreDeps) => {
    const { region, heroPx, sprites } = options;
    const spacing = options.letterSpacing ?? 0;
    const metas = buildLineMetas(options.lines);
    /** 已建置的行（沒建的是 null）與它們的行號（升序）：各層裡的子節點按行號排，畫的先後與建置順序無關。 */
    const views: Array<LineView | null> = new Array<LineView | null>(lineCount).fill(null);
    const built: number[] = [];
    const buildContext = {
        pixi,
        font: options.font,
        weight: options.weight,
        resolution: options.resolution,
        heroPx,
        spacing,
        seed: options.seed,
        sprites,
        measurer,
        limits,
        keywords: KEYWORDS,
        driftSpeed: DRIFT_SPEED,
        placementsOf: (lineIndex: number) => freePlacements(createRng(`${options.seed}:placements:${lineIndex}`), region, nextAlpha),
    };
    let tintedFor: Rgb | null = null;
    /** 把 child 插到 parent 裡行號 lineIndex 該在的位置（parent 裡每個已建置的行各有一個子節點）。 */
    const insertByLine = (parent: Container, child: Container, position: number) => {
        if (position >= parent.children.length) parent.addChild(child);
        else parent.addChildAt(child, position);
    };
    /** 建置第 index 行：隨機流跳到這一行的起點，結果與從第一行起順序建置時一樣。 */
    const buildLine = (index: number): LineView => {
        const meta = metas[index]!;
        const lineView = buildLineView(buildContext, index, meta, createRngAt(`${options.seed}:window`, meta.randomOffset));
        let position = 0;
        while (position < built.length && built[position]! < index) position += 1;
        built.splice(position, 0, index);
        insertByLine(glyphLayer, lineView.holder, position);
        insertByLine(halos, lineView.haloLayer, position);
        insertByLine(stars, lineView.starLayer, position);
        insertByLine(spots, lineView.spot, position);
        if (tintedFor) for (const glyph of lineView.keywordGlyphs) glyph.tints = keywordTints(tintedFor, glyph.keyword!);
        views[index] = lineView;
        return lineView;
    };
    const releaseLine = (index: number) => {
        const lineView = views[index];
        if (!lineView) return;
        views[index] = null;
        built.splice(built.indexOf(index), 1);
        for (const item of [lineView.holder, lineView.haloLayer, lineView.starLayer, lineView.spot]) {
            item.parent?.removeChild(item);
            item.destroy({ children: true });
        }
        lineView.layout.destroy();
    };
    const lineOf = (index: number): LineView => views[index] ?? buildLine(index);

    /** 關鍵字在當前光色下的顏色：光色不變時（通常整個單元都不變）只算一次；之後新建的行在建置時按它上色。 */
    const refreshKeywordTints = (litColor: Rgb) => {
        if (tintedFor && tintedFor[0] === litColor[0] && tintedFor[1] === litColor[1] && tintedFor[2] === litColor[2]) return;
        tintedFor = [litColor[0], litColor[1], litColor[2]];
        for (const index of built) {
            for (const glyph of views[index]!.keywordGlyphs) glyph.tints = keywordTints(litColor, glyph.keyword!);
        }
    };

    /** 視窗外的行藏起來，離得更遠的釋放（留一點餘量，來回拖動進度時不反覆重建）。 */
    const syncBuilt = (low: number, high: number) => {
        for (let k = built.length - 1; k >= 0; k -= 1) {
            const index = built[k]!;
            if (index >= low && index <= high) continue;
            if (index < low - KEEP_MARGIN || index > high + KEEP_MARGIN) {
                releaseLine(index);
                continue;
            }
            const lineView = views[index]!;
            lineView.holder.visible = false;
            lineView.haloLayer.visible = false;
            lineView.starLayer.visible = false;
            lineView.spot.visible = false;
        }
    };
    /** 往後預先建幾行（每幀最多一行），當前行換過去時不用當場建置。 */
    const prebuild = (high: number) => {
        for (let index = high + 1; index <= Math.min(lineCount - 1, high + PREBUILD); index += 1) {
            if (views[index]) continue;
            buildLine(index);
            const lineView = views[index]!;
            lineView.holder.visible = false;
            lineView.haloLayer.visible = false;
            lineView.starLayer.visible = false;
            lineView.spot.visible = false;
            return;
        }
    };

    return {
        metas,
        lineOf,
        /** 已建置的第 index 行（沒建的是 null）。 */
        viewAt: (index: number) => views[index],
        refreshKeywordTints,
        syncBuilt,
        prebuild,
        /** 釋放全部已建置的行。 */
        releaseAll: () => {
            for (let k = built.length - 1; k >= 0; k -= 1) releaseLine(built[k]!);
        },
    };
};
