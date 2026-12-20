import type { CommandPaletteCommand } from '../types';
import type { NomandBackgroundEffect } from '../../../types';
import { createToggleCommand } from '../commandFactories';

// src/components/command-palette/commands/nomandEffectCommands.ts
// 漫遊背景的六種效果，一種一條命令：切到漫遊並換上那個效果。列在漫遊自己的切換命令後面。
// 關鍵詞寫成字面量，建置期的拼音外掛才掃得到（它只讀 commands/ 下的字面量）。

const nomandEffectCommand = (
    id: string,
    effect: NomandBackgroundEffect,
    title: string,
    description: string,
    keywords: string[],
): CommandPaletteCommand => createToggleCommand(id, 'visualizer', title, description, keywords, context => {
    context.visualizer.setVisualizerBackgroundMode('nomand');
    context.visualizer.setNomandBackgroundTuning({ effect });
});

export const NOMAND_EFFECT_COMMANDS: CommandPaletteCommand[] = [
    nomandEffectCommand('background-nomand-dithering', 'dithering', 'Nomand: Dithering', 'Draw the Nomand picture as an ordered dither in theme colors', ['nomand dithering', 'pixel art background', '漫遊畫素畫', '畫素畫']),
    nomandEffectCommand('background-nomand-fluted-glass', 'fluted-glass', 'Nomand: Fluted Glass', 'Show the Nomand picture through ribbed glass', ['nomand fluted glass', 'ribbed glass', '漫遊紋理玻璃', '紋理玻璃']),
    nomandEffectCommand('background-nomand-paper-texture', 'paper-texture', 'Nomand: Paper Texture', 'Print the Nomand picture on textured paper', ['nomand paper texture', 'paper grain', '漫遊紙張紋理', '紙張紋理']),
    nomandEffectCommand('background-nomand-halftone-dots', 'halftone-dots', 'Nomand: Halftone Dots', 'Print the Nomand picture as halftone dots', ['nomand halftone', 'halftone dots', '漫遊半調網點', '半調網點', '網點背景']),
    nomandEffectCommand('background-nomand-lens-distortion', 'lens-distortion', 'Nomand: Lens Distortion', 'Bend the Nomand picture through a lens with color dispersion', ['nomand lens distortion', 'chromatic aberration', '漫遊鏡頭畸變', '鏡頭畸變']),
    nomandEffectCommand('background-nomand-ascii', 'ascii', 'Nomand: ASCII', 'Draw the Nomand picture as swaying ASCII glyphs', ['nomand ascii', 'ascii art background', 'text art', '漫遊字元畫', '字元畫', '字符背景']),
];
