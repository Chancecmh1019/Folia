// Copyright (c) 2026 chthollyphile
import type { Container, Texture } from 'pixi.js';
import type { LyricRenderOverride } from '../../../types';
import type { Line, Theme } from '../../../types';
import type { Mood } from './hanabiKernel';

// src/components/visualizer/hanabi/types.ts
// 花火（hanabi）風格包的共享型別：預設（鏡頭風格）profile、文字引擎與 MG 部件庫的介面、tuning。
// 三塊程式碼只通過這裡的型別對接：text/（文字 + 字底色塊 + 逐字動畫）、mg/（煙花、MG 裝飾件、環境粒子、升空尾跡）、
// scene.ts（把它們按鏡頭組裝，整個單元持續上升）。設計見 docs/HANABI.md。

export const HANABI_PACK_ID = 'hanabi';

export type PixiModule = typeof import('pixi.js');

// ─── 顏色 ──────────────────────────────────────────────────────────────

/** 一個鏡頭用的調色盤（Pixi 的 0xRRGGBB）。由 color.ts 按主題 / tuning 與預設的 paletteRole 解出。 */
export interface HanabiPalette {
    /** 色塊上的字色。 */
    ink: number;
    /** 反差色：描邊、沒有色塊時的字色、紙白。 */
    paper: number;
    /** 字底色塊（按順序迴圈取；2–3 個）。 */
    blocks: number[];
    /** 煙花與火花（3–5 個）。 */
    sparks: number[];
    /** MG 裝飾件的主色。 */
    accent: number;
    /** 光暈 / 輝光。 */
    glow: number;
}

// ─── 文字 ──────────────────────────────────────────────────────────────

/** 行在文字區裡的擺法。 */
export type TextLayout =
    | 'center'          // 居中一行（長了折成兩行）
    | 'left'            // 左對齊、行首壓在文字區左緣
    | 'right'           // 右對齊
    | 'stagger'         // 按詞錯落成 2–3 行，左右交替縮排（日式 PV 常見的階梯排）
    | 'diagonal'        // 整行沿對角線傾斜排布，逐字遞增偏移
    | 'scatter'         // 詞塊大小不一、散落在文字區裡（不重疊）
    | 'vertical'        // 豎排（從右到左換列）
    | 'vertical-split'  // 豎排，詞塊左右兩列交錯
    | 'arc';            // 沿向上拱起的弧線排（像煙花的弧頂）

/** 字底色塊。色塊屬於文字引擎，隨字一起入場、退場。 */
export type BlockStyle =
    | 'none'
    | 'tile'      // 每個字一塊方形色塊（交替兩色）
    | 'band'      // 整行一條色帶（帯），從一端拉出
    | 'slant'     // 平行四邊形斜塊，逐詞
    | 'double'    // 色塊 + 錯位的第二層影子色塊
    | 'pill'      // 圓角膠囊，逐詞
    | 'split'     // 上下兩半不同色的色塊，逐詞
    | 'ticket'    // 票據形：兩端有半圓缺口的色塊
    | 'marker'    // 熒光筆：字下半部一道粗筆觸，逐字掃過
    | 'outline'   // 只描邊的框，框線逐段畫出
    | 'circle'    // 每個字一個圓底（丸抜き）
    | 'stair';    // 逐字高低錯落的階梯色塊

/** 入場動畫（逐字，按 stagger 依次開始）。 */
export type EnterFx =
    | 'pop'       // 從 0 縮放彈出（過沖）
    | 'drop'      // 從上方落下、落地回彈
    | 'rise'      // 從下方升起、帶縱向拉伸，到位時壓扁回彈（上升感的預設）
    | 'spin'      // 旋轉 + 縮放進入
    | 'wipe'      // 遮罩從一側擦出
    | 'type'      // 打字機：逐字出現，行尾有閃爍游標
    | 'scramble'  // 先是亂碼字元快速翻動，再定格成原字
    | 'stretch'   // 橫向拉長到 3 倍再收回
    | 'elastic'   // 彈簧：從偏移處彈性回到原位
    | 'split'     // 字從左右（或上下）兩半拼合
    | 'spiral'    // 從遠處沿螺線旋入
    | 'flip'      // 繞縱軸翻牌（scaleX 過 0）
    | 'glitch'    // 橫向錯位 + RGB 分色抖動後穩定
    | 'stamp'     // 從 2.5 倍大砸下、落定時整行震動
    | 'wave'      // 波浪：逐字上下起伏著進入
    | 'zoom'      // 從鏡頭前（大、模糊）拉到原位
    | 'burst';    // 從行中心的一點炸開飛到各自位置（像煙花開花）

