import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import ActiveGridMarker from '../../src/library/suites/grid/shared/ActiveGridMarker';
import type { ProbeDefinition } from './definition';
// dev/probes/activeGridMarker.probe.tsx

/**
 * 「哪一層網格是當前那層」這個標記本身。移形換影的測量靠它把範圍關在活動網格里 ——
 * 出棧的舊網格在退出動畫期間還留在 DOM 裡、卡片屬性一模一樣，不限範圍就會量到舊網格的
 * 卡片，飛行目標就飛到上一頁去了。
 *
 * 這裡掛的是真實機制：AnimatePresence + useIsPresent + 標記元素，只不過網格是假的兩塊
 * 方塊。要看的是「兩層同時在 DOM 裡時，標記只在一層裡，而且是新的那層」。
 */

const FakeGrid: React.FC<{ label: string; color: string }> = ({ label, color }) => {
    return (
        <motion.div
            data-probe-grid={label}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.8, ease: 'linear' } }}
            style={{
                position: 'fixed',
                left: 0,
                top: 120,
                width: 400,
                height: 300,
                background: color,
                color: '#fff',
                fontSize: 20,
                padding: 16,
            }}
        >
            <ActiveGridMarker />
            {label}
        </motion.div>
    );
};

const ActiveGridMarkerProbe: React.FC = () => {
    const [level, setLevel] = React.useState(0);
    const colors = ['#1971c2', '#2f9e44', '#e8590c'];

    return (
        <div className="min-h-screen bg-zinc-900 p-8 text-zinc-200">
            <button
                type="button"
                data-probe-action="push"
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold"
                onClick={() => setLevel(value => value + 1)}
            >
                推入下一層網格
            </button>
            <p className="mt-3 text-xs text-zinc-400">
                當前層：<span data-probe-level={level}>{level}</span>
                {' · '}斷言寫在 spec 裡，直接從 DOM 查標記與網格數量（渲染期讀 DOM 只會讀到上一幀）。
            </p>

            <AnimatePresence initial={false}>
                <FakeGrid key={level} label={`grid-${level}`} color={colors[level % colors.length]} />
            </AnimatePresence>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'activeGridMarker',
    title: '活動網格標記（移形換影的測量範圍）',
    description: '兩層網格同時在 DOM 裡時，data-folia-active-grid 只落在正在進入的那一層上。',
    Component: ActiveGridMarkerProbe,
};

export default definition;
