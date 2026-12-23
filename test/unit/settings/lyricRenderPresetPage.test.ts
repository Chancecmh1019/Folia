// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { LYRIC_RENDER_QUALITY_STORAGE_KEY } from '@/utils/lyricRenderQuality';

vi.mock('@/components/modal/settings/pages/settingsPageContext', () => ({
    useSettingsPage: () => ({ isElectron: false }),
}));

let host: HTMLDivElement;
let root: Root | undefined;
const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    localStorage.removeItem(LYRIC_RENDER_QUALITY_STORAGE_KEY);
    delete actEnvironment.IS_REACT_ACT_ENVIRONMENT;
});

it('selects a preset, preserves manual changes, and restores them when the graphics settings reopen', async () => {
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.removeItem(LYRIC_RENDER_QUALITY_STORAGE_KEY);
    const mount = async () => {
        const { default: i18n } = await import('@/i18n/config');
        await i18n.changeLanguage('en');
        const { default: GraphicsPage } = await import('@/components/modal/settings/pages/GraphicsPage');
        host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
        await act(async () => root?.render(React.createElement(GraphicsPage)));
    };
    const row = (name: string) => host.querySelector(`[data-settings-row="${name}"]`)!;
    const preset = () => row('lyricRenderPreset');
    const button = (container: Element, label: string) => [...container.querySelectorAll('button')]
        .find(node => node.textContent === label)!;
    const stored = () => JSON.parse(localStorage.getItem(LYRIC_RENDER_QUALITY_STORAGE_KEY) ?? 'null');
    const click = async (node: HTMLElement) => {
        await act(async () => node.click());
    };
    await mount();
    expect(button(preset(), 'Balanced').getAttribute('aria-pressed')).toBe('true');
    await click(button(preset(), 'Economy'));
    expect(stored()).toEqual({ scale: 0.75, antialias: 'off' });
    await click(button(preset(), 'Detail'));
    expect(stored()).toEqual({ scale: 1.5, antialias: 'on' });
    await click(button(row('lyricRenderScale'), '2×'));
    expect(stored()).toEqual({ scale: 2, antialias: 'on' });
    expect(preset().textContent).toContain('Custom resolution and anti-aliasing');
    expect(preset().querySelector('[aria-pressed="true"]')).toBeNull();

    await act(async () => root?.unmount());
    root = undefined;
    host.remove();
    vi.resetModules();
    await mount();
    expect(preset().textContent).toContain('Custom resolution and anti-aliasing');
    expect(button(row('lyricRenderScale'), '2×').getAttribute('aria-pressed')).toBe('true');
    await click(button(preset(), 'Balanced'));
    expect(stored()).toEqual({ scale: 1, antialias: 'auto' });
}, 30_000);