/** 被唱到時的強調。 */
export type SingFx = 'none' | 'bounce' | 'flash' | 'swell' | 'shake' | 'jump' | 'glow' | 'underline' | 'color';

/** 退場。 */
export type ExitFx =
    | 'ascend'    // 逐字向上飛走並淡出（配合整體上升，預設）
    | 'scatter'   // 向四周散開、旋轉、縮小
    | 'shrink'    // 縮成點
    | 'slide'     // 整行沿排版方向滑出
    | 'dissolve'  // 碎成火花：字淡出的同時由 MG 在字心放小火花（scene 負責放）
    | 'fall'      // 像柳火一樣垂落淡出
    | 'blink';    // 閃爍幾下後消失

export interface TextSpec {
    layout: TextLayout;
    /** 主字號（佔畫面短邊的比例，0.06–0.2）。 */
    heroSize: number;
    /** 詞之間字號的起伏（0 = 一樣大，1 = 強調詞最多放大 1.8 倍）。 */
    emphasis: number;
    /** 整組文字的傾斜（弧度）。 */
    tilt: number;
    block: BlockStyle;
    enter: EnterFx;
    sing: SingFx;
    exit: ExitFx;
    /** 逐字入場的間隔（秒）。 */
    stagger: number;
    /** 字加描邊（paper 色）。 */
    outline: boolean;
    /** 字後面錯位的實色投影（日式 PV 的硬陰影）。 */
    hardShadow: boolean;
}

/** 文字引擎的建置引數。座標：文字檢視的原點 = 文字區中心；scene 把檢視放到世界裡的位置。 */
export interface HanabiTextOptions {
    pixi: PixiModule;
    width: number;
    height: number;
    resolution: number;
    theme: Theme;
    /** 一行歌詞（逐字時間在 words 裡）。 */
    line: Line;
    /** 文字區的寬高（畫素）。 */
    regionWidth: number;
    regionHeight: number;
    spec: TextSpec;
    palette: HanabiPalette;
    seed: string;
    /** 入場動畫開始的時刻；最後一個字入場完成不晚於該行第一個字被唱到。 */
    enterAt: number;
    /** 退場動畫開始的時刻與時長。 */
    exitAt: number;
    exitDuration: number;
    /** 動作幅度倍率（tuning.textMotion）。 */
    motion: number;
    /** 色塊不透明度（tuning.blockOpacity）。 */
    blockOpacity: number;
    /** 關鍵字色（主題 wordColors），命中的字用這個顏色。 */
    keywordColor?: (text: string) => number | null;
}

/** 某一時刻一個字的位置與狀態（文字檢視的本地座標），MG 裝飾件跟著它走。 */
export interface GlyphAnchor {
    char: string;
    x: number;
    y: number;
    /** 當時的字號（畫素，含縮放）。 */
    size: number;
    /** 被唱到的開始 / 結束時刻。 */
    sungAt: number;
    sungEnd: number;
    /** 這個字入場完成的時刻。 */
    landedAt: number;
    /** 0..1，當前可見度。 */
    alpha: number;
    blank: boolean;
}

export interface HanabiTextView {
    view: Container;
    /** 分層匯出：色塊算圖形還是文字由引擎決定，這裡給出只含色塊的子容器。 */
    blocks: Container;
    glyphs: Container;
    update: (time: number) => void;
    /** 把字形圖集畫好（一行字最貴的一步，只做一次）；這次真的畫了返回 true。不呼叫時第一次 update 會補畫。 */
    prepare: () => boolean;
    anchors: (time: number) => GlyphAnchor[];
    /** 靜止排好時的包圍盒（本地座標）。 */
    bounds: { x: number; y: number; width: number; height: number };
    destroy: () => void;
}

