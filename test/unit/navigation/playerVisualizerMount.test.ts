import { describe, expect, it } from 'vitest';
import { buildHomeSurfacePresentation } from '../../../src/components/app/presentation/buildHomeSurfacePresentation';
import { shouldMountPlayerVisualizer } from '../../../src/components/app/presentation/playerVisualizerMount';

// test/unit/navigation/playerVisualizerMount.test.ts
// App 背景層 visualizer 的掛載條件：Lattice 的既有條件不變，再加「首頁顯示著 + stage 報遮擋 + 已穩定」時解除安裝（B6b）。

type Case = {
    currentView: string;
    isSettingsModalOpen?: boolean;
    isPanelOpen?: boolean;
    hasLatticeExited?: boolean;
    libraryOccludesPlayer: boolean;
    hasLibraryOcclusionSettled: boolean;
};

/** 走 App 的真實組裝：shouldRevealHomeSurface 來自 buildHomeSurfacePresentation。 */
const mounts = ({
    currentView,
    isSettingsModalOpen = false,
    isPanelOpen = false,
    hasLatticeExited = true,
    libraryOccludesPlayer,
    hasLibraryOcclusionSettled,
}: Case) => {
    const { shouldRevealHomeSurface } = buildHomeSurfacePresentation({ currentView, isSettingsModalOpen, isPanelOpen });
    return shouldMountPlayerVisualizer({
        currentView,
        hasLatticeExited,
        shouldRevealHomeSurface,
        libraryOccludesPlayer,
        hasLibraryOcclusionSettled,
    });
};

describe('shouldMountPlayerVisualizer', () => {
    it('unmounts only on an unobstructed home whose stage occludes the player and has settled', () => {
        expect(mounts({ currentView: 'home', libraryOccludesPlayer: true, hasLibraryOcclusionSettled: true })).toBe(false);
    });

    it('keeps the visualizer mounted until the occlusion settles (home still fading in)', () => {
        expect(mounts({ currentView: 'home', libraryOccludesPlayer: true, hasLibraryOcclusionSettled: false })).toBe(true);
    });

    it('keeps the visualizer mounted when the stage does not occlude (grid, TUI, translucent looks)', () => {
        for (const hasLibraryOcclusionSettled of [false, true]) {
            for (const currentView of ['home', 'player', 'search']) {
                expect(mounts({ currentView, libraryOccludesPlayer: false, hasLibraryOcclusionSettled })).toBe(true);
            }
        }
    });

    it('remounts as soon as home stops showing: player view or panel over home', () => {
        const occluded = { libraryOccludesPlayer: true, hasLibraryOcclusionSettled: true };
        expect(mounts({ currentView: 'player', ...occluded })).toBe(true);
        expect(mounts({ currentView: 'home', isPanelOpen: true, ...occluded })).toBe(true);
    });

    // 2026-10-09：設定彈窗蓋著首頁時牆仍顯示在半透明遮罩下面，透出來的是牆不是播放頁：實色牆照舊遮擋，不重掛。
    it('stays unmounted under the settings dialog over a solid home', () => {
        const occluded = { libraryOccludesPlayer: true, hasLibraryOcclusionSettled: true };
        expect(mounts({ currentView: 'home', isSettingsModalOpen: true, ...occluded })).toBe(false);
        expect(mounts({ currentView: 'home', isSettingsModalOpen: true, libraryOccludesPlayer: false, hasLibraryOcclusionSettled: false })).toBe(true);
        // 播放頁上開啟設定不受影響。
        expect(mounts({ currentView: 'player', isSettingsModalOpen: true, ...occluded })).toBe(true);
    });

    it('keeps the Lattice rule unchanged whatever the library reports', () => {
        for (const libraryOccludesPlayer of [false, true]) {
            for (const hasLibraryOcclusionSettled of [false, true]) {
                const library = { libraryOccludesPlayer, hasLibraryOcclusionSettled };
                expect(mounts({ currentView: 'lattice', hasLatticeExited: false, ...library })).toBe(false);
                // 剛離開 Lattice、退出動畫還沒結束。
                expect(mounts({ currentView: 'player', hasLatticeExited: false, ...library })).toBe(false);
                expect(mounts({ currentView: 'home', hasLatticeExited: false, ...library })).toBe(false);
            }
        }
        expect(mounts({ currentView: 'player', libraryOccludesPlayer: false, hasLibraryOcclusionSettled: false })).toBe(true);
    });

    it('matches the previous condition whenever no stage occludes', () => {
        for (const currentView of ['home', 'player', 'lattice', 'search']) {
            for (const hasLatticeExited of [false, true]) {
                for (const isSettingsModalOpen of [false, true]) {
                    expect(mounts({
                        currentView,
                        hasLatticeExited,
                        isSettingsModalOpen,
                        libraryOccludesPlayer: false,
                        hasLibraryOcclusionSettled: false,
                    })).toBe(currentView !== 'lattice' && hasLatticeExited);
                }
            }
        }
    });

    it('stays mounted while a wall handoff asks for it, even on Lattice or behind a solid report', () => {
        for (const currentView of ['home', 'lattice']) {
            expect(shouldMountPlayerVisualizer({
                currentView,
                hasLatticeExited: false,
                shouldRevealHomeSurface: currentView === 'home',
                libraryOccludesPlayer: true,
                hasLibraryOcclusionSettled: true,
                handoffKeepsVisualizer: true,
            })).toBe(true);
        }
        expect(shouldMountPlayerVisualizer({
            currentView: 'lattice',
            hasLatticeExited: false,
            shouldRevealHomeSurface: false,
            libraryOccludesPlayer: false,
            hasLibraryOcclusionSettled: false,
            handoffKeepsVisualizer: false,
        })).toBe(false);
    });
});
