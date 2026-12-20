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
    title: 'Bravais · 性能探针（真实 stage）',
    description: '真实 BravaisStage + 合成首页 / 集合层，底下可挂绘光 visualizer；条目数 × 透光三档 × 每块窗数 × 场景（静止 / 大范围拖动 / 小范围拖动 / 整面翻牌 / 连续放大 / 换页签）'
        + '自动跑并导出 JSON。参数：items= looks= windows= scenarios= blur= repeats= seconds= vis= quality= text= fps= autorun=1（见 bravais-perf/README.md）',
    Component: BravaisPerfProbeEntry,
};

export default definition;
