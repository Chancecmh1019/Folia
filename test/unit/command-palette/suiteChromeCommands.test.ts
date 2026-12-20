import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    COMMAND_PALETTE_COMMANDS,
    isCommandPaletteCommandEnabled,
    setSuiteChromeCommands,
} from '../../../src/components/command-palette/commandRegistry';
import { buildSuiteChromeCommands, type SuiteChromeDeclaration } from '../../../src/components/command-palette/commands/suiteChromeCommands';
import { assertExecuteShortcutsArePrefixFree, buildExecuteShortcutIndex, resolveExecuteShortcut } from '../../../src/components/command-palette/executeShortcuts';
import type { CommandPaletteCommand, CommandPaletteContext } from '../../../src/components/command-palette/types';
import type { AppView } from '../../../src/stores/useAppViewStore';
import type { LibrarySuiteChromeHandle } from '../../../src/library/core/suite/suiteChrome.contract';
import { installLibrarySuiteChromeCommands } from '../../../src/library/app/installLibrarySuiteChromeCommands';
import en from '../../../src/i18n/locales/en';
import zhTW from '../../../src/i18n/locales/zh-TW';
import { findKeywordOffenders, findUntranslatedCommands, withCommandText, type CommandText } from './commandContractChecks';

// test/unit/command-palette/suiteChromeCommands.test.ts
// suite 外觀動作的命令（B2）。生產 registry 裡還沒有 suite 宣告 chromeActions，所以這裡用測試夾具裡的假 suite：
// 命令按 manifest 生成（id 為 `<suiteId>-<動作 id>`）；只在所屬 suite 註冊著、首頁檢視、handler 說能做時可用；
// 裝進命令列表時檢查 id 唯一與執行鍵無字首衝突（衝突拋錯、列表不變）；契約檢查能列舉到這些動作。

const WALL: SuiteChromeDeclaration = {
    id: 'fixture-wall',
    chromeActions: [
        {
            id: 'seam-spine',
            title: 'Fold the seam to a spine',
            description: 'Collapse the info strip to its narrow spine',
            keywords: ['seam spine', 'collapse seam', '书脊'],
        },
        {
            id: 'locate-playing',
            title: 'Locate now playing',
            description: 'Bring the playing song into view',
            keywords: ['locate', 'now playing', '定位正在播放'],
            // 與 Lattice 的「聚焦當前歌曲」、播放頁的「封面」同鍵：作用範圍互斥。
            executeShortcut: 'c',
        },
    ],
};
const TILES: SuiteChromeDeclaration = {
    id: 'fixture-tiles',
    chromeActions: [
        { id: 'locate-playing', title: 'Locate', description: 'Locate the playing tile', keywords: ['locate tile'], executeShortcut: 'c' },
    ],
};

const handle = (suiteId: string, available: Record<string, boolean>): LibrarySuiteChromeHandle => ({
    suiteId,
    isAvailable: vi.fn((actionId: string) => available[actionId] ?? false),
    run: vi.fn((actionId: string) => available[actionId] ?? false),
});

// isAvailable / execute 只讀 scope（以及 lattice 定位命令讀的 shared.currentSong：有歌在放它才在），其餘名稱空間用不到。
const contextWith = (chrome: LibrarySuiteChromeHandle | null, view: AppView = 'home') => ({
    scope: { view, filter: null, grid: null, directory: null, artist: null, chrome },
    shared: { currentSong: { id: 1 } },
}) as unknown as CommandPaletteContext;

const commandOf = (commands: CommandPaletteCommand[], commandId: string) => commands.find(command => command.id === commandId)!;
const enabledIds = (commands: CommandPaletteCommand[], context: CommandPaletteContext) => commands
    .filter(command => isCommandPaletteCommandEnabled(command, context))
    .map(command => command.id);

afterEach(() => {
    setSuiteChromeCommands([]);
});

