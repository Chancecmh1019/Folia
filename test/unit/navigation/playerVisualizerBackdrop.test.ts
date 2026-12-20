import { describe, expect, it } from 'vitest';
import { buildHomeSurfacePresentation } from '../../../src/components/app/presentation/buildHomeSurfacePresentation';
import {
    LIBRARY_BACKDROP_BLUR_PX,
    resolveVisualizerBackdropBlur,
    resolveVisualizerShowText,
    visualizerBackdropStyle,
} from '../../../src/components/app/presentation/playerVisualizerBackdrop';

// test/unit/navigation/playerVisualizerBackdrop.test.ts
// 首頁牆後面透出來的 visualizer（bravais「牆後的畫面」）：歌詞文字只在 stage 報了 lyrics 且首頁顯示著時才在首頁畫，
// 播放頁照舊；模糊只在首頁牆露著（含交接）且 stage 報了 blur 時加，回播放頁時撤掉。
// 設定彈窗蓋在首頁上時首頁仍顯示在半透明遮罩下面（2026-10-09），牆後的歌詞與模糊都不變。

describe('visualizer lyrics behind the library wall', () => {
    const showText = (currentView: string, backdropLyrics: boolean, { isSettingsModalOpen = false, isPanelOpen = false } = {}) => (
        resolveVisualizerShowText({ currentView, isSettingsModalOpen, isPanelOpen, backdropLyrics })
    );

    it('keeps the player page as it was, whatever the stage reports', () => {
        expect(showText('player', false)).toBe(true);
        expect(showText('player', true)).toBe(true);
        expect(showText('player', true, { isSettingsModalOpen: true })).toBe(false);
    });

    it('draws text on the home page only when the stage asks for it and no panel covers the home', () => {
        expect(showText('home', false)).toBe(false);
        expect(showText('home', true)).toBe(true);
        // 設定彈窗蓋著：首頁仍在遮罩下面顯示著，牆後的歌詞不變。
        expect(showText('home', true, { isSettingsModalOpen: true })).toBe(true);
        expect(showText('home', false, { isSettingsModalOpen: true })).toBe(false);
        expect(showText('home', true, { isPanelOpen: true })).toBe(false);
        expect(showText('lattice', true)).toBe(false);
    });
});

describe('visualizer blur behind the library wall', () => {
    const blur = (currentView: string, backdropBlur: boolean, keepsHomeForHandoff = false, isSettingsModalOpen = false) => {
        const { shouldRevealHomeSurface } = buildHomeSurfacePresentation({
            currentView,
            isSettingsModalOpen,
            isPanelOpen: false,
            keepsHomeForHandoff,
        });
        return resolveVisualizerBackdropBlur({ shouldRevealHomeSurface, backdropBlur });
    };

    it('blurs only while the home wall shows and the stage reports blur', () => {
        expect(blur('home', true)).toBe(true);
        expect(blur('home', false)).toBe(false);
        expect(blur('player', true)).toBe(false);
        // 設定彈窗蓋著首頁：牆仍顯示在遮罩下面，模糊留著。
        expect(blur('home', true, false, true)).toBe(true);
        // 進 Lattice 的交接期間首頁牆還露著（窗還開著）：模糊留著。
        expect(blur('lattice', true, true)).toBe(true);
        expect(blur('lattice', true, false)).toBe(false);
    });

    it('styles the visualizer layer with one stable object per state', () => {
        expect(visualizerBackdropStyle(true)).toBe(visualizerBackdropStyle(true));
        expect(visualizerBackdropStyle(true).filter).toBe(`blur(${LIBRARY_BACKDROP_BLUR_PX}px)`);
        expect(visualizerBackdropStyle(false).filter).toBeUndefined();
    });
});
