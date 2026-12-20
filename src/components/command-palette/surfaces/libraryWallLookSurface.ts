import type { CommandPaletteCommand, CommandPaletteContext, CommandPaletteMatch } from '../types';
import type { CommandPaletteSurface } from './types';
import {
    LIBRARY_WALL_LOOKS,
    LIBRARY_WALL_WINDOW_COUNTS,
    libraryWallWindowSharePercent,
    type LibraryWallLook,
} from '../../../utils/libraryWallLook';
import { LIBRARY_WALL_SEAM_STYLES, type LibraryWallSeamStyle } from '../../../utils/libraryWallSeamStyle';
import { LIBRARY_WALL_SEAM_DIRECTIONS, type LibraryWallSeamDirection } from '../../../utils/libraryWallSeamDirection';

// src/components/command-palette/surfaces/libraryWallLookSurface.ts
// bravais 牆面的四個 picker：透光檔位（實色 / 部分透明 / 全透明）、部分透明時的每塊窗數（1–6）、資訊條實色模式的預設
// （主題紙色 / 印刷 / 磨砂 / 圖案）、資訊條的方向（自動 / 自動（反向）/ 豎向 / 橫向）。輸入框篩選，方向鍵移動，
// Enter 或點選生效。當前值與 setter 都來自 settings 名稱空間（useLibraryWallLookStore 經 context 透出），
// 這裡不 import store 或 registry，命令登入檔保持純 TS。兩個 picker 共用一個列表檢視。

const LOOK_PICK_PREFIX = 'library-wall-look-pick-';
const WINDOWS_PICK_PREFIX = 'library-wall-windows-pick-';
const SEAM_STYLE_PICK_PREFIX = 'library-wall-seam-style-pick-';
const SEAM_DIRECTION_PICK_PREFIX = 'library-wall-seam-direction-pick-';

type Translate = CommandPaletteContext['shared']['t'];

