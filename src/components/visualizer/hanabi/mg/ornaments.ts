// Copyright (c) 2026 chthollyphile
import type { CreateOrnament, OrnamentKind } from '../types';
import { createKit, type OrnamentBuilder } from './ornamentKit';
import { dotsLineOrnament, underlineOrnament, waveOrnament, zigzagOrnament } from './ornamentLines';
import {
    chevronsOrnament, confettiOrnament, crossOrnament, glintsOrnament, petalsOrnament, shardsOrnament, sparkleOrnament, streaksOrnament,
} from './ornamentParticles';
import {
    bracketsOrnament, dashCircleOrnament, halftoneOrnament, orbitOrnament, raysOrnament, ringOrnament, spokesOrnament, squaresOrnament, stampOrnament,
} from './ornamentShapes';

// src/components/visualizer/hanabi/mg/ornaments.ts
// MG 裝飾件入口：按 OrnamentKind 選實現，統一處理可見時間窗（入場前、退場後整件隱藏、不更新）。
// 座標與文字檢視的本地座標一致；placement = 'screen' 時假設文字區中心大致在畫面中心（多鋪 10% 兜住偏移）。

export const ORNAMENT_BUILDERS: Record<OrnamentKind, OrnamentBuilder> = {
    ring: ringOrnament,
    spokes: spokesOrnament,
    sparkle: sparkleOrnament,
    orbit: orbitOrnament,
    chevrons: chevronsOrnament,
    brackets: bracketsOrnament,
    cross: crossOrnament,
    zigzag: zigzagOrnament,
    wave: waveOrnament,
    halftone: halftoneOrnament,
    confetti: confettiOrnament,
    shards: shardsOrnament,
    'dash-circle': dashCircleOrnament,
    squares: squaresOrnament,
    streaks: streaksOrnament,
    petals: petalsOrnament,
    stamp: stampOrnament,
    rays: raysOrnament,
    underline: underlineOrnament,
    'dots-line': dotsLineOrnament,
    glints: glintsOrnament,
};

export const createOrnament: CreateOrnament = (spec, context) => {
    const kit = createKit(spec, context);
    const empty = context.amount <= 0;
    const draw = empty ? null : ORNAMENT_BUILDERS[spec.kind](kit);
    // 跟字觸發的件可能比 enterAt + delay 更早（delay 為負）或更晚開始：以兩者中較早的為視窗起點。
    const firstSung = kit.glyphs.reduce((min, glyph) => Math.min(min, glyph.sungAt), Number.POSITIVE_INFINITY);
    const from = Math.min(kit.start, firstSung) - 0.05;
    const update = (time: number) => {
        const visible = draw !== null && time >= from && time <= kit.end;
        kit.view.visible = visible;
        if (visible) draw!(time);
    };
    return {
        view: kit.view,
        update,
        destroy: () => kit.view.destroy({ children: true, context: true }),
    };
};
