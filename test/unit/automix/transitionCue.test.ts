import { describe, expect, it, vi, afterEach } from 'vitest';
import {
    announceTransition,
    getActiveTransitionCue,
    shouldDrawCue,
    subscribeToTransitionCue,
    whyCueNotDrawn,
} from '@/services/automix/transitionCue';

// test/unit/automix/transitionCue.test.ts
// 一次混音有兩個畫法（螢幕中央的圓環、now playing 卡片的邊框），而哪一個在場是會在混音中途變的：
// 首頁和歌詞頁之間來回、或者動卡片自己的設定。cue 是廣播出來的、不重播，所以中途掛載的那個必須
// 能問出「現在有什麼在跑、跑到哪了」，否則這次混音剩下的時間裡它什麼都不畫。

const CUE = { seconds: 10, crossover: 0.55, periodSec: 0.5 };

afterEach(() => {
    announceTransition(null);
    vi.restoreAllMocks();
});

// 兩個畫法共用的那一條規則。寫在這裡而不是各自元件裡，因為兩邊只在「用哪個開關」
// 上不一樣，其餘全是這次過渡自己的屬性。
describe('shouldDrawCue', () => {
    it('开关开着、不是纯淡化、又够长才画', () => {
        expect(shouldDrawCue(CUE, true, 'ring')).toBe(true);
    });

    it('开关关着就不画', () => {
        expect(shouldDrawCue(CUE, false, 'ring')).toBe(false);
    });

    // 遙控視窗要的正是這一條（它不走這個函式），而螢幕上不能把交叉淡化說成混音。
    it('标了 plain 的不画，开关开着也不画', () => {
        expect(shouldDrawCue({ ...CUE, plain: true }, true, 'ring')).toBe(false);
    });

    it('短于 5 秒的不画', () => {
        expect(shouldDrawCue({ ...CUE, seconds: 4.9 }, true, 'ring')).toBe(false);
        expect(shouldDrawCue({ ...CUE, seconds: 5 }, true, 'ring')).toBe(true);
    });

    // 廣播是發給所有人的，演示只欠一個人。沒有收件人的時候，另一個畫法只要碰巧開著，就會在
    // 鄰居的開關被撥動時跟著重放一遍——兩個開關看起來就是一個。
    it('演示只有收件人自己画', () => {
        expect(shouldDrawCue({ ...CUE, preview: 'ring' }, true, 'ring')).toBe(true);
        expect(shouldDrawCue({ ...CUE, preview: 'ring' }, true, 'card')).toBe(false);
        expect(shouldDrawCue({ ...CUE, preview: 'card' }, true, 'card')).toBe(true);
        expect(shouldDrawCue({ ...CUE, preview: 'card' }, true, 'ring')).toBe(false);
    });

    // 真交接沒有收件人，兩個都畫。
    it('真交接两个画法都画', () => {
        expect(shouldDrawCue(CUE, true, 'ring')).toBe(true);
        expect(shouldDrawCue(CUE, true, 'card')).toBe(true);
    });
});

describe('getActiveTransitionCue', () => {
    it('是 null 直到有混音开始', () => {
        expect(getActiveTransitionCue()).toBeNull();
    });

    it('报出正在跑的那次，以及已经走过多久', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
        announceTransition(CUE);

        now.mockReturnValue(4_000);
        expect(getActiveTransitionCue()).toEqual({ cue: CUE, elapsedMs: 3_000 });
    });

    it('settle 之后回到 null', () => {
        announceTransition(CUE);
        announceTransition(null);
        expect(getActiveTransitionCue()).toBeNull();
    });

    // 沒有 settle 的路徑是存在的（被打斷時那條 null 走的是音訊鏈），所以過期要自己認出來，
    // 不能讓中途掛載的畫法撿到一次早就結束的混音、從頭畫一遍。
    it('自己的时钟跑完之后就算没有 settle 也是 null', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        announceTransition(CUE);

        now.mockReturnValue(9_999);
        expect(getActiveTransitionCue()).not.toBeNull();
        now.mockReturnValue(10_000);
        expect(getActiveTransitionCue()).toBeNull();
    });

    // 讀它不該有副作用：呼叫方是在 render 階段的 useState 初值裡讀的。
    it('读两次结果一样', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        announceTransition(CUE);
        now.mockReturnValue(2_000);
        expect(getActiveTransitionCue()).toEqual(getActiveTransitionCue());
    });

    it('广播照旧到得了订阅者', () => {
        const seen: unknown[] = [];
        const off = subscribeToTransitionCue(cue => seen.push(cue));
        announceTransition(CUE);
        announceTransition(null);
        off();
        expect(seen).toEqual([CUE, null]);
    });
});

// 設定頁撥開關時會廣播一條 preview 當場演示。它和真交接共用這一條通道，而通道上記著的
// 「正在跑的是哪一次」是所有中途接手的畫法唯一的依據——被一條十秒的演示蓋掉之後，接手的
// 那個會照演示的長度畫一條和音訊對不上的進度條。遙控視窗早就單獨擋了 preview，這裡擋的是
// active 那一半。
describe('演示不盖真交接', () => {
    const PREVIEW = { ...CUE, preview: 'ring' } as const;

    it('真混音正在跑时，演示既不记也不广播', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        announceTransition(CUE);

        now.mockReturnValue(3_000);
        const seen: unknown[] = [];
        const off = subscribeToTransitionCue(cue => seen.push(cue));
        announceTransition(PREVIEW);
        off();

        expect(seen).toEqual([]);
        expect(getActiveTransitionCue()).toEqual({ cue: CUE, elapsedMs: 3_000 });
    });

    it('真交接反过来永远盖得掉演示', () => {
        announceTransition(PREVIEW);
        announceTransition(CUE);
        expect(getActiveTransitionCue()?.cue).toBe(CUE);
    });

    it('上一条演示跑完之后，下一条演示照常', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        announceTransition(PREVIEW);

        now.mockReturnValue(10_000);
        announceTransition(PREVIEW);
        expect(getActiveTransitionCue()?.cue).toBe(PREVIEW);
    });

    it('真混音跑完之后不再挡演示', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        announceTransition(CUE);

        now.mockReturnValue(10_000);
        announceTransition(PREVIEW);
        expect(getActiveTransitionCue()?.cue).toBe(PREVIEW);
    });
});

// 兩個畫法不畫時什麼都不說，「從沒見過動畫」的報告在任何日誌裡都找不到原因；會話把這句話寫進日誌。
describe('whyCueNotDrawn', () => {
    it('能画的混音没有理由', () => {
        expect(whyCueNotDrawn(CUE)).toBeNull();
        expect(whyCueNotDrawn({ ...CUE, seconds: 5 })).toBeNull();
    });

    it('说出普通淡入淡出和太短这两种不画', () => {
        expect(whyCueNotDrawn({ ...CUE, plain: true })).toBe('a plain fade, not a mix');
        expect(whyCueNotDrawn({ ...CUE, seconds: 3.2 })).toBe('3.20s, under the 5s worth drawing');
    });

    it('和 shouldDrawCue 的判断一致', () => {
        for (const cue of [CUE, { ...CUE, plain: true as const }, { ...CUE, seconds: 2 }]) {
            expect(shouldDrawCue(cue, true, 'ring')).toBe(whyCueNotDrawn(cue) === null);
        }
    });
});
