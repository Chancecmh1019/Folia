import React from 'react';
import { useTranslation } from 'react-i18next';
import { anchorPointToPx } from '../../utils/ponder/resolvePonderAnchors';
import type { PonderStageScreen } from '../../utils/ponder/ponderStageLayout';
import type { PonderAnchorSource, PonderRect, PonderTimelinePlan } from '../../types/ponder';
import type { PonderStageNodes } from './ponderStageNodes';
import PonderFocusFrame from './PonderFocusFrame';
import { PonderKeyCombo } from './PonderKeyCap';

// src/components/ponder/PonderActors.tsx
// 畫面上會動的那幾個：聚焦框、游標、按下時的擴散圈、按鍵膠片。
//
// 全部預渲染在 opacity 0 並登記進節點表，由時間線按絕對時間點亮 —— 元件本身不隨播放
// 重渲染一次。膠片一個步驟一個節點，這樣時間線能按 step.id 精確找到演員。
// 字幕不在這裡：它固定在畫面下方那一塊，見 PonderCaptionBlock。

/** 寫了 at: 'bottom' 的按鍵膠片，離畫面底邊這麼遠。 */
const BOTTOM_KEYS_INSET_PX = 98;

type PonderActorsProps = {
    plan: PonderTimelinePlan;
    rects: Record<string, PonderRect>;
    anchors: Record<string, PonderAnchorSource>;
    nodes: PonderStageNodes;
    /** 骨架畫在上面的那塊屏。 */
    screen: PonderStageScreen;
};

const argumentLabels: Readonly<Record<string, string>> = { zh: '參數', ja: '引数', ko: '인수' };

const PonderActors: React.FC<PonderActorsProps> = ({ plan, rects, anchors, nodes, screen }) => {
    const { i18n } = useTranslation();
    const language = (i18n.resolvedLanguage ?? i18n.language ?? 'en').toLowerCase().split('-')[0];
    const keypressSteps = plan.entries.filter(entry => entry.step.kind === 'keypress');

    return (
        // z-40：壓在骨架之上。整層 pointer-events-none，不擋任何點選。
        <div className="pointer-events-none absolute inset-0 z-40" aria-hidden="true">
            <PonderFocusFrame plan={plan} rects={rects} anchors={anchors} nodes={nodes} screen={screen} />

            {keypressSteps.map(({ step }) => {
                if (step.kind !== 'keypress') return null;
                const point = step.at === 'bottom'
                    ? { x: screen.left + screen.width / 2, y: screen.top + screen.height - BOTTOM_KEYS_INSET_PX }
                    : anchorPointToPx(step.at, rects);
                return (
                    <div
                        key={step.id}
                        ref={node => {
                            if (node) nodes.keyChips.set(step.id, node);
                            else nodes.keyChips.delete(step.id);
                        }}
                        className="absolute flex -translate-x-1/2 gap-1"
                        style={point ? { left: point.x, top: point.y, opacity: 0 } : { opacity: 0 }}
                    >
                        {step.keys.map(key => (
                            <PonderKeyCombo key={key} combo={key === 'Argument' ? argumentLabels[language] ?? key : key} accent="var(--st-accent)" surface="var(--st-card)" text="var(--st-t1)" />
                        ))}
                    </div>
                );
            })}

            {/* 游標。transform 由時間線寫，這裡只給初始形態。 */}
            <div
                ref={node => { nodes.cursor = node; }}
                className="absolute left-0 top-0"
                style={{ transform: 'translate(-100px, -100px)' }}
            >
                <div
                    ref={node => { nodes.cursorRing = node; }}
                    className="absolute -left-4 -top-4 h-8 w-8 rounded-full border-2 border-[var(--st-accent)]"
                    style={{ opacity: 0 }}
                />
                <svg width="20" height="20" viewBox="0 0 20 20" className="relative -left-1 -top-1 drop-shadow">
                    <path d="M3 2 L3 15 L7 11.5 L9.5 17 L12 16 L9.5 10.5 L14.5 10.5 Z" fill="var(--st-accent)" stroke="var(--st-pv)" strokeWidth="1" />
                </svg>
            </div>
        </div>
    );
};

export default PonderActors;
