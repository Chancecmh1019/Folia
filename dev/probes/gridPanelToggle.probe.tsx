import React, { useState } from 'react';
import '../../src/i18n/config';
import GridPanelToggleIndicator from '../../src/library/suites/grid/shared/GridPanelToggleIndicator';
import type { ProbeDefinition } from './definition';
// dev/probes/gridPanelToggle.probe.tsx

/**
 * Grid 頂部標題的面板開關提示。
 *
 * 這個東西存在的原因是發現性：面板從左側切入，但標題看起來只是標題，大量使用者沒發現能點。
 * 需要在真實瀏覽器裡確認三件事，單測都蓋不住：
 *
 * 1. hover 整塊標題時，"展開/收起"文案從圖示右邊推出來——靠命名 group
 *    `group/grid-title` 跨元件邊界生效，Tailwind v4 的語法必須用真實產物驗證。
 * 2. 首次進入的一次性提示動畫跑完會自己停，之後交還給 hover 控制，不留殘影。
 * 3. StrictMode 下 effect 雙呼叫不會把提示吃掉（初始化讀的是 useState 的惰性值）。
 *
 * 提示只彈一次，所以帶一個重置按鈕：清掉 localStorage 的 key 並強制重掛。
 */
const HINT_STORAGE_KEY = 'folia:gridPanelToggleHintSeen';

const TitleBlock: React.FC<{ label: string; isDaylight: boolean }> = ({ label, isDaylight }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div
            className="rounded-3xl p-8"
            style={{
                backgroundColor: isDaylight ? '#e4e4e7' : '#18181b',
                ['--bg-color' as string]: isDaylight ? '#e4e4e7' : '#18181b',
                ['--text-primary' as string]: isDaylight ? '#18181b' : '#e4e4e7',
            }}
        >
            <div className="mb-4 text-[11px] opacity-50" style={{ color: 'var(--text-primary)' }}>
                {label}
            </div>
            <div
                onClick={() => setIsOpen(current => !current)}
                data-probe-title-block={label}
                className="group/grid-title mx-auto flex w-fit cursor-pointer select-none flex-col items-center rounded-2xl px-5 py-2 backdrop-blur-md transition-all hover:scale-[1.01] active:scale-98"
                style={{
                    backgroundColor: 'color-mix(in srgb, var(--bg-color) 20%, transparent)',
                    color: 'var(--text-primary)',
                }}
            >
                <h2 className="flex items-center justify-center gap-1.5 text-lg font-bold tracking-tight">
                    夏日的告別
                    <GridPanelToggleIndicator isOpen={isOpen} />
                </h2>
                <p className="mt-0.5 text-xs opacity-50">28 首歌曲</p>
            </div>
        </div>
    );
};

const ProbeBody: React.FC = () => {
    const [mountKey, setMountKey] = useState(0);

    return (
        <div className="flex flex-col gap-6 p-8">
            <button
                type="button"
                data-probe-reset-hint
                className="w-fit rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                onClick={() => {
                    localStorage.removeItem(HINT_STORAGE_KEY);
                    setMountKey(current => current + 1);
                }}
            >
                重置首次提示並重掛
            </button>
            <div key={mountKey} className="flex flex-col gap-6">
                <TitleBlock label="dark" isDaylight={false} />
                <TitleBlock label="daylight" isDaylight />
            </div>
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'gridPanelToggle',
    title: 'Grid 標題·左側面板開關提示',
    description: '方向圖示、hover 推出的"展開/收起"文案，以及首次進入時的一次性提示動畫',
    Component: ProbeBody,
};

export default probe;
