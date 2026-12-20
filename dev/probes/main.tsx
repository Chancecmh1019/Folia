import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import '../../src/index.css';
import type { ProbeDefinition } from './definition';
import { PROBES, PROBE_LIST } from './registry';
// dev/probes/main.tsx

/**
 * 元件探針的掛載入口，同時是 Playwright component testing 的 gallery。
 *
 * 存在的理由：這個儲存庫沒有 jsdom/RTL 元件測試環境，而實際踩到的坑（層疊命中測試、
 * Tailwind v4 語法、StrictMode 雙呼叫）全都只在真實瀏覽器裡才暴露。探針提供的是
 * 真實 vite + 真實 Tailwind + StrictMode 的最小宿主，能單獨掛一個元件反覆戳。
 *
 * 一個頁面兩個門面：
 * - 給人看：`?probe=<id>` 掛單個探針，預設時列出全部。
 * - 給測試用：`window.mount` / `window.unmount`，由 @playwright/test 的內建 mount
 *   fixture 驅動。契約見 node_modules/playwright-core/lib/tools/skills/
 *   playwright-component-testing/references/gallery-spec.md。
 *
 * 不另起一個 gallery 頁，是因為 StrictMode、index.css、registry 這套宿主只該有一份；
 * 兩個頁面各維護一份遲早會漂移。
 *
 * StrictMode 是刻意開的：effect 雙呼叫引發的 bug 只有在這裡才復現。
 */
const ProbeIndex: React.FC = () => (
    <div className="mx-auto max-w-2xl p-10 font-sans text-zinc-100">
        <h1 className="mb-1 text-xl font-bold">Component Probes</h1>
        <p className="mb-6 text-sm text-zinc-400">在 URL 上加 ?probe=&lt;id&gt; 掛載單個元件。</p>
        <ul className="flex flex-col gap-3">
            {PROBE_LIST.map(probe => (
                <li key={probe.id}>
                    <a
                        className="block rounded-xl border border-white/10 bg-white/5 p-4 transition-colors hover:bg-white/10"
                        href={`?probe=${probe.id}`}
                    >
                        <span className="block text-sm font-semibold">{probe.title}</span>
                        <span className="mt-1 block text-xs text-zinc-400">{probe.description}</span>
                        <code className="mt-2 block text-[11px] text-zinc-500">?probe={probe.id}</code>
                    </a>
                </li>
            ))}
            {PROBE_LIST.length === 0 && <li className="text-sm text-zinc-400">還沒有探針。</li>}
        </ul>
    </div>
);

const rootEl = document.getElementById('root')!;
let root: Root | undefined;

/**
 * 複用同一個 root。gallery 契約要求 `component.update(props)` 能在不重新掛載的前提下換 props，
 * 靠的就是 React 對同一個 root 做協調；每次重建 root 會把元件內部狀態清掉，update() 就退化成
 * 重新掛載了。
 *
 * flushSync 是為了讓渲染期拋的錯同步冒出來 —— 否則 window.mount 會先 resolve，錯誤再被 React
 * 吞進 console，測試那頭只能看到「元素找不到」這種毫無線索的失敗。
 */
const render = (probe: ProbeDefinition | undefined, props?: Record<string, unknown>) => {
    // 現有探針都不收 props（場景寫死在探針裡）。props 通道留給「同一個探針跑標量引數掃描」
    // 這類用法，所以這裡放寬型別而不是改 ProbeDefinition 去逼所有探針宣告 props。
    const Component = probe?.Component as React.ComponentType<Record<string, unknown>> | undefined;
    root ??= createRoot(rootEl);
    flushSync(() => {
        root!.render(
            <React.StrictMode>
                <div className="min-h-screen bg-zinc-900" data-probe-id={probe?.id ?? ''}>
                    {Component ? <Component {...props} /> : <ProbeIndex />}
                </div>
            </React.StrictMode>,
        );
    });
};

declare global {
    interface Window {
        mount: (params: { story: string; props?: Record<string, unknown> }) => Promise<void>;
        unmount: () => Promise<void>;
    }
}

// story id 沿用探針 id（fmTab、settingsNavigation……）。gallery 自己擁有解析，不必套
// Playwright 文件裡那套 `src/` 路徑約定 —— 那樣只會讓 spec 裡的標識憑空變長。
window.mount = async ({ story, props }) => {
    const probe = PROBES[story];
    if (!probe) {
        throw new Error(`[Probe] Unknown story "${story}". Available: ${PROBE_LIST.map(p => p.id).join(', ')}`);
    }
    render(probe, props);
};

window.unmount = async () => {
    root?.unmount();
    root = undefined;
};

const requestedId = new URLSearchParams(window.location.search).get('probe');
const selected = requestedId ? PROBES[requestedId] : undefined;

if (requestedId && !selected) {
    console.error(`[Probe] Unknown probe "${requestedId}". Available: ${PROBE_LIST.map(p => p.id).join(', ')}`);
}

render(selected);