// ─── MG 部件 ────────────────────────────────────────────────────────────

/** 煙花的種類（日本花火的分類）。 */
export type BurstKind =
    | 'kiku'      // 菊：帶尾跡的球狀放射
    | 'botan'     // 牡丹：無尾跡的飽滿色點
    | 'yanagi'    // 柳：長尾跡、重力下垂
    | 'kamuro'    // 冠：金色長時間下垂的大傘
    | 'senrin'    // 千輪：一群小花同時 / 依次開
    | 'ring'      // 輪：平面圓環（可傾斜成橢圓）
    | 'heart'     // 型物：心形
    | 'star'      // 型物：五角星
    | 'palm'      // 椰：少量粗枝向外再下垂
    | 'crossette' // 分裂：每顆星飛出後再十字分裂
    | 'strobe'    // 點滅：閃爍的星
    | 'hachi'     // 蜂：亂飛的螺旋火花
    | 'willow-ring' // 雙層：內環牡丹 + 外層柳
    | 'mine';     // スターマイン：從底邊扇形噴射的連發

export interface BurstSpec {
    kind: BurstKind;
    /** 粒子數（整個特效，tuning.sparkAmount 會再乘）。 */
    count: number;
    /** 半徑（佔畫面短邊的比例）。 */
    radius: number;
    /** 從開花到完全熄滅（秒）。 */
    duration: number;
    /** 調色盤 sparks 裡的下標（迴圈取）。 */
    colors: number[];
    /** 0..1：尾跡長度。 */
    trail: number;
    /** 0..1：閃爍程度。 */
    twinkle: number;
}

export interface BurstEvent {
    x: number;
    y: number;
    at: number;
    spec: BurstSpec;
    seed: string;
    /** 半徑倍率。 */
    scale: number;
    /** 橢圓壓扁（ring 類用；1 = 正圓）與旋轉。 */
    squash?: number;
    rotation?: number;
}

/** 升空尾跡（昇り曲導）：從 from 搖曳著升到 to，到達時刻 = at + duration。 */
export interface LaunchEvent {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    at: number;
    duration: number;
    color: number;
    seed: string;
}

export type OrnamentKind =
    | 'ring'        // 擴散的描邊圓環（一到三圈）
    | 'spokes'      // 集中線：從字組中心向外的放射短線
    | 'sparkle'     // 四角星，貼著被唱到的字閃
    | 'orbit'       // 繞字組旋轉的點陣
    | 'chevrons'    // 箭頭 >>> 沿上升方向流動
    | 'brackets'    // 「」角括號框住字組，入場時從外向內收
    | 'cross'       // ＋ 號散佈、旋轉
    | 'zigzag'      // 鋸齒線從字組兩側抽出
    | 'wave'        // 正弦波線橫穿
    | 'halftone'    // 網點漸變塊（在色塊後）
    | 'confetti'    // 彩紙片翻飛下落
    | 'shards'      // 三角碎片向外飛
    | 'dash-circle' // 虛線圓，緩慢旋轉
    | 'squares'     // 同心方框，交錯旋轉
    | 'streaks'     // 速度線（縱向，強調上升）
    | 'petals'      // 櫻花瓣飄
    | 'stamp'       // 印章：圓框裡一個字（花 / 火 / 夏 / 夜，按種子），蓋上時回彈
    | 'rays'        // 字組背後的放射扇形（旭日）
    | 'underline'   // 被唱到的詞下方出現的粗下劃線，唱完收起
    | 'dots-line'   // 沿文字方向的點線，逐點亮起
    | 'glints';     // 字邊緣的小光點（被唱到時沿字的輪廓跑一圈）

export type OrnamentPlacement = 'glyphs' | 'around' | 'behind' | 'corners' | 'line-start' | 'line-end' | 'screen';

export interface OrnamentSpec {
    kind: OrnamentKind;
    placement: OrnamentPlacement;
    /** 0..1 數量 / 密度。 */
    density: number;
    /** 尺寸倍率。 */
    scale: number;
    /** 用調色盤哪一類顏色。 */
    color: 'spark' | 'accent' | 'block' | 'paper' | 'glow';
    /** 相對文字入場的延遲（秒，可為負）。 */
    delay: number;
    /** 在文字前面還是後面。 */
    layer: 'back' | 'front';
}

