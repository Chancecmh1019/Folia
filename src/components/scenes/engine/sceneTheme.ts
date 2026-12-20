import type { DualTheme, Theme } from '../../../types';
import type { VisualizerSharedProps } from '../../visualizer/definition';
import type { SceneSurfaceTone } from '../definition';

// src/components/scenes/engine/sceneTheme.ts
// 場景拿到的歌曲顏色：歌曲的一對亮、暗主題（useThemeController 的 songThemePair），app 的亮暗模式不參與挑選（場景的燈光屬於場景自己）。
// 借到表面上的東西：貼著使用者的背景時就是使用者的播放頁原樣；只貼歌詞時按表面畫面的明暗給對應的那一個。

/** The song's pair with the user's lyric fonts from `shown` (the visualizer's theme carries them). */
export const withLyricFonts = (pair: DualTheme, shown: Theme): DualTheme => {
    const fonts = { fontStyle: shown.fontStyle, fontWeight: shown.fontWeight, fontFamily: shown.fontFamily, fontFamilyStack: shown.fontFamilyStack };
    return { light: { ...pair.light, ...fonts }, dark: { ...pair.dark, ...fonts } };
};

type RendererTheme = Pick<VisualizerSharedProps, 'theme' | 'subtitleTheme' | 'isDaylight'>;

/**
 * The theme a borrowed renderer on a surface draws with. With the user's background on it, the user's
 * page as it is; with only the lyrics over the scene's own picture, the song's variant for the picture's
 * tone, whatever the app's mode. A surface that declares no tone keeps the user's page.
 */
export const surfaceRendererTheme = (
    props: RendererTheme,
    song: { theme: DualTheme; subtitleTheme?: DualTheme },
    surface: { background: boolean; tone?: SceneSurfaceTone },
): RendererTheme => {
    if (surface.background || !surface.tone) return { theme: props.theme, subtitleTheme: props.subtitleTheme, isDaylight: props.isDaylight };
    return { theme: song.theme[surface.tone], subtitleTheme: song.subtitleTheme?.[surface.tone], isDaylight: surface.tone === 'light' };
};
