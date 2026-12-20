import type { CommandPaletteCommand, CommandPaletteContext, CommandPaletteMatch } from '../types';
import type { CommandPaletteSurface } from './types';

// src/components/command-palette/surfaces/librarySuitePickerSurface.ts
// 資料庫介面（Library UI suite）的 picker：輸入框篩選，方向鍵移動，Enter 或點選切換。選項與「當前」都來自
// settings 名稱空間（registry 裡可用的 suite、實際生效的那套），這裡不 import registry，命令登入檔保持純 TS。

const PICK_ID_PREFIX = 'library-suite-pick-';

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** 行的 suite id（從命令 id 讀回，檢視用它標記當前項）。 */
export const readLibrarySuitePick = (commandId: string): string => (
    commandId.startsWith(PICK_ID_PREFIX) ? commandId.slice(PICK_ID_PREFIX.length) : ''
);

const toCommand = (option: { id: string; label: string }, isActive: boolean, t: CommandPaletteContext['shared']['t']): CommandPaletteCommand => ({
    id: `${PICK_ID_PREFIX}${option.id}`,
    group: 'settings',
    title: option.label,
    // 名字來自 suite 清單的 labelKey，不是 commandPalette.commands.<id>。
    textSource: 'runtime',
    description: isActive
        ? t('commandPalette.librarySuitePicker.active', 'In use')
        : t('commandPalette.librarySuitePicker.switch', 'Switch the library to this interface'),
    keywords: [option.id],
    execute: (_input, context) => {
        context.settings.chooseLibrarySuite(option.id);
        return true;
    },
});

/** 按名字或 id 裡命中的位置排序；空查詢保持 registry 順序（預設 suite 在最前）。 */
const buildLibrarySuiteMatches = (context: CommandPaletteContext, query: string): CommandPaletteMatch[] => {
    const normalizedQuery = normalize(query);
    const active = context.settings.activeLibrarySuite();
    return context.settings.librarySuiteOptions()
        .map((option, index) => {
            const label = context.shared.t(option.labelKey, option.id);
            if (!normalizedQuery) return { option: { id: option.id, label }, score: 100 - index };
            const best = [normalize(label), normalize(option.id)]
                .map(haystack => haystack.indexOf(normalizedQuery))
                .filter(position => position >= 0)
                .sort((left, right) => left - right)[0];
            return best === undefined ? null : { option: { id: option.id, label }, score: 100 - best };
        })
        .filter((entry): entry is { option: { id: string; label: string }; score: number } => entry !== null)
        .map(entry => ({ command: toCommand(entry.option, entry.option.id === active, context.shared.t), score: entry.score, input: '' }));
};

export const librarySuitePickerSurface: CommandPaletteSurface = {
    load: () => import('./LibrarySuitePickerSurfaceView'),
    useLiveQuery: true,
    buildMatches: ({ context, query }) => buildLibrarySuiteMatches(context, query),
    mapProps: ({ context, matches, activeIndex, setActiveIndex, executeMatch, isDaylight, theme, isExecuting }) => ({
        matches,
        activeIndex,
        setActiveIndex,
        executeMatch,
        isDaylight,
        theme,
        isExecuting,
        activeSuiteId: context.settings.activeLibrarySuite(),
        activeSuiteLabel: (() => {
            const active = context.settings.activeLibrarySuite();
            const option = context.settings.librarySuiteOptions().find(candidate => candidate.id === active);
            return option ? context.shared.t(option.labelKey, option.id) : active;
        })(),
    }),
};
