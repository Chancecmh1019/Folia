import { describe, expect, it } from 'vitest';
import { COMMAND_PALETTE_COMMANDS, getAvailableCommandPaletteCommands, getCommandPaletteMatches } from '../../../src/components/command-palette/commandRegistry';
import { getCommandPrimaryTerm } from '../../../src/components/command-palette/search/commandSearchIndex';
import { PINYIN_BY_PHRASE } from 'virtual:folia-command-pinyin';
import { assertExecuteShortcutsArePrefixFree } from '../../../src/components/command-palette/executeShortcuts';
import en from '../../../src/i18n/locales/en';
import zhTW from '@/i18n/locales/zh-TW';
import { buildSuiteChromeCommands } from '../../../src/components/command-palette/commands/suiteChromeCommands';
import { listLibrarySuites } from '../../../src/library/registry';
import { findKeywordOffenders, findUntranslatedCommands, listStaticCommands } from './commandContractChecks';

// test/unit/command-palette/commandRegistryContract.test.ts
// Guards the registry invariants a refactor must not silently break: id set, landing-list
// order, and per-command translation coverage across every shipped locale.
// B2: the library suites' chrome actions (manifest `chromeActions`) are commands too, but they are
// installed into the list at app startup rather than declared statically, so the contract enumerates
// them itself from the registry. No shipped suite declares any yet; the same checks run over a fixture
// suite in suiteChromeCommands.test.ts.

const LOCALES = { en, 'zh-TW': zhTW } as const;

// The chrome commands every available suite declares, built the way the app installs them
// (library/app/installLibrarySuiteChromeCommands), checked alongside the static list.
const SUITE_CHROME_COMMANDS = buildSuiteChromeCommands(listLibrarySuites());
const CONTRACT_COMMANDS = [
    ...COMMAND_PALETTE_COMMANDS.filter(command => command.scope !== 'suite-chrome'),
    ...SUITE_CHROME_COMMANDS,
];

// Static commands resolve their text through commandPalette.commands.<id>. Runtime commands
// (queue songs) carry song metadata and must never be treated as translation keys; hidden
// commands (mode carriers such as execute mode) are never listed, so they need neither.
const staticCommands = listStaticCommands(CONTRACT_COMMANDS);

