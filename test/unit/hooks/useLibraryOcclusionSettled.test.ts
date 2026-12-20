// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_OCCLUSION_SETTLE_MS, useLibraryOcclusionSettled } from '@/hooks/useLibraryOcclusionSettled';

// test/unit/hooks/useLibraryOcclusionSettled.test.ts
// 遮擋穩定標記的時序（B6b）：進入要等首頁淡入結束（LIBRARY_OCCLUSION_SETTLE_MS），離開在同一次渲染裡立即為 false。

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
/** 每次渲染記下 hook 的返回值；最後一項就是當前值。 */
let renders: boolean[];

const Probe = ({ isOccludingHome }: { isOccludingHome: boolean }) => {
    renders.push(useLibraryOcclusionSettled(isOccludingHome));
    return null;
};

const render = (isOccludingHome: boolean) => {
    act(() => root.render(createElement(Probe, { isOccludingHome })));
};
const advance = (ms: number) => {
    act(() => { vi.advanceTimersByTime(ms); });
};
const current = () => renders[renders.length - 1];

beforeEach(() => {
    vi.useFakeTimers();
    renders = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
});

describe('useLibraryOcclusionSettled', () => {
    it('covers at least the home fade-in', () => {
        expect(LIBRARY_OCCLUSION_SETTLE_MS).toBeGreaterThanOrEqual(250);
    });

    it('stays false until the occlusion has held for the settle delay', () => {
        render(false);
        expect(current()).toBe(false);

        render(true);
        expect(current()).toBe(false);
        advance(LIBRARY_OCCLUSION_SETTLE_MS - 1);
        expect(current()).toBe(false);
        advance(1);
        expect(current()).toBe(true);
    });

    it('drops to false in the very render the occlusion ends, without waiting for an effect', () => {
        render(true);
        advance(LIBRARY_OCCLUSION_SETTLE_MS);
        expect(current()).toBe(true);

        const before = renders.length;
        render(false);
        // 條件變 false 的第一次渲染就已經是 false（visualizer 在這次提交裡就重新掛載）。
        expect(renders[before]).toBe(false);
        expect(renders.slice(before).every(value => value === false)).toBe(true);
    });

    it('waits the full delay again on re-entry and restarts when the occlusion flickers', () => {
        render(true);
        advance(LIBRARY_OCCLUSION_SETTLE_MS);
        render(false);

        render(true);
        expect(current()).toBe(false);
        advance(LIBRARY_OCCLUSION_SETTLE_MS - 10);
        render(false);
        render(true);
        advance(LIBRARY_OCCLUSION_SETTLE_MS - 10);
        expect(current()).toBe(false);
        advance(10);
        expect(current()).toBe(true);
    });

    it('never settles while nothing occludes (grid, TUI, translucent looks)', () => {
        render(false);
        advance(LIBRARY_OCCLUSION_SETTLE_MS * 10);
        expect(renders.every(value => value === false)).toBe(true);
    });
});
