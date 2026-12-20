import { type Line } from '../../../types';

// src/components/visualizer/cappella/cappellaTypes.ts
// Cappella 聊天流的訊息型別（標題 / 歌詞 / 表情）、強度配置與氣泡測量結果。

export type ChatSide = 'left' | 'right';

interface CappellaLineMessage {
    id: string;
    kind: 'lyric';
    line: Line;
    lineIndex: number;
    side: ChatSide;
    avatarIndex: number;
}

interface CappellaEmoMessage {
    id: string;
    kind: 'emo';
    line: Line;
    lineIndex: number;
    side: ChatSide;
    avatarIndex: number;
    /** 表情圖片的 resolved URL */
    emoImageUrl: string;
    activationStartTime: number;
    activationEndTime: number;
}

interface CappellaTitleMessage {
    id: string;
    kind: 'title';
    text: string;
    side: ChatSide;
    avatarIndex: number;
}

export type CappellaMessage = CappellaTitleMessage | CappellaLineMessage | CappellaEmoMessage;

/** 帶有 line/lineIndex 的訊息（lyric 和 emo），用於型別窄化 */
export type CappellaTimedMessage = CappellaLineMessage | CappellaEmoMessage;

export const isTimedMessage = (m: CappellaMessage): m is CappellaTimedMessage =>
    m.kind === 'lyric' || m.kind === 'emo';

// Disabled for now: AI semantic word coloring reduced bubble-text readability in cappella.
// const isCJK = (text: string) => /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/.test(text);
export interface BubbleSize {
    width: number;
    height: number;
}

export interface CappellaIntensityConfig {
    sequencing: {
        forceRightEveryLines: number;
        shortLineCarryChance: number;
        sideSequence: ChatSide[];
        sideFlipChance: number;
        randomEmoChance: number;
        minLinesBetweenRandomEmos: number;
        maxRandomEmoRatio: number;
    };
    motion: {
        rowEnterY: number;
        rowEnterScale: number;
        rowEnterDuration: number;
        rowExitY: number;
        rowExitScale: number;
        rowExitDuration: number;
        avatarSpring: { stiffness: number; damping: number; mass: number; };
        activeScale: number;
        passedScale: number;
        passedOpacity: number;
        activeFontMultiplier: number;
        inactiveFontMultiplier: number;
        activePaddingX: number;
        activePaddingY: number;
        inactivePaddingX: number;
        inactivePaddingY: number;
        activeMinHeight: number;
        inactiveMinHeight: number;
        glowOpacity: number;
        glowDuration: number;
        glowRightAlpha: number;
        glowLeftAlpha: number;
        activeShadowAlpha: number;
        emoActiveSize: number;
        emoInactiveSize: number;
        emoEnterScale: number;
        emoSizeTransitionDuration: number;
    };
}

export interface PreparedBubbleMetrics {
    /** fullText 按 grapheme 拆出的顯示字元，sizes 的下標與它的數量對應 */
    characters: string[];
    /** sizes[n] 表示顯示前 n 個字元時氣泡應該擁有的 width/height */
    sizes: BubbleSize[];
    /** 每個字元真實開始顯示的時間，用來驅動文字 reveal */
    revealTimes: number[];
    /** revealTimes 整體提前一段時間，用來驅動氣泡提前橫向擴充套件 */
    bubbleTargetTimes: number[];
    /** 歌詞最後一個字元完成淡入的時間，用來控制時間戳出現時機 */
    timestampReadyTime: number;
}

export interface CharacterRevealPlan {
    characters: string[];
    fadeDurationsMs: number[];
}
