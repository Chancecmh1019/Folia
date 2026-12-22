import React, { useState } from 'react';
import '../../src/i18n/config';
import PonderHost from '../../src/components/ponder/PonderHost';
import { Tooltip } from '../../src/components/modal/settings/kit/Tooltip';
import { usePonderStore } from '../../src/stores/usePonderStore';
import type { PonderHintVisibility } from '../../src/types/ponder';
import type { Theme } from '../../src/types';
import type { ProbeDefinition } from './definition';
// dev/probes/ponderHint.probe.tsx

/**
 * 思索的進入鏈路：懸停提示膠囊 + 長按 G。
 *
 * 這條鏈路單測蓋不住，因為它整個建立在真實指標事件、WAAPI 動畫和「不產生 React 重渲染」
 * 這三件只有瀏覽器裡才成立的事情上。需要在真實瀏覽器裡確認：
 *
 * 1. 懸停滿 600ms 才出膠囊，不到就不出。
 * 2. 膠囊真的不可點選（pointer-events: none），點它命中的是底下的東西。
 * 3. 長按 G 不到 400ms 鬆手會取消，擦除回彈；按滿才開教程層。
 * 4. 輸入框裡按 G 什麼都不發生。
 * 5. 三檔可見性裡的「關閉」連提示都不出。
 * 6. 移動 100 次指標，PonderHost 的渲染次數不變 —— 游標座標全程走 MotionValue。
 * 7. 指標停在帶懸停說明（設定 kit 的 Tooltip）的東西上時，說明出來、膠囊讓開；按住 G 說明收起，膠囊帶著進度回來。
 *
 * 真實目標（側欄開關）只在播放頁存在，所以這裡放一個帶同樣 data-testid 的替身，
 * 讓登入檔裡的 panel-slide 能命中。
 */
const VISIBILITIES: PonderHintVisibility[] = ['always', 'unseen', 'off'];

/** 骨架、指向線和高亮都吃強調色，給一個便於在真實主題下核對觀感。 */
const PROBE_THEME = { accentColor: '#f43f5e' } as Theme;

const ProbeBody: React.FC = () => {
    const visibility = usePonderStore(state => state.ponderHintVisibility);
    const setVisibility = usePonderStore(state => state.setPonderHintVisibility);
    const openNavigation = usePonderStore(state => state.openNavigation);
    const hoveredTargetId = usePonderStore(state => state.hoveredTargetId);
    const hasSession = usePonderStore(state => state.session !== null);
    const [clicks, setClicks] = useState(0);

    return (
        <div
            className="flex min-h-screen flex-col gap-6 p-8"
            style={{
                ['--text-primary' as string]: '#e4e4e7',
                ['--text-secondary' as string]: '#a1a1aa',
            }}
        >
            <div className="flex flex-wrap items-center gap-2">
                {VISIBILITIES.map(value => (
                    <button
                        key={value}
                        type="button"
                        data-probe-visibility={value}
                        onClick={() => setVisibility(value)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                            visibility === value
                                ? 'border-emerald-400/40 bg-emerald-400/20 text-emerald-200'
                                : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                        }`}
                    >
                        {value}
                    </button>
                ))}
                <button
                    type="button"
                    data-probe-clear-seen
                    onClick={() => {
                        localStorage.removeItem('folia_ponder_seen');
                        location.reload();
                    }}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                    清掉已看過並重載
                </button>
                <button
                    type="button"
                    data-probe-open-navigation
                    onClick={openNavigation}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                    開啟幫助導航頁
                </button>
            </div>

            {/* Playwright 讀這幾個屬性，不必去猜內部狀態。 */}
            <div
                data-probe-state
                data-probe-hovered={hoveredTargetId ?? ''}
                data-probe-session={hasSession ? 'open' : ''}
                data-probe-clicks={clicks}
                className="text-xs text-zinc-400"
            >
                hovered: {hoveredTargetId ?? '—'} · session: {hasSession ? 'open' : 'closed'} · clicks: {clicks}
            </div>

            {/* 側欄開關的替身：同樣的 data-testid，登入檔按它命中 panel-slide。
                外層 div 對應真實結構裡那個帶入場動畫的 motion.div，內層 button 是錨點。 */}
            <div className="flex items-center gap-8">
                <div
                    data-testid="panel-toggle"
                    className="w-20 flex justify-end"
                    onClick={() => setClicks(current => current + 1)}
                >
                    <div className="relative h-12 w-12">
                        <button
                            type="button"
                            className="absolute inset-0 rounded-full border border-white/15 bg-white/10 text-zinc-200"
                        >
                            ‹
                        </button>
                    </div>
                </div>

                <span className="text-xs text-zinc-500">← 懸停這裡 600ms</span>
            </div>

            {/* 右側控制面板的替身：同樣的 data-testid，登入檔按它命中 side-panel。裡面一條帶懸停說明的來源，
                和本地頁籤「資訊」裡的來源一樣。 */}
            <div data-testid="unified-panel-surface" className="w-64 rounded-xl border border-white/15 bg-white/5 p-4 text-sm text-zinc-200">
                <Tooltip text="檔案標籤：讀自音訊檔案裡寫的標籤" className="inline-block">
                    <span data-probe-tooltip-anchor>檔案標籤</span>
                </Tooltip>
            </div>

            <div className="flex flex-col gap-2">
                <label className="text-xs text-zinc-400" htmlFor="probe-input">
                    輸入框裡按 G 應該什麼都不發生
                </label>
                <input
                    id="probe-input"
                    data-probe-input
                    className="w-64 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none"
                    placeholder="在這裡打字"
                />
            </div>

            <PonderHost theme={PROBE_THEME} isDaylight={false} />
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'ponderHint',
    title: '思索·懸停提示與長按 G',
    description: '600ms 懸停出膠囊、400ms 長按進教程、輸入框裡停用、三檔可見性，以及游標跟隨不觸發重渲染',
    Component: ProbeBody,
};

export default probe;
