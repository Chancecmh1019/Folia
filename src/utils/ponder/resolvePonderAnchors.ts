import type { PonderAnchorPoint, PonderAnchorSource, PonderRect, PonderRelativeRect, PonderViewportRect } from '../../types/ponder';

// src/utils/ponder/resolvePonderAnchors.ts
// 把場景宣告的錨點解析成視口座標的矩形集。
//
// readRect 是注入進來的，不直接調 getBoundingClientRect —— 一來 vitest 跑在 node 環境，
// 二來「進入瞬間只採一次」這條約束靠呼叫方控制取樣時機，這裡只負責換算。
//
// @note 取樣時機上有一條隱含不變數：panel-toggle 外層是個 240ms 的入場動畫 motion.div，
// 動畫期間量到的 rect 帶著 transform，是錯的。懸停 600ms + 長按 400ms ≥ 1000ms 保證了
// 取樣必然發生在動畫結束之後 —— 這不是巧合，改這兩個時長時要一併考慮。

type ResolveContext = {
    /** 取不到元素返回 null。 */
    readRect: (selector: string) => PonderRect | null;
    viewport: { width: number; height: number };
};

/** 比例矩形 → px 矩形。anchorX/anchorY 決定 left/top 被當成哪條邊。 */
const viewportRectToPx = (rect: PonderViewportRect, viewport: ResolveContext['viewport']): PonderRect => {
    const width = rect.width * viewport.width;
    // aspect 鎖死形狀：高度由寬度算，不再跟著視口高度變。
    const height = rect.aspect !== undefined ? width * rect.aspect : rect.height * viewport.height;
    const anchoredLeft = rect.left * viewport.width;
    const anchoredTop = rect.top * viewport.height;

    const left = rect.anchorX === 'center' ? anchoredLeft - width / 2
        : rect.anchorX === 'right' ? anchoredLeft - width
        : anchoredLeft;
    const top = rect.anchorY === 'center' ? anchoredTop - height / 2
        : rect.anchorY === 'bottom' ? anchoredTop - height
        : anchoredTop;

    return { left, top, width, height };
};

/**
 * 相對矩形 → px 矩形。
 *
 * 水平和垂直各自從 left/right/width、top/bottom/height 裡取到兩個約束，缺的那個推出來；
 * square 先定寬再把寬度原樣當高度用，aspect 按寬度乘一個比例。這幾種寫法和 CSS 的
 * inset / aspect-square / aspect-ratio 一一對應，所以合成介面和錨點可以直接共用同一條記錄。
 */
export const relativeRectToPx = (base: PonderRect, rect: PonderRelativeRect): PonderRect => {
    const width = rect.width !== undefined
        ? base.width * rect.width
        : base.width * (1 - (rect.left ?? 0) - (rect.right ?? 0));
    const height = rect.square ? width
        : rect.aspect !== undefined ? width * rect.aspect
        : rect.height !== undefined ? base.height * rect.height
        : base.height * (1 - (rect.top ?? 0) - (rect.bottom ?? 0));
    const left = rect.left !== undefined
        ? base.left + base.width * rect.left
        : base.left + base.width * (1 - (rect.right ?? 0)) - width;
    const top = rect.top !== undefined
        ? base.top + base.height * rect.top
        : base.top + base.height * (1 - (rect.bottom ?? 0)) - height;
    return { left, top, width, height };
};

/** 錨點 → 視口 px 座標。游標落點、字幕掛點都走它。 */
export const anchorPointToPx = (
    point: PonderAnchorPoint,
    rects: Record<string, PonderRect>,
): { x: number; y: number } | null => {
    const rect = rects[point.anchor];
    if (!rect) {
        return null;
    }
    return {
        x: rect.left + rect.width * (point.x ?? 0.5) + (point.offset?.x ?? 0),
        y: rect.top + rect.height * (point.y ?? 0.5) + (point.offset?.y ?? 0),
    };
};

/**
 * 解析一整組錨點。derived 之間可以互相引用，按需遞歸併檢測環。
 *
 * 取不到的 dom 錨點有 fallback 就退回 fallback，沒有就整個省略 —— 骨架少一個框，
 * 好過畫一個位置錯誤的框。
 */
export const resolvePonderAnchors = (
    anchors: Record<string, PonderAnchorSource>,
    { readRect, viewport }: ResolveContext,
): Record<string, PonderRect> => {
    const resolved: Record<string, PonderRect> = {};
    const visiting = new Set<string>();

    const resolveOne = (name: string): PonderRect | null => {
        if (name in resolved) {
            return resolved[name];
        }
        if (visiting.has(name)) {
            throw new Error(`[ponder] derived anchor cycle: ${[...visiting, name].join(' -> ')}`);
        }

        const source = anchors[name];
        if (!source) {
            return null;
        }

        visiting.add(name);
        let rect: PonderRect | null = null;

        if (source.kind === 'dom') {
            rect = readRect(source.selector)
                ?? (source.fallback ? viewportRectToPx(source.fallback, viewport) : null);
        } else if (source.kind === 'synthetic') {
            rect = viewportRectToPx(source.rect, viewport);
        } else if (source.kind === 'relative') {
            const base = resolveOne(source.from);
            if (base) {
                rect = relativeRectToPx(base, source.rect);
            }
        } else {
            const base = resolveOne(source.from);
            if (base) {
                if (source.at && source.size) {
                    const point = anchorPointToPx(source.at, { ...resolved, [source.from]: base });
                    rect = point
                        ? {
                            left: point.x - source.size.width / 2,
                            top: point.y - source.size.height / 2,
                            width: source.size.width,
                            height: source.size.height,
                        }
                        : null;
                } else {
                    const expand = source.expand ?? {};
                    const left = expand.left ?? 0;
                    const right = expand.right ?? 0;
                    const top = expand.top ?? 0;
                    const bottom = expand.bottom ?? 0;
                    rect = {
                        left: base.left - left,
                        top: base.top - top,
                        width: base.width + left + right,
                        height: base.height + top + bottom,
                        // 外擴出來的框沿用來源的圓角：滑軌是按鈕往左長出來的，形狀同源。
                        ...(base.radius ? { radius: base.radius } : {}),
                    };
                }
            }
        }

        visiting.delete(name);
        if (rect) {
            // 宣告的圓角優先於量到的：synthetic 錨點沒有可量的物件，膠囊得自己說自己是膠囊。
            resolved[name] = source.radius ? { ...rect, radius: source.radius } : rect;
        }
        return rect;
    };

    Object.keys(anchors).forEach(resolveOne);
    return resolved;
};
