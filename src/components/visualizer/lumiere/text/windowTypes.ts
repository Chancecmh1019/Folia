// Copyright (c) 2026 chthollyphile

// src/components/visualizer/lumiere/text/windowTypes.ts
// 歌詞視窗各模組共用的型別：文字區、排版、崩解引數與每行在某一時刻的變換。

/** 文字區（高度單位，中心 + 寬高）。 */
export interface WindowRegion {
    cx: number;
    cy: number;
    w: number;
    h: number;
}

/** horizontal：橫排為主；vertical：豎排為主（右起）；crossed：當前行橫排，周圍的行自由落點、橫豎都有。 */
export type WindowTypography = 'horizontal' | 'vertical' | 'crossed';

export interface DecaySpec {
    /** 崩解強度（0 = 不崩解）。 */
    strength: number;
    /** 字點亮後多久開始漂離（秒）。 */
    delay: number;
}

export interface LineTransform {
    current: number;
    x: number;
    y: number;
    scale: number;
    rotation: number;
    alpha: number;
    /** 槽位切換的起止朝向、起止折行與滑動的線性進度；fly 為這一次切換字要不要沿曲線飛。 */
    fromOrient: number;
    toOrient: number;
    fromWrap: number;
    toWrap: number;
    /** 當前的折行程度（0..1，緩動過的）：不飛的時候字在單行與折行的位置之間滑。 */
    wrap: number;
    /** 當前的朝向（0 橫 .. 1 豎，隨滑動線性變化）：當前行的保護框按它混合橫豎兩種墨跡框。 */
    orient: number;
    phase: number;
    fly: boolean;
    /** 字的朝向與字心的起點（上一次已經走完的換位的終點）與此後還在進行的換位（按先後）。 */
    restOrient: number;
    restWrap: number;
    moves: Array<{ toOrient: number; toWrap: number; phase: number; fly: boolean }>;
    /** 這一次滑動開始的時刻（沒有滑動時為 −∞）。 */
    slideStart: number;
}
