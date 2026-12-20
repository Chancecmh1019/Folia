import { describe, expect, it } from 'vitest';
import { resolveBravaisBackStep } from '@/library/suites/bravais/bravaisBack';

// test/unit/library/bravais/bravaisBack.test.ts
// 左上角隱藏式返回的去處（設計稿 §7.5）：不在首頁根層時與縫裡的 ‹ 同一個返回（先面板、再表單、再退層），
// 首頁根層有歌時回到播放頁，沒有歌時不顯示。

const base = { hasPanel: false, hasForm: false, canLeaveLayer: false, hasPlayer: false };

describe('resolveBravaisBackStep', () => {
    it('closes an open panel first, then a collection form, then leaves the layer', () => {
        expect(resolveBravaisBackStep({ ...base, hasPanel: true, hasForm: true, canLeaveLayer: true, hasPlayer: true })).toBe('panel');
        expect(resolveBravaisBackStep({ ...base, hasForm: true, canLeaveLayer: true, hasPlayer: true })).toBe('form');
        expect(resolveBravaisBackStep({ ...base, canLeaveLayer: true, hasPlayer: true })).toBe('layer');
        // 集合層上沒有歌也照樣是層返回。
        expect(resolveBravaisBackStep({ ...base, canLeaveLayer: true })).toBe('layer');
    });

    it('at the home root returns to the player only with a song, otherwise hides', () => {
        expect(resolveBravaisBackStep({ ...base, hasPlayer: true })).toBe('player');
        expect(resolveBravaisBackStep(base)).toBeNull();
        // 首頁的目錄樹面板開著：先關面板（縫裡有 ‹），與有沒有歌無關。
        expect(resolveBravaisBackStep({ ...base, hasPanel: true })).toBe('panel');
    });
});
