// Copyright (c) 2026 chthollyphile
import type { BlurFilter, Container } from 'pixi.js';
import type { Theme } from '../../../types';
import { hashVisualizerSeed } from '../visualizerSeedHash';
import type { HanabiProgram } from './hanabiProgram';
import { resolveShotProfile, shotLine } from './program';
import { createHanabiScene, type HanabiScene, type HanabiSceneShot } from './scene';
import type { HanabiTextures, HanabiTuning, PixiModule } from './types';

// src/components/visualizer/hanabi/hanabiSceneEntry.ts
// 執行時快取裡的一個段落場景：編譯出的段落 → createHanabiScene 的引數（對應 lumisynth 花火 adapter 的 buildUnit），
// 外面再包一層執行時自己的 holder。轉場的透明度、縮放、位移和模糊都套在 holder 上——場景自己在內部舞臺上做運鏡
// 與世界上升，scene.view 不動，兩套變換互不覆蓋。

export interface HanabiSceneEntry {
    index: number;
    scene: HanabiScene;
    holder: Container;
    /** 轉場 / 片尾失焦用的模糊，第一次需要時才建。 */
    blur: BlurFilter | null;
}

export interface HanabiSceneBuildContext {
    width: number;
    height: number;
    resolution: number;
    program: HanabiProgram;
    theme: Theme;
    tuning: HanabiTuning;
    textures: HanabiTextures;
    showText: boolean;
    /** 拼貼裡重複的字樣（曲名、HANABI、花火）。 */
    motifs: readonly string[];
    /** 曲名與藝人：歌曲以前奏開頭時，第一個間奏鏡頭放標題卡。 */
    songTitle: string | null;
    songArtist: string | null;
    /** 拼貼裡開花時蹦出來的圖示（主題的 lucide 圖示名，已載入）。 */
    icons: readonly string[];
}

/** 整首歌的旋轉方向（按程式種子定）：每段從這個方向起轉，段落轉場也朝它轉。 */
export const hanabiSpinDirection = (programSeed: string) => (hashVisualizerSeed(`${programSeed}:spin-direction`) % 2 === 0 ? 1 : -1);

/** 模糊低於這個強度就摘掉 filter：一個掛著不用的 filter 也要多一次整屏離屏渲染。 */
const BLUR_EPSILON = 0.3;

/** 建一個段落場景（排版這一段的全部歌詞；字形圖集到鏡頭快出場時才畫，見 scene.prepare）。 */
export const buildHanabiSceneEntry = (pixi: PixiModule, context: HanabiSceneBuildContext, index: number): HanabiSceneEntry => {
    const { width, height, program } = context;
    const paragraph = program.paragraphs[index]!;
    const lineMap = new Map(paragraph.lineIndices.map((lineIndex, k) => [lineIndex, paragraph.lines[k]!]));
    const shots: HanabiSceneShot[] = paragraph.shots.map(shot => ({
        id: shot.id,
        profile: resolveShotProfile(shot),
        startTime: shot.startTime,
        endTime: shot.endTime,
        isBridge: shot.isBridge,
        line: shot.isBridge ? null : shotLine(lineMap, shot.slices),
    }));
    if (shots.length === 0) {
        // 編譯器保證每段至少一個鏡頭；防禦：給一個覆蓋整段的間奏。
        shots.push({
            id: paragraph.id,
            profile: resolveShotProfile({ kind: '' }),
            startTime: paragraph.startTime,
            endTime: paragraph.endTime,
            isBridge: true,
            line: null,
        });
    }
    const scene = createHanabiScene(pixi, {
        width,
        height,
        resolution: context.resolution,
        seed: `${program.seed}:${paragraph.id}`,
        theme: context.theme,
        tuning: context.tuning,
        shots,
        startTime: paragraph.startTime,
        endTime: paragraph.endTime,
        textures: context.textures,
        exitStart: paragraph.transitionOut?.startTime ?? null,
        motifs: context.motifs,
        icons: context.icons,
        spinDirection: hanabiSpinDirection(program.seed),
        opening: index === 0 && context.songTitle ? { title: context.songTitle, artist: context.songArtist } : null,
    });
    scene.setLayerVisibility({ graphics: true, text: context.showText, mid: false });
    const holder = new pixi.Container();
    holder.addChild(scene.view);
    holder.pivot.set(width / 2, height / 2);
    holder.position.set(width / 2, height / 2);
    holder.zIndex = index;
    return { index, scene, holder, blur: null };
};

/** 套轉場幀：透明度、以畫面中心為原點的縮放與旋轉、縱向位移、模糊（按需掛 / 摘）。 */
export const applyHanabiLayerFrame = (
    pixi: PixiModule,
    entry: HanabiSceneEntry,
    frame: { alpha: number; scale: number; blur: number; y: number; rotation: number },
    size: { width: number; height: number },
    blurResolution: number,
) => {
    entry.holder.alpha = frame.alpha;
    entry.holder.scale.set(frame.scale);
    entry.holder.position.set(size.width / 2, size.height / 2 + frame.y * size.height);
    entry.holder.rotation = frame.rotation;
    if (frame.blur > BLUR_EPSILON) {
        if (!entry.blur) {
            // 模糊的內容不需要滿解析度：半解析度跑模糊，開銷是整屏的四分之一。
            entry.blur = new pixi.BlurFilter({ strength: frame.blur, quality: 3, resolution: blurResolution });
            // 抗鋸齒跟隨畫布（樣式的抗鋸齒設定）：Pixi 的預設是 off，模糊很弱的那幾幀整個場景會變回沒有抗鋸齒的樣子。
            entry.blur.antialias = 'inherit';
        }
        entry.blur.strength = frame.blur;
        if (!entry.holder.filters?.includes(entry.blur)) {
            // 固定一塊遠大於畫面的區域（經變換後被視口裁成整個畫面）：不給時 Pixi 每幀都要遍歷整個場景量包圍盒。
            entry.holder.filterArea ??= new pixi.Rectangle(-size.width, -size.height, size.width * 3, size.height * 3);
            entry.holder.filters = [entry.blur];
        }
    } else if (entry.holder.filters?.length) {
        entry.holder.filters = [];
    }
};

export const destroyHanabiSceneEntry = (entry: HanabiSceneEntry) => {
    entry.holder.parent?.removeChild(entry.holder);
    entry.holder.filters = [];
    entry.blur?.destroy();
    entry.blur = null;
    entry.holder.removeChild(entry.scene.view);
    entry.scene.destroy();
    entry.holder.destroy();
};
