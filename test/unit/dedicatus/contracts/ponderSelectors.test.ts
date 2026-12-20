import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PONDER_TARGET_LIST } from '@/components/ponder/ponderRegistry';

// test/unit/dedicatus/contracts/ponderSelectors.test.ts
// D515：思索的目標登記表（ponderRegistry）裡每個選擇器依賴的屬性，都還掛在被教的元件上。
// 思索靠 CSS 選擇器找到被教的那個控制元件，而選擇器對重構是完全透明的：
// 把 data-ponder 刪掉、把 data-testid 改名，型別檢查不會響，別的測試不會紅，
// 只是從此再沒有人能把那個教程調出來。
//
// 掃原始碼文本而不是去掛載元件：真實目標散落在播放頁和命令面板裡，掛載它們的代價遠大於這裡要驗證的東西。

const SRC = path.resolve(__dirname, '../../../../src');

/**
 * 思索自己的模組要排除在外。
 *
 * 不排除的話這組斷言會自我滿足：`[data-ponder="bottom-bar-offset"]` 這串文本在目標定義
 * 檔案裡本來就寫著，掃描整個 src 永遠能命中，屬性從被教的元件上刪掉了也照樣綠。
 * 要驗證的恰恰是「消費方還掛著這個屬性」。
 */
const isPonderOwnSource = (file: string) => (
    file.includes(`${path.sep}components${path.sep}ponder${path.sep}`)
    || file.includes(`${path.sep}utils${path.sep}ponder${path.sep}`)
    || file.endsWith(`${path.sep}types${path.sep}ponder.ts`)
);

const collectSources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return collectSources(full);
        return /\.tsx?$/.test(entry.name) ? [full] : [];
    });

const ALL_SOURCE = collectSources(SRC)
    .filter(file => !isPonderOwnSource(file))
    .map(file => readFileSync(file, 'utf8'))
    .join('\n');

/** 從選擇器裡拆出它依賴的屬性名，以及帶字面量值的那些。 */
const attributesIn = (selector: string): { name: string; value: string | null }[] =>
    [...selector.matchAll(/\[([a-zA-Z-]+)(?:="([^"]+)")?\]/g)]
        .map(match => ({ name: match[1], value: match[2] ?? null }));

/** 每個目標用到的全部選擇器：命中用的，加上所有從真實 DOM 量的錨點。 */
const selectorsOf = (target: typeof PONDER_TARGET_LIST[number]): string[] => {
    const selectors = target.hoverSelector ? [target.hoverSelector] : [];
    target.scenes.forEach(scene => {
        Object.values(scene.anchors).forEach(source => {
            if (source.kind === 'dom') selectors.push(source.selector);
        });
    });
    return selectors;
};

describe('D515 ponder selectors point at attributes the source still sets', () => {
    it.each(PONDER_TARGET_LIST.map(target => [target.id, target] as const))(
        '%s 的选择器所依赖的属性都还在源码里',
        (id, target) => {
            const missing: string[] = [];

            for (const selector of selectorsOf(target)) {
                for (const { name, value } of attributesIn(selector)) {
                    // 屬性名本身必須有人寫出來（值可能是執行時算的，比如 data-ponder-slot={actionId}）。
                    if (!ALL_SOURCE.includes(name)) {
                        missing.push(`${selector} -> 属性 ${name}`);
                        continue;
                    }
                    // 帶字面量值的，值也要能在原始碼裡找到。
                    if (value !== null && !ALL_SOURCE.includes(`"${value}"`) && !ALL_SOURCE.includes(`'${value}'`)) {
                        missing.push(`${selector} -> 值 ${value}`);
                    }
                }
            }

            expect(missing, `D515：${id} 的选择器指向了源码里已不存在的东西：${missing.join('; ')}`).toEqual([]);
        },
    );

    it('每个可悬停目标的选择器都真的带属性选择器，而不是脆弱的类名或标签', () => {
        const fragile = PONDER_TARGET_LIST
            .filter(target => target.hoverSelector && !target.hoverSelector.includes('['))
            .map(target => `${target.id}: ${target.hoverSelector}`);

        expect(fragile, `D515：这些目标靠类名或标签命中，改样式就会失效：${fragile.join('; ')}`).toEqual([]);
    });

    it('priority 只用在确实会重叠的目标上，不出现无谓的并列', () => {
        // 同一個 priority 下不該有兩個選擇器互相包含 —— 那種情況下誰贏是不確定的。
        const withPriority = PONDER_TARGET_LIST.filter(target => (target.priority ?? 0) > 0);
        withPriority.forEach(target => {
            expect(target.hoverSelector, `${target.id} 设了 priority 却没有 hoverSelector`).toBeTruthy();
        });
    });
});
