import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppViewStore, type CommandFilterHandle } from '../../../src/stores/useAppViewStore';

// test/unit/stores/commandFilterRegistration.test.ts
// 三個網格在切換檢視時以不確定的順序裝卸，註冊所有權的交接規則必須自己成立，
// 不能依賴「誰先誰後」。

const handle = (name: string): CommandFilterHandle => ({
    getQuery: () => name,
    setQuery: vi.fn(),
    getAnchor: () => null,
});

describe('command filter registration', () => {
    beforeEach(() => {
        useAppViewStore.setState({ commandFilter: null, isCommandFilterOpen: false });
    });

    it('hands ownership to the latest registrant', () => {
        const first = handle('first');
        const second = handle('second');

        useAppViewStore.getState().registerCommandFilter(first);
        useAppViewStore.getState().registerCommandFilter(second);

        expect(useAppViewStore.getState().commandFilter).toBe(second);
    });

    it('ignores a teardown from an owner that has already been replaced', () => {
        const outgoing = handle('outgoing');
        const incoming = handle('incoming');

        const releaseOutgoing = useAppViewStore.getState().registerCommandFilter(outgoing);
        useAppViewStore.getState().registerCommandFilter(incoming);
        // 舊網格的清理晚於新網格的註冊——React 解除安裝順序不保證，這裡必須無害。
        releaseOutgoing();

        expect(useAppViewStore.getState().commandFilter).toBe(incoming);
    });

    it('clears the open flag when the owner goes away', () => {
        const only = handle('only');
        const release = useAppViewStore.getState().registerCommandFilter(only);
        useAppViewStore.getState().setIsCommandFilterOpen(true);

        release();

        expect(useAppViewStore.getState().commandFilter).toBeNull();
        expect(useAppViewStore.getState().isCommandFilterOpen).toBe(false);
    });

    it('counts requests so two in a row both land', () => {
        const before = useAppViewStore.getState().commandPaletteRequest.seq;

        useAppViewStore.getState().requestCommandPalette('filter');
        useAppViewStore.getState().requestCommandPalette('filter');

        expect(useAppViewStore.getState().commandPaletteRequest).toEqual({ seq: before + 2, kind: 'filter' });
    });
});
