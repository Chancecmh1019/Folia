import React, { Suspense } from 'react';
import type { ProbeDefinition } from './definition';

// dev/probes/bravaisPerf.probe.tsx
// bravais 效能探針的登記（B12a）。主體在 bravais-perf/ 裡，按需載入：探針 registry 是 eager glob，這裡若靜態 import
// BravaisStage，bravais.css / wall.css 會進入每一個探針頁面（包括別的元件用例的截圖）。
// 用法、URL 引數與換機實測步驟見 dev/probes/bravais-perf/README.md。

const BravaisPerfProbe = React.lazy(() => import('./bravais-perf/BravaisPerfProbe'));

const BravaisPerfProbeEntry: React.FC = () => (
    <Suspense fallback={null}>
        <BravaisPerfProbe />
    </Suspense>
);

const definition: ProbeDefinition = {
    id: 'bravaisPerf',
    title: 'Bravais · 效能探針（真實 stage）',
    description: '真實 BravaisStage + 合成首頁 / 集合層，底下可掛繪光 visualizer；條目數 × 透光三檔 × 每塊窗數 × 場景（靜止 / 大範圍拖動 / 小範圍拖動 / 整面翻牌 / 連續放大 / 換頁籤）'
        + '自動跑並匯出 JSON。引數：items= looks= windows= scenarios= blur= repeats= seconds= vis= quality= text= fps= autorun=1（見 bravais-perf/README.md）',
    Component: BravaisPerfProbeEntry,
};

export default definition;
