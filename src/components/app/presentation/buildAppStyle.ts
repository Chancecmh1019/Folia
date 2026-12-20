import type { CSSProperties } from 'react';
import type { Theme } from '../../../types';
import { getContrastRatio } from '../../../utils/themeColorMath';

// src/components/app/presentation/buildAppStyle.ts

/**
 * 畫在強調色上的前景色（--text-on-accent）：從底色與正文色裡挑與強調色對比度更高的那個。
 * 預設暗色主題的強調色就是正文色（#f4f4f5），正文色畫在強調色上會白底白字；日光預設主題裡底色畫在強調色上對比又不夠。
 * 只在這兩個主題色之間挑（不引入第三種顏色），相同時取底色。
 */
export const resolveTextOnAccent = (accentColor: string, backgroundColor: string, primaryColor: string): string => (
    getContrastRatio(primaryColor, accentColor) > getContrastRatio(backgroundColor, accentColor)
        ? primaryColor
        : backgroundColor
);

// Builds CSS custom properties for the top-level app shell theme surface.
export const buildAppStyle = ({
    bgMode,
    isDaylight,
    theme,
    daylightTheme,
    defaultTheme,
    transparentBackground = false,
}: {
    bgMode: string;
    isDaylight: boolean;
    theme: Theme;
    daylightTheme: Theme;
    defaultTheme: Theme;
    transparentBackground?: boolean;
}) => {
    const backgroundColor = bgMode === 'default' ? (isDaylight ? daylightTheme.backgroundColor : defaultTheme.backgroundColor) : theme.backgroundColor;
    return {
        '--bg-color': backgroundColor,
        '--text-primary': theme.primaryColor,
        '--text-secondary': theme.secondaryColor,
        '--text-accent': theme.accentColor,
        '--text-on-accent': resolveTextOnAccent(theme.accentColor, backgroundColor, theme.primaryColor),
        backgroundColor: transparentBackground ? 'transparent' : 'var(--bg-color)',
        color: 'var(--text-primary)',
    } as CSSProperties;
};
