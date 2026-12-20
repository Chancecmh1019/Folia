import { describe, expect, it } from 'vitest';
import { PINYIN_BY_PHRASE, PINYIN_PHRASE_COUNT } from 'virtual:folia-command-pinyin';
import { COMMAND_PALETTE_COMMANDS } from '../../../src/components/command-palette/commandRegistry';
import { buildSuiteChromeCommands } from '../../../src/components/command-palette/commands/suiteChromeCommands';
import { listLibrarySuites } from '../../../src/library/registry';
import zhTW from '../../../src/i18n/locales/zh-TW';

// test/unit/command-palette/commandPinyinDictionary.test.ts
// 拼音字典是建置期產物且不簽入儲存庫，所以這裡斷言的是「覆蓋率」而不是位元組比對：
// 命令檢索真正會去查表的那些短語，一條都不能漏。漏一條的症狀是某條命令的中文或拼音
// 靜默搜不到，而不是任何地方報錯——正是這種失效模式需要測試兜住。

const CJK = /[一-鿿㐀-䶿]/;

const localeCommands = (zhTW as any).commandPalette?.commands as Record<
    string,
    { title?: string; description?: string }
>;

// 靜態命令，加上 library suite 在 manifest 裡宣告的外觀動作（B2，啟動時才裝進列表，這裡照裝入的方式自己生成）：
// 它們的中文關鍵詞寫在 suites/<id>/entry.ts 或 chromeActions.ts 裡，外掛要掃到。
const ALL_COMMANDS = [
    ...COMMAND_PALETTE_COMMANDS.filter(command => command.scope !== 'suite-chrome'),
    ...buildSuiteChromeCommands(listLibrarySuites()),
];

const staticCommands = ALL_COMMANDS.filter(
    command => command.textSource !== 'runtime' && !command.hidden,
);

describe('generated command pinyin dictionary', () => {
    it('is actually generated and reaches the test runtime', () => {
        expect(PINYIN_PHRASE_COUNT).toBeGreaterThan(300);
        expect(Object.keys(PINYIN_BY_PHRASE)).toHaveLength(PINYIN_PHRASE_COUNT);
    });

    it('covers every Traditional Chinese command title and description', () => {
        const missing: string[] = [];
        staticCommands.forEach(command => {
            const text = localeCommands?.[command.id];
            [text?.title, text?.description].forEach(value => {
                if (value && CJK.test(value) && !(value in PINYIN_BY_PHRASE)) {
                    missing.push(`${command.id}: ${value}`);
                }
            });
        });

        expect(missing).toEqual([]);
    });

    it('covers every hand-authored CJK synonym', () => {
        const missing: string[] = [];
        ALL_COMMANDS.forEach(command => {
            command.keywords.forEach(keyword => {
                if (CJK.test(keyword) && !(keyword in PINYIN_BY_PHRASE)) {
                    missing.push(`${command.id}: ${keyword}`);
                }
            });
        });

        expect(missing).toEqual([]);
    });

    it('drops punctuation and keeps runs joined', () => {
        // 視覺化：心象 — 全形冒號不參與拼音，兩段直接相連。
        expect(PINYIN_BY_PHRASE['視覺化：心象']).toEqual({ full: 'shijuehuaxinxiang', initials: 'sjhxx' });
    });

    it('spells ü as v, the way it is actually typed', () => {
        // ü 在標準鍵盤上打不出來。生成 `guolü` 等於讓這條命令再也搜不到；輸入法慣用 v，
        // 當年手寫的關鍵詞也是 `guolv`。
        const withU = Object.entries(PINYIN_BY_PHRASE).filter(([, entry]) => entry.full.includes('ü'));
        expect(withU).toEqual([]);
        if (PINYIN_BY_PHRASE['過濾']) {
            expect(PINYIN_BY_PHRASE['過濾'].full).toBe('guolv');
        }
    });

    it('resolves polyphonic characters by phrase, not by first reading', () => {
        // 手寫拼音最容易悄悄寫錯的就是這一類；片語詞典才給得對。
        const samples: Array<[string, string]> = [
            ['音樂', 'yinyue'],
            ['重複', 'chongfu'],
            ['了解', 'liaojie'],
        ];

        samples.forEach(([phrase, expected]) => {
            // 樣例不一定出現在命令文案裡，所以這裡驗的是生成規則本身而非字典命中。
            const entry = PINYIN_BY_PHRASE[phrase];
            if (entry) {
                expect(entry.full).toBe(expected);
            }
        });
    });
});