describe('suite chrome commands', () => {
    it('turns every declared action into a <suiteId>-<actionId> command in the suite-chrome scope', () => {
        const commands = buildSuiteChromeCommands([WALL, TILES, { id: 'fixture-plain' }]);
        expect(commands.map(command => command.id)).toEqual([
            'fixture-wall-seam-spine',
            'fixture-wall-locate-playing',
            'fixture-tiles-locate-playing',
        ]);
        expect(commands.every(command => command.scope === 'suite-chrome')).toBe(true);
        expect(commands.map(command => command.scopeOwner)).toEqual(['fixture-wall', 'fixture-wall', 'fixture-tiles']);
        expect(commandOf(commands, 'fixture-wall-seam-spine')).toMatchObject({
            title: 'Fold the seam to a spine',
            description: 'Collapse the info strip to its narrow spine',
            keywords: ['seam spine', 'collapse seam', '书脊'],
        });
        expect(commandOf(commands, 'fixture-wall-seam-spine').executeShortcut).toBeUndefined();
        expect(commandOf(commands, 'fixture-wall-locate-playing').executeShortcut).toBe('c');
    });

    it('is available only while its own suite is registered on home, and its handler says so', () => {
        const commands = buildSuiteChromeCommands([WALL, TILES]);

        expect(enabledIds(commands, contextWith(null))).toEqual([]);
        expect(enabledIds(commands, contextWith(handle('fixture-wall', { 'seam-spine': true })))).toEqual(['fixture-wall-seam-spine']);
        expect(enabledIds(commands, contextWith(handle('fixture-wall', { 'seam-spine': true, 'locate-playing': true }))))
            .toEqual(['fixture-wall-seam-spine', 'fixture-wall-locate-playing']);
        // 另一套 suite 的外觀在前臺：這套的動作一律不可用，哪怕動作 id 相同。
        expect(enabledIds(commands, contextWith(handle('fixture-tiles', { 'locate-playing': true })))).toEqual(['fixture-tiles-locate-playing']);
        // 外觀只在首頁檢視成立：離開首頁時（還沒來得及登出）也不提供。
        for (const view of ['player', 'lattice'] as const) {
            expect(enabledIds(commands, contextWith(handle('fixture-wall', { 'seam-spine': true }), view))).toEqual([]);
        }
        // 沒有 context（契約測試、固定命令選擇器）時不可用，與 grid / artist surface 的命令一致。
        expect(commandOf(commands, 'fixture-wall-seam-spine').isAvailable?.(undefined)).toBe(false);
    });

    it('runs the registered handler of its own suite and nothing else', async () => {
        const [spine] = buildSuiteChromeCommands([WALL]);
        const wall = handle('fixture-wall', { 'seam-spine': true });
        expect(await spine.execute('', contextWith(wall))).toBe(true);
        expect(wall.run).toHaveBeenCalledWith('seam-spine');

        const tiles = handle('fixture-tiles', { 'seam-spine': true });
        expect(await spine.execute('', contextWith(tiles))).toBe(false);
        expect(tiles.run).not.toHaveBeenCalled();
        expect(await spine.execute('', contextWith(null))).toBe(false);
    });

    it('resolves a shared execute key to the chrome command on home and to Lattice on the wall', () => {
        setSuiteChromeCommands(buildSuiteChromeCommands([WALL, TILES]));
        const keyed = COMMAND_PALETTE_COMMANDS.filter(command => (
            command.scope === 'suite-chrome' || command.id === 'lattice-focus-current'
        ));
        const resolveC = (context: CommandPaletteContext) => {
            const resolution = resolveExecuteShortcut(buildExecuteShortcutIndex(keyed.filter(command => isCommandPaletteCommandEnabled(command, context))), 'c');
            return resolution.status === 'exact' ? resolution.command.id : resolution.status;
        };

        const wall = handle('fixture-wall', { 'locate-playing': true });
        expect(resolveC(contextWith(wall))).toBe('fixture-wall-locate-playing');
        expect(resolveC(contextWith(handle('fixture-tiles', { 'locate-playing': true })))).toBe('fixture-tiles-locate-playing');
        expect(resolveC(contextWith(wall, 'lattice'))).toBe('lattice-focus-current');
    });
});

