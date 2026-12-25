import { Blinds, BookOpen, Captions, CornerUpRight, Droplets, Frame, GalleryVerticalEnd, Grid2x2, Palette, Rows3, SquareDashed } from 'lucide-react';
import type { CommandPaletteCommand, CommandPaletteContext } from '../types';
import { createSettingsAnchorCommand, createToggleCommand, defineCommand } from '../commandFactories';
import {
    libraryWallLookPickerSurface,
    libraryWallSeamDirectionPickerSurface,
    libraryWallSeamStylePickerSurface,
    libraryWallWindowsPickerSurface,
} from '../surfaces/libraryWallLookSurface';

// src/components/command-palette/commands/libraryWallLookCommands.ts
// bravais 獨有設定的命令（settings 組）：透光檔位 picker、每塊窗數 picker、首頁只用有限牆開關、集合疊頁邊開關、集合頁傾斜開關、資訊條方向 picker（自動 / 自動（反向）/
// 豎向 / 橫向）、資訊條始終透明開關、資訊條樣式 picker、牆後畫面的歌詞 / 模糊開關，以及跳到介面設定「Bravais 牆面」分組的錨點命令（settings-bravais）。
// 可用性與設定分割槽（LibraryWallLookSettings）同一個謂詞：生效 suite 是 bravais（isBravaisLibraryActive，經 context 透出，
// 這裡不 import registry）；窗數命令另要求當前檔位是部分透明——別的檔位沒有「窗數」可調，設定分割槽裡也不顯示那一行；
// 資訊條樣式 picker 另要求資訊條不是「始終透明」——透明開著時預設不生效，設定分割槽裡那一組也是停用的。
// 沒有執行鍵：picker 要進 picker 選值；幾個開關與錨點命令也不給（沒有現成的字首空間，打開面板搜得到即可）。
// B6 起透光另由 bravais 的 manifest 宣告成外觀動作（suite-chrome），那是另一組命令 id。

/** 檔位命令的可用性：生效 suite 是 bravais。無 context（契約測試、全部命令列表）時視為可用。 */
export const isLibraryWallLookCommandAvailable = (context?: CommandPaletteContext): boolean => (
    context ? context.settings.isLibraryWallLookAvailable() : true
);

/** 資訊條樣式 picker 的可用性：bravais 生效，且資訊條不是「始終透明」（與設定分割槽停用那一組同一個條件）。 */
export const isLibraryWallSeamStyleCommandAvailable = (context?: CommandPaletteContext): boolean => (
    context
        ? context.settings.isLibraryWallLookAvailable() && !context.settings.libraryWallSeamClear()
        : true
);

/** 窗數命令的可用性：bravais 生效，且檔位是部分透明。 */
export const isLibraryWallWindowsCommandAvailable = (context?: CommandPaletteContext): boolean => (
    context
        ? context.settings.isLibraryWallLookAvailable() && context.settings.libraryWallLook() === 'partial'
        : true
);

