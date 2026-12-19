// Decisions for a main window built with the macOS traffic lights (`titleBarStyle: 'hidden'`),
// kept apart from electron/main.cjs so they can be tested without an Electron window.

// Native window controls can close the window without going through the `window-close`
// channel, so "close to tray" has to be honoured in the window's own `close` event. Quitting the
// app sets `isAppQuitting` first and must always get through.
function resolveWindowClose({ platform, isAppQuitting, wallpaperMode, closeToTray, hasTray }) {
    if (isAppQuitting || wallpaperMode || closeToTray !== true) return 'close';
    if (hasTray) return 'tray';
    // A tray icon can be unavailable during Windows shell startup. A taskbar
    // window remains restorable and keeps the same audio engine running.
    return platform === 'win32' ? 'minimize' : 'close';
}

// Wallpaper mode needs a frameless window, so one built with traffic lights is rebuilt before it
// sinks. Not when the entry is going to be refused anyway (the rebuild would only reload the page
// and leave a window without its lights), and not while it is in native full screen, where the
// entry is deferred until the window has left full screen.
function shouldRebuildBeforeMacWallpaper({ nativeTrafficLights, canEnterWallpaper, fullscreen }) {
    return nativeTrafficLights === true && canEnterWallpaper === true && !fullscreen;
}

// Leaving wallpaper mode keeps the frameless window it was shown in; with the setting on, the
// lights only come back on a window built for them.
function shouldRebuildAfterMacWallpaper({ settingEnabled, nativeTrafficLights }) {
    return settingEnabled === true && nativeTrafficLights !== true;
}

module.exports = { resolveWindowClose, shouldRebuildBeforeMacWallpaper, shouldRebuildAfterMacWallpaper };