const LOOK_TEXT: Record<LibraryWallLook, { label: [string, string]; description: [string, string] }> = {
    solid: {
        label: ['options.libraryWallLookSolid', 'Solid'],
        description: ['options.libraryWallLookSolidDesc', 'Covers the player completely, like Lattice.'],
    },
    partial: {
        label: ['options.libraryWallLookPartial', 'Partly see-through'],
        description: ['options.libraryWallLookPartialDesc', 'Some tiles in each block are windows onto the visualizer.'],
    },
    clear: {
        label: ['options.libraryWallLookClear', 'See-through'],
        description: ['options.libraryWallLookClearDesc', 'Every tile is a window and shows only its title.'],
    },
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** 行的取值（從命令 id 讀回，檢視用它標記當前項與寫 data 屬性）。 */
export const readLibraryWallPick = (commandId: string): string => {
    if (commandId.startsWith(LOOK_PICK_PREFIX)) return commandId.slice(LOOK_PICK_PREFIX.length);
    if (commandId.startsWith(WINDOWS_PICK_PREFIX)) return commandId.slice(WINDOWS_PICK_PREFIX.length);
    if (commandId.startsWith(SEAM_STYLE_PICK_PREFIX)) return commandId.slice(SEAM_STYLE_PICK_PREFIX.length);
    if (commandId.startsWith(SEAM_DIRECTION_PICK_PREFIX)) return commandId.slice(SEAM_DIRECTION_PICK_PREFIX.length);
    return '';
};

export const libraryWallLookLabel = (look: LibraryWallLook, t: Translate): string => t(...LOOK_TEXT[look].label);

export const libraryWallWindowsLabel = (count: number, t: Translate): string => (
    t('commandPalette.libraryWallPicker.windows', 'Windows per block: {{count}}').replace('{{count}}', String(count))
);

// 與設定分割槽（BravaisSeamSettings）同一組標題文案鍵；描述按預設的類別說明文字色規則。
const SEAM_THEME: [string, string] = ['commandPalette.libraryWallPicker.seamTheme', 'Follows your theme colours'];
const SEAM_PRINT: [string, string] = ['commandPalette.libraryWallPicker.seamPrint', 'Fixed paper and ink, high contrast'];
const SEAM_PATTERN: [string, string] = ['commandPalette.libraryWallPicker.seamPattern', 'A quiet pattern in your theme colours'];
const SEAM_STYLE_TEXT: Record<LibraryWallSeamStyle, { label: [string, string]; description: [string, string] }> = {
    paper: { label: ['options.bravaisSeamStylePaper', 'Theme paper'], description: SEAM_THEME },
    white: { label: ['options.bravaisSeamStyleWhite', 'White print'], description: SEAM_PRINT },
    black: { label: ['options.bravaisSeamStyleBlack', 'Black print'], description: SEAM_PRINT },
    frost: { label: ['options.bravaisSeamStyleFrost', 'Frosted accent'], description: SEAM_THEME },
    dots: { label: ['options.bravaisSeamStyleDots', 'Dot grid'], description: SEAM_PATTERN },
    hatch: { label: ['options.bravaisSeamStyleHatch', 'Hatching'], description: SEAM_PATTERN },
    contour: { label: ['options.bravaisSeamStyleContour', 'Contours'], description: SEAM_PATTERN },
    check: { label: ['options.bravaisSeamStyleCheck', 'Gingham'], description: SEAM_PATTERN },
};

export const libraryWallSeamStyleLabel = (style: LibraryWallSeamStyle, t: Translate): string => t(...SEAM_STYLE_TEXT[style].label);

// 與設定分割槽同一組文案鍵（utils/libraryWallSeamDirection 的 LIBRARY_WALL_SEAM_DIRECTION_TEXT），這裡帶上英文兜底。
const SEAM_DIRECTION_TEXT: Record<LibraryWallSeamDirection, { label: [string, string]; description: [string, string] }> = {
    auto: {
        label: ['options.bravaisSeamDirectionAuto', 'Automatic'],
        description: ['options.bravaisSeamDirectionAutoDesc', 'A row on tall screens, a column on wide ones.'],
    },
    'auto-reverse': {
        label: ['options.bravaisSeamDirectionAutoReverse', 'Automatic (reversed)'],
        description: ['options.bravaisSeamDirectionAutoReverseDesc', 'A column on tall screens, a row on wide ones.'],
    },
    vertical: {
        label: ['options.bravaisSeamDirectionVertical', 'Vertical'],
        description: ['options.bravaisSeamDirectionVerticalDesc', 'Opens between two block columns; the wall parts left and right.'],
    },
    horizontal: {
        label: ['options.bravaisSeamDirectionHorizontal', 'Horizontal'],
        description: ['options.bravaisSeamDirectionHorizontalDesc', 'Opens between two block rows; the wall parts top and bottom.'],
    },
};

export const libraryWallSeamDirectionLabel = (direction: LibraryWallSeamDirection, t: Translate): string => t(...SEAM_DIRECTION_TEXT[direction].label);

const activeText = (t: Translate) => t('commandPalette.libraryWallPicker.active', 'In use');

type PickerRow = {
    value: string;
    title: string;
    description: string;
    /** 查詢命中的位置（越小越靠前），沒命中是 null。查詢已經過 normalize。 */
    matchQuery: (normalizedQuery: string) => number | null;
    apply: (context: CommandPaletteContext) => void;
};

/** 在幾段文字裡找查詢最早出現的位置。 */
const firstIndexIn = (haystacks: string[], normalizedQuery: string): number | null => {
    const best = haystacks
        .map(haystack => normalize(haystack).indexOf(normalizedQuery))
        .filter(position => position >= 0)
        .sort((left, right) => left - right)[0];
    return best === undefined ? null : best;
};

const toCommand = (prefix: string, row: PickerRow): CommandPaletteCommand => ({
    id: `${prefix}${row.value}`,
    group: 'settings',
    title: row.title,
    // 文案來自 options.* / commandPalette.libraryWallPicker.*，不是 commandPalette.commands.<id>。
    textSource: 'runtime',
    description: row.description,
    keywords: [row.value],
    execute: (_input, context) => {
        row.apply(context);
        return true;
    },
});

/**
 * 按標題或取值裡命中的位置排序；空查詢保持宣告順序。
 * @param prefix 行命令 id 的字首，決定檢視讀回的取值
 */
const buildRowMatches = (prefix: string, rows: PickerRow[], query: string): CommandPaletteMatch[] => {
    const normalizedQuery = normalize(query);
    return rows
        .map((row, index) => {
            if (!normalizedQuery) return { row, score: 100 - index };
            const best = row.matchQuery(normalizedQuery);
            return best === null ? null : { row, score: 100 - best };
        })
        .filter((entry): entry is { row: PickerRow; score: number } => entry !== null)
        .map(entry => ({ command: toCommand(prefix, entry.row), score: entry.score, input: '' }));
};

const buildLookMatches = (context: CommandPaletteContext, query: string): CommandPaletteMatch[] => {
    const { t } = context.shared;
    const current = context.settings.libraryWallLook();
    const rows = LIBRARY_WALL_LOOKS.map((look): PickerRow => {
        const title = libraryWallLookLabel(look, t);
        return {
            value: look,
            title,
            description: look === current ? activeText(t) : t(...LOOK_TEXT[look].description),
            matchQuery: normalizedQuery => firstIndexIn([title, look], normalizedQuery),
            apply: next => next.settings.setLibraryWallLook(look),
        };
    });
    return buildRowMatches(LOOK_PICK_PREFIX, rows, query);
};

/**
 * 窗數行的命中規則：純數字 1–6 只命中那一檔；帶 % 或大於 6 的數字按百分比字首命中（「33%」「33」→ 4 窗）；
 * 其餘文字按標題查詢。數字不做子串匹配，免得「5」同時命中 25% 與 50%。
 */
const matchWindowsQuery = (normalizedQuery: string, count: number, percent: number, title: string): number | null => {
    const numeric = /^(\d+)\s*(%?)$/.exec(normalizedQuery);
    if (!numeric) return firstIndexIn([title], normalizedQuery);
    const [, digits, percentSign] = numeric;
    const value = Number(digits);
    if (!percentSign && value >= 1 && value <= LIBRARY_WALL_WINDOW_COUNTS.length) {
        return value === count ? 0 : null;
    }
    return String(percent).startsWith(digits) ? 0 : null;
};

const buildWindowsMatches = (context: CommandPaletteContext, query: string): CommandPaletteMatch[] => {
    const { t } = context.shared;
    const current = context.settings.libraryWallWindowsPerBlock();
    const rows = LIBRARY_WALL_WINDOW_COUNTS.map((count): PickerRow => {
        const percent = libraryWallWindowSharePercent(count);
        const share = t('commandPalette.libraryWallPicker.windowsShare', '{{percent}}% of each block opens onto the visualizer')
            .replace('{{percent}}', String(percent));
        const title = libraryWallWindowsLabel(count, t);
        return {
            value: String(count),
            title,
            description: count === current ? `${activeText(t)} · ${share}` : share,
            matchQuery: normalizedQuery => matchWindowsQuery(normalizedQuery, count, percent, title),
            apply: next => next.settings.setLibraryWallWindowsPerBlock(count),
        };
    });
    return buildRowMatches(WINDOWS_PICK_PREFIX, rows, query);
};

const buildSeamStyleMatches = (context: CommandPaletteContext, query: string): CommandPaletteMatch[] => {
    const { t } = context.shared;
    const current = context.settings.libraryWallSeamStyle();
    const rows = LIBRARY_WALL_SEAM_STYLES.map((style): PickerRow => {
        const title = libraryWallSeamStyleLabel(style, t);
        return {
            value: style,
            title,
            description: style === current ? activeText(t) : t(...SEAM_STYLE_TEXT[style].description),
            matchQuery: normalizedQuery => firstIndexIn([title, style], normalizedQuery),
            apply: next => next.settings.setLibraryWallSeamStyle(style),
        };
    });
    return buildRowMatches(SEAM_STYLE_PICK_PREFIX, rows, query);
};

const buildSeamDirectionMatches = (context: CommandPaletteContext, query: string): CommandPaletteMatch[] => {
    const { t } = context.shared;
    const current = context.settings.libraryWallSeamDirection();
    const rows = LIBRARY_WALL_SEAM_DIRECTIONS.map((direction): PickerRow => {
        const title = libraryWallSeamDirectionLabel(direction, t);
        const description = t(...SEAM_DIRECTION_TEXT[direction].description);
        return {
            value: direction,
            title,
            description: direction === current ? `${activeText(t)} · ${description}` : description,
            matchQuery: normalizedQuery => firstIndexIn([title, direction], normalizedQuery),
            apply: next => next.settings.setLibraryWallSeamDirection(direction),
        };
    });
    return buildRowMatches(SEAM_DIRECTION_PICK_PREFIX, rows, query);
};

const sharedProps = ({ matches, activeIndex, setActiveIndex, executeMatch, isDaylight, theme, isExecuting }: Parameters<NonNullable<CommandPaletteSurface['mapProps']>>[0]) => ({
    matches,
    activeIndex,
    setActiveIndex,
    executeMatch,
    isDaylight,
    theme,
    isExecuting,
});

export const libraryWallLookPickerSurface: CommandPaletteSurface = {
    load: () => import('./LibraryWallPickerSurfaceView'),
    useLiveQuery: true,
    buildMatches: ({ context, query }) => buildLookMatches(context, query),
    mapProps: args => ({
        ...sharedProps(args),
        headerTitle: args.context.shared.t('commandPalette.commands.library-wall-look-picker.title', 'Pick wall transparency'),
        selectedValue: args.context.settings.libraryWallLook(),
        selectedLabel: libraryWallLookLabel(args.context.settings.libraryWallLook(), args.context.shared.t),
    }),
};

export const libraryWallWindowsPickerSurface: CommandPaletteSurface = {
    load: () => import('./LibraryWallPickerSurfaceView'),
    useLiveQuery: true,
    buildMatches: ({ context, query }) => buildWindowsMatches(context, query),
    mapProps: args => ({
        ...sharedProps(args),
        headerTitle: args.context.shared.t('commandPalette.commands.library-wall-windows-picker.title', 'Pick windows per block'),
        selectedValue: String(args.context.settings.libraryWallWindowsPerBlock()),
        selectedLabel: libraryWallWindowsLabel(args.context.settings.libraryWallWindowsPerBlock(), args.context.shared.t),
    }),
};

export const libraryWallSeamStylePickerSurface: CommandPaletteSurface = {
    load: () => import('./LibraryWallPickerSurfaceView'),
    useLiveQuery: true,
    buildMatches: ({ context, query }) => buildSeamStyleMatches(context, query),
    mapProps: args => ({
        ...sharedProps(args),
        headerTitle: args.context.shared.t('commandPalette.commands.library-wall-seam-style-picker.title', 'Pick info strip style'),
        selectedValue: args.context.settings.libraryWallSeamStyle(),
        selectedLabel: libraryWallSeamStyleLabel(args.context.settings.libraryWallSeamStyle(), args.context.shared.t),
    }),
};

export const libraryWallSeamDirectionPickerSurface: CommandPaletteSurface = {
    load: () => import('./LibraryWallPickerSurfaceView'),
    useLiveQuery: true,
    buildMatches: ({ context, query }) => buildSeamDirectionMatches(context, query),
    mapProps: args => ({
        ...sharedProps(args),
        headerTitle: args.context.shared.t('commandPalette.commands.library-wall-seam-direction-picker.title', 'Pick info strip direction'),
        selectedValue: args.context.settings.libraryWallSeamDirection(),
        selectedLabel: libraryWallSeamDirectionLabel(args.context.settings.libraryWallSeamDirection(), args.context.shared.t),
    }),
};