/** 裝飾件的建置引數：座標與文字檢視的本地座標一致（scene 把兩者放在同一個鏡頭容器裡）。 */
export interface OrnamentContext {
    pixi: PixiModule;
    textures: HanabiTextures;
    width: number;
    height: number;
    seed: string;
    palette: HanabiPalette;
    /** 文字的靜止包圍盒與逐幀的字位置。 */
    bounds: { x: number; y: number; width: number; height: number };
    anchorsAt: (time: number) => GlyphAnchor[];
    enterAt: number;
    exitAt: number;
    exitDuration: number;
    /** 數量倍率（tuning.ornamentAmount）。 */
    amount: number;
}

export interface OrnamentView {
    view: Container;
    update: (time: number) => void;
    destroy: () => void;
}

/** 整個單元共享的粒子紋理（mg/textures.ts 生成，介面卡持有，單元之間複用）。 */
export interface HanabiTextures {
    dot: Texture;        // 實心小圓
    glow: Texture;       // 柔邊光點
    star4: Texture;      // 四角星
    streak: Texture;     // 縱向拖尾（上亮下暗）
    ring: Texture;       // 細圓環
    square: Texture;     // 實心方塊（彩紙 / 網點）
    triangle: Texture;   // 三角碎片
    petal: Texture;      // 花瓣
    destroy: () => void;
}

export interface FireworksLayer {
    view: Container;
    /** 畫出 time 時刻所有仍在燃燒的煙花與尾跡（純由 time 與事件決定）。 */
    update: (time: number, bursts: readonly BurstEvent[], launches: readonly LaunchEvent[]) => void;
    destroy: () => void;
}

/** 環境層：整單元一份，隨世界上升產生視差（遠處星點、上升的火星、遠方的小煙花與煙霧）。 */
export interface AmbientOptions {
    pixi: PixiModule;
    textures: HanabiTextures;
    width: number;
    height: number;
    seed: string;
    palette: HanabiPalette;
    startTime: number;
    endTime: number;
    /** 0..2（tuning.ambient）。 */
    density: number;
    /** 遠方小煙花的頻率（每秒幾個）；0 = 沒有。 */
    distantBursts: number;
}

export interface AmbientLayer {
    /** 最遠的一層在前面（index 0 最遠）。 */
    back: Container;
    front: Container;
    /** rise：世界已經上升了多少畫素（場景給出），各層按自己的視差係數移動。 */
    update: (time: number, rise: number) => void;
    destroy: () => void;
}

// ─── 預設（鏡頭風格） ───────────────────────────────────────────────────

export type PaletteRole = 'night' | 'festival' | 'pastel' | 'mono' | 'gold' | 'neon' | 'sakura' | 'ocean' | 'kawaii';

export interface HanabiProfile {
    kind: string;
    /** 中文名（界面）。 */
    label: string;
    family: string;
    mood: Mood;
    text: TextSpec;
    /** 文字區（畫面比例，中心 + 寬高）。 */
    region: { cx: number; cy: number; w: number; h: number };
    /** 文字入場時在文字區裡開的主煙花；null = 不開。 */
    burst: BurstSpec | null;
    /** 主煙花開在哪：文字中心的後面 / 字組上方 / 字組兩側 / 畫面隨機高處。 */
    burstAt: 'behind' | 'above' | 'sides' | 'sky';
    /** 被唱到的字各自放的小煙花（null = 不放）。 */
    sungBurst: BurstSpec | null;
    ornaments: OrnamentSpec[];
    /** 升空尾跡：鏡頭開始前從畫面底邊升到煙花位置。 */
    launch: boolean;
    palette: PaletteRole;
    camera: {
        /** 鏡頭邊界處世界上升的距離（佔畫面高度），0.2–0.9。 */
        rise: number;
        /** 鏡頭內的推近（1 + push）。 */
        push: number;
        /** 鏡頭內的傾斜擺動（弧度）。 */
        roll: number;
        /** 文字入場時的鏡頭震動（0..1）。 */
        punch: number;
    };
}

// ─── tuning ────────────────────────────────────────────────────────────

