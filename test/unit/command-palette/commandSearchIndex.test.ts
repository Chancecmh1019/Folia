import { describe, expect, it } from 'vitest';
import {
    findCommandsByTrigger,
    getCommandPrimaryTerm,
    getCommandSearchIndex,
} from '../../../src/components/command-palette/search/commandSearchIndex';
import { COMMAND_PALETTE_COMMANDS } from '../../../src/components/command-palette/commandRegistry';
import { PINYIN_BY_PHRASE } from 'virtual:folia-command-pinyin';
import type { CommandPaletteCommand } from '../../../src/components/command-palette/types';

// test/unit/command-palette/commandSearchIndex.test.ts
// 索引的建置與快取。檢索行為本身由 commandRegistry.test.ts 覆蓋；這裡只管索引的形狀、
// 快取的失效條件，以及 primaryTerm 這條取代 keywords[0] 的回退鏈。

const commands = COMMAND_PALETTE_COMMANDS;
const entryFor = (id: string, locale = 'en') => getCommandSearchIndex(commands, locale).byId.get(id)!;

describe('command search index', () => {
    it('normalizes, dedupes and length-sorts triggers', () => {
        const entry = entryFor('settings-options');

        expect(entry.triggers.every(trigger => trigger === trigger.trim().toLowerCase())).toBe(true);
        expect(new Set(entry.triggers).size).toBe(entry.triggers.length);
        for (let i = 1; i < entry.triggers.length; i += 1) {
            expect(entry.triggers[i].length).toBeGreaterThanOrEqual(entry.triggers[i - 1].length);
        }
    });

    it('indexes generated pinyin and initials for a CJK synonym', () => {
        const entry = entryFor('settings-options');

        // '設定' 是手寫同義詞，它的全拼與首字母都來自建置期生成的字典，而不是手寫的。
        expect(entry.triggers).toContain('設定');
        expect(entry.triggers).toContain('sheding');
        expect(entry.initials).toContain('sd');
    });

    it('keeps title words out of the full-strength trigger set', () => {
        // 'Panel: queue' 切出的 queue 只能進扣分檔，否則它會和 queue 命令自己的同義詞打平，
        // 再由標題字典序決定勝負——輸入 queue 排第一的就成了面板。
        const panelQueue = entryFor('panel-queue');

        expect(panelQueue.titleWords).toContain('queue');
        expect(panelQueue.triggers).not.toContain('queue');
    });

    it('indexes the English title regardless of the active locale', () => {
        // 刪掉手寫英文別名後，中文介面下仍必須能用英文搜到。
        const inChinese = entryFor('playback-shuffle', 'zh-TW');
        expect([...inChinese.triggers, ...inChinese.titleWords]).toContain('shuffle');
    });

    it('adds the active locale title on top of English', () => {
        const inEnglish = entryFor('settings-options', 'en');
        const inChinese = entryFor('settings-options', 'zh-TW');

        expect(inChinese.triggers).toContain('開啟選項');
        expect(inEnglish.triggers).not.toContain('開啟選項');
    });

    it('keeps pinyin available even when the UI is English', () => {
        // 拼音是一條常開車道，與介面語言無關。
        const inEnglish = entryFor('settings-options', 'en');
        expect(inEnglish.triggers).toContain('sheding');
    });

    it('separates haystack fields so contains cannot straddle two of them', () => {
        const entry = entryFor('settings-options');
        expect(entry.haystack).toContain(' | ');
    });

    it('resolves a non-empty primary term for every static command', () => {
        const empty = commands
            .filter(command => command.textSource !== 'runtime' && !command.hidden)
            .filter(command => !getCommandPrimaryTerm(commands, command));

        expect(empty.map(command => command.id)).toEqual([]);
    });

    it('shows the English name as the hint, never generated pinyin', () => {
        // 真實迴歸：primaryTerm 原本取「最短的 ASCII 觸發詞」，而觸發詞按長度升序排，
        // 生成的拼音縮寫幾乎總是最短的那個，於是行上的提示 chip 顯示成了 fmms /
        // xuanzekeshihua / mg pv。提示詞必須是人能讀的英文，且打進去要能精確命中。
        const expected: Array<[string, string]> = [
            ['playback-volume', 'volume'],
            ['sleep-timer', 'sleep timer'],
            ['playback-fm-mode', 'personal fm mode'],
            ['visualizer-picker', 'pick a visualizer'],
            ['visualizer-sonnet', 'visualizer: sonnet'],
        ];

        expected.forEach(([id, term]) => {
            const command = commands.find(candidate => candidate.id === id)!;
            expect(getCommandPrimaryTerm(commands, command)).toBe(term);
        });
    });

    it('never surfaces a generated pinyin term as the hint', () => {
        const pinyinTerms = new Set<string>();
        Object.values(PINYIN_BY_PHRASE).forEach(entry => {
            pinyinTerms.add(entry.full);
            pinyinTerms.add(entry.initials);
        });

        const leaked = commands
            .filter(command => command.textSource !== 'runtime' && !command.hidden)
            .filter(command => {
                const term = getCommandPrimaryTerm(commands, command).replace(/\s+/g, '');
                return pinyinTerms.has(term);
            })
            .map(command => command.id);

        expect(leaked).toEqual([]);
    });

    it('falls back through ascii trigger, English title word, then id', () => {
        const withoutText: CommandPaletteCommand = {
            id: 'not-in-any-locale',
            group: 'settings',
            title: 'Nope',
            description: 'Nope',
            keywords: [],
            execute: () => true,
        };

        expect(getCommandPrimaryTerm([withoutText], withoutText)).toBe('not-in-any-locale');
    });

    it('reuses the index for the same array and locale, and rebuilds for another locale', () => {
        const first = getCommandSearchIndex(commands, 'en');
        expect(getCommandSearchIndex(commands, 'en')).toBe(first);
        expect(getCommandSearchIndex(commands, 'zh-TW')).not.toBe(first);

        // 換陣列例項就是換快取條目——WeakMap 會隨陣列一起回收。
        expect(getCommandSearchIndex([...commands], 'en')).not.toBe(first);
    });

    it('reuses the per-command entries across different command arrays', () => {
        // 這是條目快取存在的理由。可用集一變就是新陣列，索引必須重建；但條目內容只由命令自己的
        // 文案推導，與可用性無關，所以那 120 多條沒變的條目必須原樣複用，而不是重新推導一遍文本。
        const full = getCommandSearchIndex(commands, 'en');
        // 模擬一次可用性變化：掉了一條命令，於是是一個全新的陣列。
        const narrowed = getCommandSearchIndex(commands.slice(1), 'en');

        expect(narrowed).not.toBe(full);
        commands.slice(1).forEach(command => {
            expect(narrowed.byId.get(command.id)).toBe(full.byId.get(command.id));
        });
    });

    it('keeps entries separate per locale', () => {
        // 條目裡含當前語言的標題，所以不同語言之間絕不能複用同一個條目。
        const inEnglish = getCommandSearchIndex(commands, 'en');
        const inChinese = getCommandSearchIndex(commands, 'zh-TW');

        expect(inChinese.byId.get('settings-options')).not.toBe(inEnglish.byId.get('settings-options'));
    });

    it('rebuilds only the lookup tables when the available set changes', () => {
        // 用一個觀察得到的代理指標：重建後的索引裡，查詢表是新的物件，條目卻是同一批。
        const full = getCommandSearchIndex(commands, 'en');
        const narrowed = getCommandSearchIndex(commands.slice(0, -1), 'en');

        expect(narrowed.triggerIndex).not.toBe(full.triggerIndex);
        expect(narrowed.byId).not.toBe(full.byId);
        expect(narrowed.entries[0]).toBe(full.entries[0]);
    });

    it('maps a trigger back to its commands in registry order', () => {
        const found = findCommandsByTrigger(commands, 'queue');
        expect(found.map(command => command.id)).toContain('queue');

        const registryOrder = commands.map(command => command.id);
        const positions = found.map(command => registryOrder.indexOf(command.id));
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    });

    it('returns an empty list for an unknown trigger instead of throwing', () => {
        expect(findCommandsByTrigger(commands, 'definitely-not-a-trigger')).toEqual([]);
    });
});