export const libraryWallLookCommands: CommandPaletteCommand[] = [
    defineCommand({
        id: 'library-wall-look-picker',
        group: 'settings',
        title: 'Pick wall transparency',
        description: 'Choose how much of the visualizer shows through the library wall',
        keywords: ['transparency', 'see through', 'wall look', 'bravais', '透光', '透明', '實色', '部分透明', '全透明'],
        icon: Blinds,
        isAvailable: isLibraryWallLookCommandAvailable,
        requiresInput: true,
        surface: libraryWallLookPickerSurface,
        placeholder: context => context.shared.t('commandPalette.pickerFilterPlaceholder', 'Type to filter, then click or press Enter'),
        execute: () => false,
    }),
    defineCommand({
        id: 'library-wall-windows-picker',
        group: 'settings',
        title: 'Pick windows per block',
        description: 'Choose how many tiles in each wall block are windows',
        keywords: ['window count', 'wall windows', 'transparency level', 'bravais', '窗數', '透光比例', '視窗數量'],
        icon: Grid2x2,
        isAvailable: isLibraryWallWindowsCommandAvailable,
        requiresInput: true,
        surface: libraryWallWindowsPickerSurface,
        placeholder: context => context.shared.t('commandPalette.pickerFilterPlaceholder', 'Type to filter, then click or press Enter'),
        execute: () => false,
    }),
    createToggleCommand(
        'library-wall-home-finite-toggle',
        'settings',
        'Finite home wall',
        'Lay the home wall out once without repeating, so dragging stops at its edges',
        ['finite wall', 'no repeat', 'no loop', 'home wall', 'bravais', '有限牆', '不重複', '不迴圈', '首頁牆'],
        context => context.settings.toggleLibraryWallHomeFinite(),
        { icon: Frame, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    createToggleCommand(
        'library-wall-home-wide-seam-toggle',
        'settings',
        'Wide home info strip',
        'On wide screens, open the home info strip as a spine and contents page, or keep the narrow strip',
        ['wide strip', 'narrow strip', 'two columns', 'spine', 'contents', 'home seam', 'bravais', '宽信息条', '窄缝', '双栏', '书背', '目录页', '首页信息条'],
        context => context.settings.toggleLibraryWallHomeWideSeam(),
        { icon: BookOpen, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    createToggleCommand(
        'library-wall-stack-edges-toggle',
        'settings',
        'Collection stack edges',
        'Show or hide the page edges on album, playlist and folder tiles',
        ['stack edges', 'page edges', 'collection tiles', 'bravais', '疊頁邊', '集合磁貼', '頁邊'],
        context => context.settings.toggleLibraryWallStackEdges(),
        { icon: GalleryVerticalEnd, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    createToggleCommand(
        'library-wall-collection-tilt-toggle',
        'settings',
        'Collection tilt',
        'Tilt or straighten the wall on playlist, album and artist pages',
        ['tilt', 'lean', 'rotate', 'collection page', 'bravais', '傾斜', '集合頁', '歪'],
        context => context.settings.toggleLibraryWallCollectionTilt(),
        { icon: CornerUpRight, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    defineCommand({
        id: 'library-wall-seam-direction-picker',
        group: 'settings',
        title: 'Pick info strip direction',
        description: 'Open the info strip as a column, a row across the wall, or by the screen shape',
        keywords: ['strip direction', 'horizontal strip', 'vertical strip', 'portrait', 'reversed', 'bravais', '資訊條方向', '橫向', '豎向', '自動', '反向', '橫條'],
        icon: Rows3,
        isAvailable: isLibraryWallLookCommandAvailable,
        requiresInput: true,
        surface: libraryWallSeamDirectionPickerSurface,
        placeholder: context => context.shared.t('commandPalette.pickerFilterPlaceholder', 'Type to filter, then click or press Enter'),
        execute: () => false,
    }),
    createToggleCommand(
        'library-wall-seam-clear-toggle',
        'settings',
        'See-through info strip',
        'Let the info strip show the visualizer behind the wall',
        ['translucent strip', 'transparent seam', 'clear strip', 'bravais', '資訊條透明', '透明資訊條', '縫透明'],
        context => context.settings.toggleLibraryWallSeamClear(),
        { icon: SquareDashed, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    defineCommand({
        id: 'library-wall-seam-style-picker',
        group: 'settings',
        title: 'Pick info strip style',
        description: 'Choose the look of the solid info strip',
        keywords: ['info strip style', 'seam style', 'print', 'pattern', 'bravais', '資訊條樣式', '紙色', '印刷', '圖案', '格紋'],
        icon: Palette,
        isAvailable: isLibraryWallSeamStyleCommandAvailable,
        requiresInput: true,
        surface: libraryWallSeamStylePickerSurface,
        placeholder: context => context.shared.t('commandPalette.pickerFilterPlaceholder', 'Type to filter, then click or press Enter'),
        execute: () => false,
    }),
    createToggleCommand(
        'library-wall-backdrop-lyrics-toggle',
        'settings',
        'Lyrics behind the wall',
        'Draw lyrics in the visualizer that shows through the wall',
        ['backdrop lyrics', 'lyrics behind wall', 'bravais', '牆後歌詞', '背景歌詞', '透出歌詞'],
        context => context.settings.toggleLibraryWallBackdropLyrics(),
        { icon: Captions, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    createToggleCommand(
        'library-wall-backdrop-blur-toggle',
        'settings',
        'Blur behind the wall',
        'Blur the visualizer that shows through the wall',
        ['backdrop blur', 'blur behind wall', 'bravais', '牆後模糊', '背景模糊', '透出模糊'],
        context => context.settings.toggleLibraryWallBackdropBlur(),
        { icon: Droplets, isAvailable: isLibraryWallLookCommandAvailable },
    ),
    createSettingsAnchorCommand(
        'settings-bravais',
        'Bravais wall settings',
        'Jump to the settings that only apply to the Bravais wall',
        ['bravais settings', 'wall settings', 'bravais', 'Bravais 牆面', '牆面分組'],
        'bravaisSettings',
        { isAvailable: isLibraryWallLookCommandAvailable },
    ),
];