describe('installing suite chrome commands', () => {
    const staticIds = () => COMMAND_PALETTE_COMMANDS.filter(command => command.scope !== 'suite-chrome').map(command => command.id);

    it('appends them to the list and replaces the previous batch instead of duplicating it', () => {
        const before = COMMAND_PALETTE_COMMANDS.map(command => command.id);
        setSuiteChromeCommands(buildSuiteChromeCommands([WALL]));
        setSuiteChromeCommands(buildSuiteChromeCommands([WALL, TILES]));
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual([
            ...before,
            'fixture-wall-seam-spine',
            'fixture-wall-locate-playing',
            'fixture-tiles-locate-playing',
        ]);
        setSuiteChromeCommands([]);
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual(before);
    });

    it('lets suites share a key with each other and with the lattice / player commands, but not with anything else', () => {
        // 兩套 suite 都用 c，且與 lattice-focus-current（lattice）、panel-cover（player-surface）同鍵：互斥，允許。
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([WALL, TILES]))).not.toThrow();
    });

    it('throws on an execute key clash and leaves the list as it was', () => {
        const before = COMMAND_PALETTE_COMMANDS.map(command => command.id);
        const clash = (executeShortcut: string, suiteId = 'fixture-clash'): SuiteChromeDeclaration => ({
            id: suiteId,
            chromeActions: [{ id: 'act', title: 'Act', description: 'Act now', keywords: ['act'], executeShortcut }],
        });

        // 與全域性的「下一首」n 同鍵 / 互為字首：首頁上同時可用，衝突。
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([clash('n')]))).toThrow(/both use execute shortcut "n"/);
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([clash('nx')]))).toThrow(/is a prefix of/);
        // 同一套 suite 裡的兩條外觀動作同時可用，同鍵衝突。
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([{
            id: 'fixture-twice',
            chromeActions: [
                { id: 'one', title: 'One', description: 'First', keywords: ['one'], executeShortcut: 'zz' },
                { id: 'two', title: 'Two', description: 'Second', keywords: ['two'], executeShortcut: 'zz' },
            ],
        }]))).toThrow(/both use execute shortcut "zz"/);
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual(before);

        // 已經裝著一批時失敗，原來那批也保持不變。
        setSuiteChromeCommands(buildSuiteChromeCommands([WALL]));
        const installed = COMMAND_PALETTE_COMMANDS.map(command => command.id);
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([WALL, clash('q')]))).toThrow(/both use execute shortcut "q"/);
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual(installed);
    });

    it('throws when a generated id collides with an existing command', () => {
        // `artist` + `reload` 拼出來正是歌手頁的 artist-reload。
        expect(staticIds()).toContain('artist-reload');
        expect(() => setSuiteChromeCommands(buildSuiteChromeCommands([{
            id: 'artist',
            chromeActions: [{ id: 'reload', title: 'Reload', description: 'Reload it', keywords: ['reload'] }],
        }]))).toThrow(/Duplicate command id "artist-reload"/);
        expect(() => setSuiteChromeCommands([
            ...buildSuiteChromeCommands([WALL]),
            ...buildSuiteChromeCommands([WALL]),
        ])).toThrow(/Duplicate command id "fixture-wall-seam-spine"/);
    });

    it('installs what the real registry declares (B6: five bravais actions, B6b③: three see-through ones), idempotently', () => {
        const before = COMMAND_PALETTE_COMMANDS.map(command => command.id);
        installLibrarySuiteChromeCommands();
        installLibrarySuiteChromeCommands();
        const bravais = ['seam-full', 'seam-spine', 'seam-hide', 'seam-here', 'list', 'directory', 'locate-playing', 'wall-look', 'more-windows', 'fewer-windows'].map(id => `bravais-${id}`);
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual([...before, ...bravais]);
        setSuiteChromeCommands([]);
        expect(COMMAND_PALETTE_COMMANDS.map(command => command.id)).toEqual(before);
    });
});

describe('command contract over a fixture suite\'s chrome actions', () => {
    const commands = buildSuiteChromeCommands([WALL]);
    const TEXT: Record<string, Record<string, CommandText>> = {
        en: {
            'fixture-wall-seam-spine': { title: 'Seam: spine', description: 'Fold the info strip into a spine' },
            'fixture-wall-locate-playing': { title: 'Locate now playing', description: 'Bring the playing song into view' },
        },
        'zh-TW': {
            'fixture-wall-seam-spine': { title: '縫：書脊', description: '把資訊條收成書脊' },
            'fixture-wall-locate-playing': { title: '定位正在播放', description: '把正在播放的歌移進視野' },
        },
    };
    const LOCALES = {
        en: withCommandText(en, TEXT.en),
        'zh-TW': withCommandText(zhTW, TEXT['zh-TW']),
    };

    it('enumerates the declared actions and finds them translated in English and Traditional Chinese', () => {
        for (const locale of Object.values(LOCALES)) {
            expect(findUntranslatedCommands(commands, locale)).toEqual([]);
        }
    });

    it('reports an action a locale does not translate', () => {
        const { 'fixture-wall-locate-playing': _dropped, ...rest } = TEXT['zh-TW'];
        expect(findUntranslatedCommands(commands, withCommandText(zhTW, rest))).toEqual(['fixture-wall-locate-playing']);
        expect(findUntranslatedCommands(commands, zhTW)).toEqual(['fixture-wall-seam-spine', 'fixture-wall-locate-playing']);
    });

    it('applies the keyword rules to chrome actions too', () => {
        // 夾具的中文不在建置期字典裡（外掛只掃 src），給一份只含夾具短語的字典。
        const pinyin = { 书脊: { full: 'shuji', initials: 'sj' }, 定位正在播放: { full: 'dingweizhengzaibofang', initials: 'dwzzbf' } };
        expect(findKeywordOffenders(commands, LOCALES, LOCALES['zh-TW'], pinyin)).toEqual([]);

        const sloppy = buildSuiteChromeCommands([{
            id: 'fixture-wall',
            chromeActions: [{ ...WALL.chromeActions![0], keywords: ['seam spine', '书脊', 'shuji', 'Seam: spine'] }],
        }]);
        expect(findKeywordOffenders(sloppy, LOCALES, LOCALES['zh-TW'], pinyin)).toEqual([
            'fixture-wall-seam-spine: "shuji" is generated pinyin',
            'fixture-wall-seam-spine: "Seam: spine" restates a localized title',
        ]);
    });

    it('keeps the fixture keys prefix-free against the shipped static commands', () => {
        const shipped = COMMAND_PALETTE_COMMANDS.filter(command => command.scope !== 'suite-chrome');
        expect(() => assertExecuteShortcutsArePrefixFree([...shipped, ...commands])).not.toThrow();
    });
});
