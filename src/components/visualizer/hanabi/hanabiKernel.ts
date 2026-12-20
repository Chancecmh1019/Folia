// Copyright (c) 2026 chthollyphile
// src/components/visualizer/hanabi/hanabiKernel.ts
// 花火原本依賴的 lumisynth 核心 / 風格包契約型別的最小子集：mood、運鏡變換、片尾卡幀、歌曲資訊。
// folia 裡沒有核心，這些只是花火自己的場景、編譯與片尾卡之間的約定；執行時（createHanabiPixiRuntime）按這裡的含義去用。

/** 預設的情緒：quiet / neutral / loud（編譯時按段落性質挑）。 */
export type Mood = 'quiet' | 'neutral' | 'loud';

/** 容器的變換引數（與 Pixi 相同的含義：先減 pivot，再縮放、旋轉，最後移到 position）。 */
export interface TransformParams {
    x: number;
    y: number;
    pivotX: number;
    pivotY: number;
    scale: number;
    rotation: number;
}

/** 片尾卡要顯示的歌曲資訊。 */
export interface SongMetadata {
    title: string | null;
    artist: string | null;
    album: string | null;
}

/** 片尾卡的時間線幀：歌詞層的透明度與失焦、片尾卡本身的透明度、位移與縮放。 */
export interface CreditsFrame {
    active: boolean;
    lyricAlpha: number;
    lyricBlur: number;
    posterAlpha: number;
    posterOffsetY: number;
    posterScale: number;
}
