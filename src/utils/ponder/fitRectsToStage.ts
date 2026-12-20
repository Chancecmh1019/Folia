import type { PonderRect } from '../../types/ponder';

// src/utils/ponder/fitRectsToStage.ts
// 把整幅骨架等比縮放並平移到教程可用的那塊區域裡。
//
// 兩個現實問題逼出來的：被教的元件常常正好在螢幕底部（底部控制條就是），而教程的
// 標題欄和進度條也佔著上下兩端；而且一幅從真實介面量來的圖，常常比讓開外框之後
// 剩下的高度還高 —— 這時只平移，必然有一端被壓住。
//
// 整體變換而不是逐個避讓：骨架的全部價值在於相對位置和真實介面一致，逐個挪會把它毀掉。
// 等比縮放同樣保住了這一點，它還是同一幅圖，只是小了一圈、挪了個地方 ——
// 原版 Ponder 的場景本來也是螢幕中央的一塊小景，不是 1:1 的實物。

type FitInput = {
    rects: Record<string, PonderRect>;
    viewport: { width: number; height: number };
    /**
     * 外框佔掉的邊。上下是標題欄和進度條；right 給「本頁可單獨思索的元件」那張浮層卡 ——
     * 它壓在骨架右上角時，頁面右側的控制元件就被蓋住了。
     */
    chrome: { top: number; bottom: number; left?: number; right?: number };
    /** 骨架與外框之間至少留的空隙。 */
    gap?: number;
};

const DEFAULT_GAP_PX = 24;

const boundsOf = (rects: Record<string, PonderRect>) => {
    const list = Object.values(rects);
    if (list.length === 0) {
        return null;
    }
    return {
        top: Math.min(...list.map(r => r.top)),
        bottom: Math.max(...list.map(r => r.top + r.height)),
        left: Math.min(...list.map(r => r.left)),
        right: Math.max(...list.map(r => r.left + r.width)),
    };
};

/**
 * 等比縮放 + 縱向居中到可用區域。橫向以視口中線為縮放中心，保持左右關係。
 *
 * 裝得下就只平移，不縮放 —— 能 1:1 的時候就 1:1，空間記憶遷移得最準。
 */
export const fitRectsToStage = ({
    rects,
    viewport,
    chrome,
    gap = DEFAULT_GAP_PX,
}: FitInput): Record<string, PonderRect> => {
    const bounds = boundsOf(rects);
    if (!bounds) {
        return rects;
    }

    const availableTop = chrome.top + gap;
    const availableHeight = viewport.height - chrome.bottom - gap - availableTop;
    const contentHeight = bounds.bottom - bounds.top;
    if (availableHeight <= 0 || contentHeight <= 0) {
        return rects;
    }

    const availableLeft = (chrome.left ?? 0) + gap;
    const availableRight = viewport.width - (chrome.right ?? 0) - gap;
    const availableWidth = availableRight - availableLeft;
    const contentWidth = bounds.right - bounds.left;
    const widthScale = availableWidth > 0 && contentWidth > 0 ? availableWidth / contentWidth : 1;

    // 縮多少沒有下限：可用區域是畫面那塊屏，屏外面就是播放控制和說明文字，圖不能伸出去。
    const scale = Math.min(1, availableHeight / contentHeight, widthScale);
    const availableBottom = availableTop + availableHeight;
    const centerX = (availableLeft + availableRight) / 2;

    // 不用縮的時候儘量別動：位置和真實介面一一對應是骨架最值錢的地方，
    // 居中會平白把這份對應關係推掉。所以只做把它推進可用帶所需的最小平移。
    // 需要縮放時就沒有 1:1 可言了，這時居中最好看。
    const scaledHeight = contentHeight * scale;
    const targetTop = scale < 1
        ? availableTop + Math.max(0, (availableHeight - scaledHeight) / 2)
        : Math.min(Math.max(bounds.top, availableTop), Math.max(availableTop, availableBottom - contentHeight));

    // 橫向同樣只做「推進可用帶」所需的最小平移：右側讓開浮層卡之後，
    // 整幅圖該往左挪多少就挪多少，不額外居中，免得推掉和真實介面的左右對應。
    const scaledLeft = centerX + (bounds.left - centerX) * scale;
    const scaledRight = scaledLeft + contentWidth * scale;
    const shiftX = scaledLeft < availableLeft ? availableLeft - scaledLeft
        : scaledRight > availableRight ? availableRight - scaledRight
        : 0;

    if (scale === 1 && Math.abs(targetTop - bounds.top) < 0.5 && Math.abs(shiftX) < 0.5) {
        return rects;
    }

    return Object.fromEntries(Object.entries(rects).map(([name, rect]) => [name, {
        ...rect,
        left: centerX + (rect.left - centerX) * scale + shiftX,
        top: targetTop + (rect.top - bounds.top) * scale,
        width: rect.width * scale,
        height: rect.height * scale,
    }]));
};
