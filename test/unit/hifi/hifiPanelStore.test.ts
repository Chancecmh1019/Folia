import { afterEach, describe, expect, it } from 'vitest';
import { closeHifiSignalPath, openHifiSignalPath, useHifiPanelStore } from '../../../src/components/hifi/hifiPanelStore';

// test/unit/hifi/hifiPanelStore.test.ts
// 訊號鏈路面板的開關：模組級的 open / close 和 store 自己的方法改的是同一份狀態。

afterEach(() => {
    closeHifiSignalPath();
});

describe('hifiPanelStore', () => {
    it('starts closed', () => {
        expect(useHifiPanelStore.getState().isSignalPathOpen).toBe(false);
    });

    it('opens and closes through the module-level helpers and the store methods alike', () => {
        openHifiSignalPath();
        expect(useHifiPanelStore.getState().isSignalPathOpen).toBe(true);
        useHifiPanelStore.getState().closeSignalPath();
        expect(useHifiPanelStore.getState().isSignalPathOpen).toBe(false);
        useHifiPanelStore.getState().openSignalPath();
        closeHifiSignalPath();
        expect(useHifiPanelStore.getState().isSignalPathOpen).toBe(false);
    });
});