describe('command palette registry contract', () => {
    it('opens the desktop AI provider flow at its anchor on the AI service page', async () => {
        const command = COMMAND_PALETTE_COMMANDS.find(item => item.id === 'settings-ai-provider')!;
        expect(command.platform).toEqual(['electron']);
        expect(command.settingsTarget).toEqual({ subview: 'ai', anchorId: 'electronSettings' });
        const opened: unknown[][] = [];
        await command.execute('', { settings: { openSettings: (...args: unknown[]) => opened.push(args) } } as unknown as Parameters<typeof command.execute>[1]);
        expect(opened).toEqual([['options', 'ai', null, 'electronSettings']]);
    });

    it('keeps command ids unique', () => {
        const seen = new Map<string, number>();
        CONTRACT_COMMANDS.forEach(command => {
            seen.set(command.id, (seen.get(command.id) ?? 0) + 1);
        });

        expect([...seen.entries()].filter(([, count]) => count > 1)).toEqual([]);
    });

    it('keeps the registered command order stable', () => {
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toMatchSnapshot();
    });

    it('enumerates the chrome actions the available suites declare (bravais only: grid and TUI declare none)', () => {
        // B6 起 bravais 進 registry，這裡列出它在 manifest 裡宣告的外觀動作（`bravais-<動作 id>`）。
        expect(SUITE_CHROME_COMMANDS.map(command => command.id)).toEqual([
            'bravais-seam-full',
            'bravais-seam-spine',
            'bravais-seam-hide',
            'bravais-seam-here',
            'bravais-list',
            // B9：首頁本地的目錄樹面板（批次模式）。
            'bravais-directory',
            'bravais-locate-playing',
            // B6b③ 透光：迴圈檔位、每塊多開 / 少開一個窗。
            'bravais-wall-look',
            'bravais-more-windows',
            'bravais-fewer-windows',
        ]);
        expect(staticCommands).toEqual(expect.arrayContaining(SUITE_CHROME_COMMANDS));
    });

    it.each(Object.keys(LOCALES))('translates every static command in %s', localeName => {
        const locale = LOCALES[localeName as keyof typeof LOCALES];
        const missing = findUntranslatedCommands(CONTRACT_COMMANDS, locale);

        expect(missing).toEqual([]);
    });

    it('keeps coexisting execute shortcuts unique and prefix-free', () => {
        expect(() => assertExecuteShortcutsArePrefixFree(CONTRACT_COMMANDS)).not.toThrow();
    });

    it('withholds execute shortcuts from irreversible commands', () => {
        // Anything here either cannot be undone, spends money or network, or wants a confirmation
        // step; a single keystroke must never be enough to trigger them.
        const guarded = [
            'playback-clear-queue',
            'desktop-toggle-wallpaper-mode',
            'settings-obs-copy-css',
            'sync-now',
            'desktop-toggle-lyric-api',
            'theme-generate-current',
        ];

        const leaked = COMMAND_PALETTE_COMMANDS
            .filter(command => guarded.includes(command.id) && command.executeShortcut)
            .map(command => command.id);

        expect(leaked).toEqual([]);
    });

    // 舊規則是「每條命令必須寫有中文關鍵詞和拉丁關鍵詞」，那是在檢索完全依賴手寫關鍵詞的年代
    // 用形狀去逼近意圖。現在拼音由建置期生成、本地化標題恆定入索引，形狀規則既過時又會阻止清理，
    // 所以換成三條直接檢查**結果**的規則。

    it('keeps keywords free of generated pinyin and of title restatements', () => {
        // 遷移從此自我保持：誰再往 keywords 裡手寫一份能被生成出來的拼音，這條就會紅。
        // 規則本體（含「照抄標題只對純 ASCII 關鍵詞成立」的理由）搬到了 commandContractChecks 的
        // findKeywordOffenders，好讓外觀動作的夾具跑同一套檢查。
        const offenders = findKeywordOffenders(CONTRACT_COMMANDS, LOCALES, zhTW, PINYIN_BY_PHRASE);

        expect(offenders).toEqual([]);
    });

    it('reaches every static command from a Latin-only keyboard', () => {
        // 舊的「必須有拉丁關鍵詞」真正想保證的東西：不會中文輸入也能把每條命令搜出來。
        // 直接驗結果，而不是驗有沒有那個欄位。
        // 總體用「無 context 時實際可用的命令」，而不是全部靜態命令：少數命令的 isAvailable
        // 在沒有 context 時刻意返回 false（playback-fm-mode、playback-station-mode），它們壓根不進
        // 可用集，搜不到是門控的結果而不是檢索的缺陷。
        const reachablePopulation = getAvailableCommandPaletteCommands()
            .filter(command => command.textSource !== 'runtime' && !command.hidden);

        const unreachable = reachablePopulation
            .filter(command => {
                const term = getCommandPrimaryTerm(COMMAND_PALETTE_COMMANDS, command);
                if (!/^[\x20-\x7e]+$/.test(term)) {
                    return true;
                }
                return !getCommandPaletteMatches(term).some(match => match.command.id === command.id);
            })
            .map(command => command.id);

        expect(unreachable).toEqual([]);
    });

    it('gives every static command a non-empty primary term', () => {
        // UI 上那個等寬提示 chip 和「全部命令」的點選回填都讀它；空串會渲染出一個空徽章。
        const empty = staticCommands
            .filter(command => !getCommandPrimaryTerm(CONTRACT_COMMANDS, command))
            .map(command => command.id);

        expect(empty).toEqual([]);
    });
});
