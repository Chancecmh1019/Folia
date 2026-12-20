import { type Line, type Theme } from '../../../types';
import { mixColors } from '../../../utils/colorMix';
import { type CappellaIntensityConfig, type CappellaMessage, type CappellaTimedMessage, isTimedMessage } from './cappellaTypes';
import { AVATAR_GRID_SIZE, MAX_VISIBLE_MESSAGES } from './cappellaConstants';
import { measureBubbleText } from './cappellaBubbleMetrics';

// src/components/visualizer/cappella/cappellaMessageLayout.ts
// 訊息列表的視口取捨與展示派生：頭像位置、高度估算、可見訊息篩選、訊息狀態、氣泡配色、時間戳格式。

export const getAvatarPosition = (avatarIndex: number) => {
    const safeIndex = ((avatarIndex % 9) + 9) % 9;
    const col = safeIndex % AVATAR_GRID_SIZE;
    const row = Math.floor(safeIndex / AVATAR_GRID_SIZE);

    return {
        backgroundPosition: `${col * 50}% ${row * 50}%`,
        backgroundSize: `${AVATAR_GRID_SIZE * 100}% ${AVATAR_GRID_SIZE * 100}%`,
    };
};

/**
 * 估算特定訊息渲染後的高度，用於動態控制可見訊息列表的行數，避免超出視口。
 */
const getEstimatedMessageHeight = (
    message: CappellaMessage,
    isActive: boolean,
    motionConfig: CappellaIntensityConfig['motion'],
    theme: Theme,
    baseFontSize: number,
    maxTextWidth: number
): number => {
    if (message.kind === 'emo') {
        const imageSize = isActive ? motionConfig.emoActiveSize : motionConfig.emoInactiveSize;
        const scaleOverflow = isActive && motionConfig.activeScale > 1
            ? Math.ceil(imageSize * (motionConfig.activeScale - 1))
            : 0;
        return imageSize + scaleOverflow + 48 + 12; // 影像高度 + 縮放上溢 + pt-12 (48px) padding + gap-3 (12px) 間距
    }

    const fontSize = message.kind === 'title'
        ? baseFontSize
        : baseFontSize * (isActive ? motionConfig.activeFontMultiplier : motionConfig.inactiveFontMultiplier);
    const paddingX = isActive ? motionConfig.activePaddingX : motionConfig.inactivePaddingX;
    const paddingY = isActive ? motionConfig.activePaddingY : motionConfig.inactivePaddingY;
    const lineHeightPx = fontSize * 1.45;
    const measuredHeight = measureBubbleText({
        text: message.kind === 'title' ? message.text : message.line.fullText,
        theme,
        fontSize,
        lineHeightPx,
        maxTextWidth,
        paddingX,
        paddingY,
    }).height;
    const minHeight = Math.max(
        isActive ? motionConfig.activeMinHeight : motionConfig.inactiveMinHeight,
        lineHeightPx + paddingY * 2
    );
    const renderedHeight = Math.max(measuredHeight, minHeight);
    const scaleOverflow = isActive && motionConfig.activeScale > 1
        ? Math.ceil(renderedHeight * (motionConfig.activeScale - 1))
        : 0;

    return renderedHeight + scaleOverflow + 12; // 氣泡實際高度 + 縮放上溢 + gap-3 (12px) 間距
};

/**
 * 根據視口高度以及所有訊息的累積估算高度，動態篩選在視口中展示的最新歌詞訊息列表，從而防止底部超出。
 */
export const getVisibleMessages = (
    messages: CappellaMessage[],
    visibleLineIndex: number,
    viewportHeight: number,
    currentLineIndex: number,
    currentTime: number,
    motionConfig: CappellaIntensityConfig['motion'],
    theme: Theme,
    baseFontSize: number,
    maxTextWidth: number
) => {
    const visible = messages.filter(message => {
        if (message.kind === 'title') {
            return true;
        }

        if (message.kind === 'emo') {
            return currentTime >= message.activationStartTime;
        }

        return message.lineIndex <= visibleLineIndex;
    });

    // 計算氣泡展示區域的可用高度：總高度減去底部播放控制條區域 (~160px) 和頂部狀態列/間距 (~80px)
    const usableHeight = Math.max(200, viewportHeight - 240);
    let accumulatedHeight = 0;
    const result: CappellaMessage[] = [];

    // 從最新訊息（陣列末尾）反向往前進行累加，防止下方溢位
    for (let i = visible.length - 1; i >= 0; i--) {
        const message = visible[i];
        const timedData = isTimedMessage(message) ? message : null;
        const isActive = timedData ? getTimedMessageState(timedData, currentTime, currentLineIndex).isActive : false;
        const estHeight = getEstimatedMessageHeight(
            message,
            isActive,
            motionConfig,
            theme,
            baseFontSize,
            maxTextWidth
        );

        if (accumulatedHeight + estHeight > usableHeight && result.length >= 2) {
            // 保留至少 2 條訊息做為上下文，其餘超出高度的不再包括
            break;
        }

        accumulatedHeight += estHeight;
        result.unshift(message);

        if (result.length >= MAX_VISIBLE_MESSAGES) {
            break;
        }
    }

    return result;
};

export const getVisibleLineIndexAtTime = (lines: Line[], currentTime: number) => {
    for (let index = lines.length - 1; index >= 0; index--) {
        if (currentTime >= lines[index].startTime) {
            return index;
        }
    }

    return -1;
};

export const getTimedMessageState = (message: CappellaTimedMessage, currentTime: number, currentLineIndex: number) => {
    if (message.kind === 'emo') {
        return {
            isActive: currentTime >= message.activationStartTime && currentTime < message.activationEndTime,
            isPassed: currentTime >= message.activationEndTime,
        };
    }

    return {
        isActive: message.lineIndex === currentLineIndex,
        isPassed: message.lineIndex < currentLineIndex,
    };
};

export const getBubbleColors = (message: CappellaMessage, theme: Theme) => {
    if (message.side === 'right') {
        return {
            backgroundColor: mixColors(theme.accentColor, theme.primaryColor, 0.18, 0.94),
            borderColor: mixColors(theme.accentColor, theme.primaryColor, 0.34, 0.3),
            textColor: theme.backgroundColor,
        };
    }

    const avatarTone = (message.avatarIndex % (AVATAR_GRID_SIZE * AVATAR_GRID_SIZE)) / (AVATAR_GRID_SIZE * AVATAR_GRID_SIZE - 1);
    const accentMix = 0.18 + avatarTone * 0.62;

    return {
        backgroundColor: mixColors(theme.secondaryColor, theme.accentColor, accentMix, 1),
        borderColor: mixColors(theme.secondaryColor, theme.accentColor, Math.min(accentMix + 0.18, 1), 0.26),
        textColor: theme.primaryColor,
    };
};

export const formatTimestamp = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return '0:00';
    }

    const totalSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;

    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
};
