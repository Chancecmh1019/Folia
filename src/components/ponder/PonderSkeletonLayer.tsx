import React from 'react';
import type { PonderAnchorRole, PonderAnchorSource, PonderRect } from '../../types/ponder';
import type { PonderStageNodes } from './ponderStageNodes';
import PonderSurfaceContents from './PonderSurfaceContents';

// src/components/ponder/PonderSkeletonLayer.tsx
// 骨架：每個解析出來的錨點畫一個框。
//
// 框本身是靜態的 —— 位置在進入瞬間量一次就定了。會動的只有每個框裡那層高亮填充，
// 由時間線的 highlight 步驟驅動，所以它要把自己登記進節點表。
//
// 按角色分別畫，而不是清一色的圓角矩形：一塊純色方塊讀起來是「一塊色」，
// 而帶標題欄和幾行佔位內容的面才讀得出是「一個面板」。這是骨架能不能替代真實介面的關鍵。
//
// 入場按宣告順序錯開落位（CSS 裡的 ponder-skeleton-in）。宣告 startsHidden 的框不參與 ——
// 它們是某個動作的結果，要等時間線的 reveal 步驟才出現，一進場就擺著的話，
// 「按 S 開啟命令面板」就成了旁白。
//
// 錨點的名字不在這裡畫：字幕講到哪個錨點，聚焦框就帶著它的名字落過去（PonderFocusFrame）。

type PonderSkeletonLayerProps = {
    rects: Record<string, PonderRect>;
    anchors: Record<string, PonderAnchorSource>;
    nodes: PonderStageNodes;
    theme?: { accentColor?: string };
    isDaylight: boolean;
};

const PonderSkeletonLayer: React.FC<PonderSkeletonLayerProps> = ({
    rects,
    anchors,
    nodes,
    theme,
    isDaylight,
}) => {
    const accent = theme?.accentColor || (isDaylight ? '#27272a' : '#fafafa');
    const outline = isDaylight ? 'rgba(24, 24, 27, 0.22)' : 'rgba(255, 255, 255, 0.24)';
    const face = isDaylight ? 'rgba(24, 24, 27, 0.04)' : 'rgba(255, 255, 255, 0.05)';
    const line = isDaylight ? 'rgba(24, 24, 27, 0.1)' : 'rgba(255, 255, 255, 0.1)';

    const shapeFor = (role: PonderAnchorRole) => {
        // region 只是一塊幾何：它身處的 synthetic surface 已經把真實控制元件畫出來了，
        // 再套一層描邊就是同一個東西畫兩遍，兩層邊框互相壓著。
        if (role === 'region') {
            return { className: 'absolute overflow-hidden rounded-lg', style: {} as React.CSSProperties };
        }
        if (role === 'marker') {
            return { className: 'absolute', style: { backgroundColor: accent, opacity: 0.35 } };
        }
        if (role === 'rail') {
            return {
                className: 'absolute rounded-full border border-dashed',
                style: { borderColor: outline, backgroundColor: face },
            };
        }
        if (role === 'surface') {
            // 描邊走 inset box-shadow 而不是 border：surface 裡的合成介面全按百分比定位，
            // 1px 的 border 會把內容盒縮掉 1px，裡面每個元素都和自己的錨點差這 1px。
            return {
                className: 'absolute overflow-hidden rounded-xl',
                style: { boxShadow: `inset 0 0 0 1px ${outline}`, backgroundColor: face },
            };
        }
        return { className: 'absolute overflow-hidden rounded-lg border', style: { borderColor: outline, backgroundColor: face } };
    };

    return (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {Object.entries(rects).map(([name, rect], index) => {
                const source = anchors[name];
                const role: PonderAnchorRole = source?.role ?? 'control';
                const shape = shapeFor(role);
                // 量到了真實圓角就照搬，角色自帶的那套圓角只是沒量到時的兜底。
                const radiusStyle = rect.radius ? { borderRadius: rect.radius } : {};
                const startsHidden = Boolean(source?.startsHidden);
                // 錯開的上限壓在 0.32s：錨點多的頁面不該讓最後一個框姍姍來遲。
                const entranceDelay = `${Math.min(index * 45, 320)}ms`;

                return (
                    <div
                        key={name}
                        ref={node => {
                            if (node) nodes.boxes.set(name, node);
                            else nodes.boxes.delete(name);
                        }}
                        data-ponder-anchor={name}
                        data-ponder-anchor-role={role}
                        data-ponder-anchor-hidden={startsHidden || undefined}
                        className={`${shape.className}${startsHidden ? '' : ' ponder-skeleton-in'}`}
                        style={{
                            ...shape.style,
                            ...radiusStyle,
                            left: rect.left,
                            top: rect.top,
                            width: rect.width,
                            height: rect.height,
                            ...(startsHidden ? { opacity: 0 } : { animationDelay: entranceDelay }),
                        }}
                    >
                        {role === 'surface' && (
                            <PonderSurfaceContents
                                kind={source?.surfaceKind}
                                accent={accent}
                                line={line}
                                outline={outline}
                                registerStateNode={(state, node, options) => {
                                    let stateNodes = nodes.surfaceStates.get(name);
                                    if (!stateNodes) {
                                        stateNodes = new Map();
                                        nodes.surfaceStates.set(name, stateNodes);
                                    }
                                    if (node) stateNodes.set(state, { node, replaces: options?.replaces ?? false });
                                    else stateNodes.delete(state);
                                }}
                            />
                        )}
                        <div
                            ref={node => {
                                if (node) {
                                    nodes.highlights.set(name, node);
                                } else {
                                    nodes.highlights.delete(name);
                                }
                            }}
                            className="absolute inset-0"
                            style={{ backgroundColor: accent, opacity: 0, ...radiusStyle }}
                        />
                    </div>
                );
            })}
        </div>
    );
};

export default PonderSkeletonLayer;
