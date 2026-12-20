import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/library/registry';

// test/unit/library/tuiAvailability.test.ts
// 真實 entry 與 eager-glob registry 的開發驗證門控；覆寫 test.env 後重新裝配，不用假 manifest 替代行為。
// 與 registry.test 一樣先在模組裝載階段轉換預設網格的依賴，避免全量併發時首次轉換佔用單項行為的計時。

afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
});

describe('TUI development validation availability', () => {
    it.each([
        { name: 'a missing opt-in', dev: true, flag: undefined, enabled: false },
        { name: 'an explicit false opt-in', dev: true, flag: 'false', enabled: false },
        { name: 'DEV and an explicit true opt-in', dev: true, flag: 'true', enabled: true },
        { name: 'production even with the opt-in true', dev: false, flag: 'true', enabled: false },
    ])('resolves $name', async ({ dev, flag, enabled }) => {
        vi.resetModules();
        vi.stubEnv('DEV', dev);
        vi.stubEnv('PROD', !dev);
        vi.stubEnv('VITE_LIBRARY_TUI', flag);
        const { default: tui } = await import('@/library/suites/tui/entry');
        const registry = await import('@/library/registry');

        expect(tui.available).toBe(enabled);
        expect(Object.keys(tui.surfaces).sort()).toEqual(enabled ? ['account', 'artist', 'collection', 'home'] : []);
        // bravais（B6 起）不受 TUI 的開關影響，始終在。
        expect(registry.listLibrarySuites().map(suite => suite.id)).toEqual(enabled ? ['grid', 'bravais', 'tui'] : ['grid', 'bravais']);
        expect(registry.hasLibrarySuite('tui')).toBe(enabled);

        for (const surface of ['home', 'collection', 'artist'] as const) {
            const grid = registry.resolveLibrarySurface(surface, 'grid');
            const resolved = registry.resolveLibrarySurface(surface, 'tui');
            if (enabled) {
                expect(resolved.suiteId).toBe('tui');
                expect(resolved.component).toBe(tui.surfaces[surface]!.component);
                expect(resolved.component).not.toBe(grid.component);
            } else {
                expect(resolved).toBe(grid);
                expect(resolved.isFallback).toBe(false);
                // 關閉的 TUI 和任意未知 id 共享實際 grid 結果，不能重新引入無界快取物件。
                for (let index = 0; index < 100; index += 1) {
                    expect(registry.resolveLibrarySurface(surface, `unknown-suite-${index}`)).toBe(resolved);
                }
            }
        }
        // account surface：A6 起 TUI 有自己的（啟用時解析到 TUI，不是回退）；關閉時與網格共用同一個解析結果。
        const gridAccount = registry.resolveLibrarySurface('account', 'grid');
        const tuiAccount = registry.resolveLibrarySurface('account', 'tui');
        if (enabled) {
            expect(tuiAccount.suiteId).toBe('tui');
            expect(tuiAccount.isFallback).toBe(false);
            expect(tuiAccount.component).toBe(tui.surfaces.account!.component);
            expect(tuiAccount.component).not.toBe(gridAccount.component);
        } else {
            expect(tuiAccount).toBe(gridAccount);
            expect(tuiAccount.suiteId).toBe('grid');
            expect(tuiAccount.isFallback).toBe(false);
        }
    });
});