export interface HanabiTuning {
    /** 解析度與抗鋸齒（#929）：預設跟隨「動畫與效能」裡的全域性擋位（utils/lyricRenderQuality.ts）。 */
    render: LyricRenderOverride;
    /** 配色：跟隨主題 / 預設自帶的鮮豔配色 / 兩者混合。 */
    colorMode: 'theme' | 'vivid' | 'mixed';
    /** 煙花粒子數量倍率 0..2。 */
    sparkAmount: number;
    /** MG 裝飾件數量倍率 0..2。 */
    ornamentAmount: number;
    /** 文字動作幅度 0..2。 */
    textMotion: number;
    /** 字底色塊不透明度 0..1。 */
    blockOpacity: number;
    /** 上升速度倍率 0..2（0 = 不上升，鏡頭原地切換）。 */
    riseSpeed: number;
    /** 旋轉倍率 0..2：整個世界一直在轉，鏡頭內約 11°/秒，鏡頭邊界隨上升再甩 34°–80°（都是 1 時），段落轉場也帶著轉；0 = 不轉。 */
    spin: number;
    /** 環境粒子（遠處星點、火星、遠方小煙花）0..2。 */
    ambient: number;
    /** 輝光（煙花與火花的 bloom）0..2。 */
    glow: number;
    /** 整體輝光：整個畫面（不含夜空底）常駐的全屏 bloom 0..2；0 = 沒有。 */
    bloom: number;
    /** 副歌輝光：副歌時段全屏 bloom 平滑亮起來的強度 0..2；0 = 副歌不亮。 */
    chorusBloom: number;
    /** 升空尾跡開關。 */
    launches: boolean;
    /** 畫框裝飾（角標、豎排小字）開關。 */
    overlayFrame: boolean;
    /** 僅顯示歌詞文字：煙花、裝飾件、拼貼與夜空都不畫。 */
    textOnly: boolean;
    /** 夜空底（執行時鋪在所有場景之下的漸變）的不透明度 0..1；0 = 直接畫在共享背景上。 */
    sky: number;
    /** PV 拼貼裝飾（跑馬燈色帶、重複字、貼紙、膠帶、擬聲字）數量倍率 0..2。 */
    collage: number;
    /** 畫質：均衡 / 省電降低煙花輝光的解析度（字與全屏輝光仍按滿解析度），省電再少畫一些環境粒子。 */
    renderQuality: HanabiRenderQuality;
}

export type HanabiRenderQuality = 'full' | 'balanced' | 'low';

export const DEFAULT_HANABI_TUNING: HanabiTuning = {
    render: { scale: 'global', antialias: 'global' },
    colorMode: 'mixed',
    sparkAmount: 1,
    ornamentAmount: 1,
    textMotion: 1,
    blockOpacity: 1,
    riseSpeed: 1,
    spin: 1,
    ambient: 1,
    glow: 1,
    bloom: 0.8,
    chorusBloom: 1.3,
    launches: true,
    overlayFrame: true,
    textOnly: false,
    sky: 0.85,
    collage: 1,
    renderQuality: 'full',
};

// ─── 模組函式簽名（各模組按這些名字匯出） ───────────────────────────────

/** text/lyricText.ts：`export const createHanabiText: CreateHanabiText` */
export type CreateHanabiText = (options: HanabiTextOptions) => HanabiTextView;
/** mg/textures.ts：`export const createHanabiTextures: CreateHanabiTextures`（紋理按 resolution 畫） */
export type CreateHanabiTextures = (pixi: PixiModule, resolution: number) => HanabiTextures;
/** mg/fireworks.ts：`export const createFireworks: CreateFireworks`（maxParticles 為精靈池上限） */
export type CreateFireworks = (pixi: PixiModule, textures: HanabiTextures, options: { width: number; height: number; palette: HanabiPalette; amount: number; maxParticles: number }) => FireworksLayer;
/** mg/ornaments.ts：`export const createOrnament: CreateOrnament` */
export type CreateOrnament = (spec: OrnamentSpec, context: OrnamentContext) => OrnamentView;
/** mg/ambient.ts：`export const createAmbient: CreateAmbient` */
export type CreateAmbient = (options: AmbientOptions) => AmbientLayer;
