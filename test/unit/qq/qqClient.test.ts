import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/qq/qqClient.test.ts
// QQ 音樂音源模組的 client 入口（sources/qq/client/index.ts）交回的 disposer：模組停用時，core 模組裡每小時一次的會話
// 續期定時器跟著停，不再去問已經關掉的埠，也不會把只用於匹配的音源的後端拉起來。folium 是替身。

const HOUR = 60 * 60 * 1000;

afterEach(() => {
    vi.useRealTimers();
});

describe('QQ client entry', () => {
    it('hands back a disposer that stops the hourly session refresh', async () => {
        vi.useFakeTimers();
        vi.resetModules();
        const { default: activate } = await import('../../../sources/qq/client/index');
        const { keepQqSessionFresh } = await import('../../../sources/qq/core/qqSessionRefresh');
        const calls: unknown[][] = [];
        const page = new Map<string, unknown>([['cookie', 'uin=1; qm_keyst=fixture']]);
        const folium = {
            modId: 'qq',
            rpc: {
                call: vi.fn(async (...args: unknown[]) => { calls.push(args); throw new Error('closed'); }),
                on: () => () => undefined,
            },
            i18n: { key: (key: string) => key, text: (key: string) => key },
            sources: {
                register: () => () => undefined,
                error: (code: string, message: string) => Object.assign(new Error(message), { code }),
                pageStore: () => ({
                    get: (key: string) => page.get(key),
                    set: (key: string, value: unknown) => { page.set(key, value); },
                    delete: (key: string) => { page.delete(key); },
                    has: (key: string) => page.has(key),
                }),
            },
            lyrics: { isPureMusicText: () => false },
        };
        const dispose = activate(folium as never);
        expect(dispose).toBeTypeOf('function');

        keepQqSessionFresh();
        await vi.advanceTimersByTimeAsync(HOUR);
        const whileRunning = calls.length;
        expect(whileRunning).toBeGreaterThan(0);

        dispose();
        calls.length = 0;
        await vi.advanceTimersByTimeAsync(3 * HOUR);
        expect(calls).toEqual([]);
    });
});
