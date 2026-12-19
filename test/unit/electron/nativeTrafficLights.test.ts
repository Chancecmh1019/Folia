import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// test/unit/electron/nativeTrafficLights.test.ts
// The macOS traffic lights close the window on their own, and wallpaper mode needs a window
// without them. Closing a window also honors the tray preference on other desktop systems.
const require = createRequire(import.meta.url);
const {
    resolveWindowClose,
    shouldRebuildBeforeMacWallpaper,
    shouldRebuildAfterMacWallpaper,
} = require('../../../electron/nativeTrafficLights.cjs');

describe('desktop window: close to tray', () => {
    const hiding = { platform: 'win32', isAppQuitting: false, wallpaperMode: false, closeToTray: true, hasTray: true };

    it('hides the window instead of closing it when close-to-tray is on', () => {
        expect(resolveWindowClose(hiding)).toBe('tray');
    });

    it.each([
        ['the app is quitting', { isAppQuitting: true }],
        ['close-to-tray is off', { closeToTray: false }],
        ['the window is a wallpaper', { wallpaperMode: true }],
    ])('lets the close through when %s', (_label, change) => {
        expect(resolveWindowClose({ ...hiding, ...change })).toBe('close');
    });
});

describe('Windows without a tray', () => {
    it('minimizes to a restorable window instead of killing playback', () => {
        expect(resolveWindowClose({ platform: 'win32', isAppQuitting: false, wallpaperMode: false, closeToTray: true, hasTray: false })).toBe('minimize');
    });
    it('does not change Linux or macOS close behavior', () => {
        for (const platform of ['linux', 'darwin']) {
            expect(resolveWindowClose({ platform, isAppQuitting: false, wallpaperMode: false, closeToTray: true, hasTray: false })).toBe('close');
        }
    });
});

describe('native traffic lights: wallpaper mode', () => {
    it('rebuilds a window with traffic lights before it becomes a wallpaper', () => {
        expect(shouldRebuildBeforeMacWallpaper({ nativeTrafficLights: true, canEnterWallpaper: true, fullscreen: false })).toBe(true);
    });

    it.each([
        ['the entry will be refused', { canEnterWallpaper: false }],
        ['the window is in native full screen', { fullscreen: true }],
        ['the window has no traffic lights', { nativeTrafficLights: false }],
    ])('leaves the window alone when %s', (_label, change) => {
        expect(shouldRebuildBeforeMacWallpaper({ nativeTrafficLights: true, canEnterWallpaper: true, fullscreen: false, ...change })).toBe(false);
    });

    it('rebuilds on the way out only when the setting is on and the window lacks the lights', () => {
        expect(shouldRebuildAfterMacWallpaper({ settingEnabled: true, nativeTrafficLights: false })).toBe(true);
        expect(shouldRebuildAfterMacWallpaper({ settingEnabled: true, nativeTrafficLights: true })).toBe(false);
        expect(shouldRebuildAfterMacWallpaper({ settingEnabled: false, nativeTrafficLights: false })).toBe(false);
    });
});
