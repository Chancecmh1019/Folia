import { Captions } from 'lucide-react';
import { defineCommand } from '../commandFactories';
import { subtitleSettingsSurface } from '../surfaces/subtitleSettingsSurface';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/subtitleSettingsCommand.ts
// One place for the subtitles while a song plays: the bottom subtitle's rows and what each row shows,
// its backdrop, and the 副字幕. Replaces cycling 副字幕內容 as the subtitle button above the player bar:
// that mode no longer drives the bottom subtitle most styles show, so cycling it often changed nothing.

export const subtitleSettingsCommand: CommandPaletteCommand = defineCommand({
    id: 'settings-subtitles',
    group: 'settings',
    title: 'Subtitles',
    description: 'Bottom subtitle rows and what each row shows, its backdrop, size and blur, and the secondary subtitle',
    // 只放這塊面板獨有的說法。別的字幕命令（翻譯、羅馬音、字幕背景、隱藏底部字幕層）的搜尋詞多以
    // subtitle / 字幕開頭：這裡若把 subtitle、字幕 本身當關鍵詞，輸到「subtitle 」帶空格時面板會直接
    // 進這一條，後面的字全成了它的輸入，那幾條就搜不到了。
    keywords: [
        'subtitle settings', 'subtitle layout', 'subtitle rows', 'captions',
        '字幕設定', '字幕調節', '字幕行數', '三行字幕',
        'subtitle size', 'subtitle blur', '字幕大小', '字幕尺寸', '字幕模糊',
    ],
    icon: Captions,
    requiresInput: true,
    surface: subtitleSettingsSurface,
    placeholder: context => context.shared.t('commandPalette.subtitleSettingsPlaceholder', 'Adjust the subtitles below'),
    execute: () => false,
});
