import { afterEach, describe, expect, it } from 'vitest';
import { getMachiDegrade, reportMachiDegrade, subscribeMachiDegrade, withdrawMachiDegrade } from '@/components/visualizer/machi/degradeStatus';

// test/unit/visualizer/machi/degradeStatus.test.ts
// 町景自動降級壓了幾格的報告：幾個執行時並存時取壓得最多的那個，撤掉的不算（預覽執行時不報，見 createMachiRuntime.ts）。

const a = {};
const b = {};

describe('machi degrade status', () => {
    afterEach(() => {
        withdrawMachiDegrade(a);
        withdrawMachiDegrade(b);
    });

    it('shows the most any runtime has stepped down, whichever reported last', () => {
        expect(getMachiDegrade()).toBe(0);
        reportMachiDegrade(a, 2);
        reportMachiDegrade(b, 0);
        expect(getMachiDegrade()).toBe(2);
        reportMachiDegrade(b, 3);
        expect(getMachiDegrade()).toBe(3);
        withdrawMachiDegrade(b);
        expect(getMachiDegrade()).toBe(2);
    });

    it('tells listeners only when something changed', () => {
        let calls = 0;
        const stop = subscribeMachiDegrade(() => { calls += 1; });
        reportMachiDegrade(a, 1);
        reportMachiDegrade(a, 1);
        withdrawMachiDegrade(b);
        stop();
        expect(calls).toBe(1);
    });
});
