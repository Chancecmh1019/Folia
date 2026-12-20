import { DESKTOP_FEATURES_GEOMETRY as D } from '../../surfaces/basics/desktopFeatures.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/basics/foliaDesktop.target.ts
// 桌面端獨有的三樣：桌布模式、系統托盤、遙控視窗。
//
// 這三樣的共同點是它們都不在應用介面裡 —— 一個把視窗沉到桌面最底層，一個住在系統托盤，
// 一個是另開的視窗。在應用裡翻遍設定也看不到它們長什麼樣，所以這一章的示意圖畫的是
// 一整塊桌面，而不是 Folia 自己的介面。
//
// 只在桌面版存在，所以整個目標掛 isAvailable：瀏覽器裡講一遍三個打不開的功能是純噪聲。

const page = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.12, width: 0.6, height: 0.56, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'desktop-features',
    labelKey: 'ponder.anchors.desktop.page',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'page', rect, role: 'region', labelKey }
);

const anchors = {
    page,
    mainWindow: region(D.mainWindow, 'ponder.anchors.desktop.mainWindow'),
    trayIcon: region(D.trayIcon, 'ponder.anchors.desktop.trayIcon'),
    trayMenu: region(D.trayMenu, 'ponder.anchors.desktop.trayMenu'),
    remoteWindow: region(D.remoteWindow, 'ponder.anchors.desktop.remoteWindow'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：桌布模式。視窗沉到桌面最底層，代價是鍵盤不再可用。 */
const wallpaper: PonderSceneScript = {
    id: 'folia-desktop-wallpaper',
    titleKey: 'ponder.scenes.foliaDesktopWallpaper',
    action: {
        kind: 'openSettings',
        anchorId: 'wallpaperMode',
        labelKey: 'ponder.actions.openWallpaperMode',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markWindow', anchor: 'mainWindow', intensity: [0, 0.6], durationMs: 480, keyframe: true },
        {
            kind: 'caption', id: 'normal',
            textKey: 'ponder.captions.desktop.windowNormal',
            pointTo: { anchor: 'mainWindow' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readNormal' },

        { kind: 'highlight', id: 'dimWindow', anchor: 'mainWindow', intensity: [0.6, 0], durationMs: 400, keyframe: true },
        { kind: 'surfaceState', id: 'sink', anchor: 'page', state: 'wallpaper-on', durationMs: 620, withPrevious: true },
        {
            kind: 'caption', id: 'wallpaper',
            textKey: 'ponder.captions.desktop.wallpaper',
            pointTo: { anchor: 'page' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readWallpaper' },

        {
            kind: 'caption', id: 'wallpaperExit',
            textKey: 'ponder.captions.desktop.wallpaperExit',
            pointTo: { anchor: 'trayIcon' }, durationMs: 6200, keyframe: true,
        },
        { kind: 'pause', id: 'readWallpaperExit' },
    ],
};

/** 第二章：系統托盤。視窗關掉之後 Folia 還在的那個地方。 */
const tray: PonderSceneScript = {
    id: 'folia-desktop-tray',
    titleKey: 'ponder.scenes.foliaDesktopTray',
    action: {
        kind: 'openSettings',
        anchorId: 'desktopTrayBehavior',
        labelKey: 'ponder.actions.openTraySettings',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markTray', anchor: 'trayIcon', intensity: [0, 0.9], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'trayIcon',
            textKey: 'ponder.captions.desktop.trayIcon',
            pointTo: { anchor: 'trayIcon' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readTrayIcon' },

        { kind: 'cursor', id: 'openMenu', to: { anchor: 'trayIcon' }, press: 'tap', durationMs: 640, keyframe: true },
        { kind: 'highlight', id: 'dimTray', anchor: 'trayIcon', intensity: [0.9, 0], durationMs: 400, withPrevious: true },
        { kind: 'surfaceState', id: 'showMenu', anchor: 'page', state: 'tray-menu', transition: 'slide-up', durationMs: 480 },
        {
            kind: 'caption', id: 'trayMenu',
            textKey: 'ponder.captions.desktop.trayMenu',
            pointTo: { anchor: 'trayMenu' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readTrayMenu' },
    ],
};

/** 第三章：遙控視窗。另開的一個小視窗，主視窗不在前臺時也能控制播放。 */
const remote: PonderSceneScript = {
    id: 'folia-desktop-remote',
    titleKey: 'ponder.scenes.foliaDesktopRemote',
    anchors,
    steps: [
        { kind: 'keypress', id: 'openRemote', keys: ['Mod K'], at: { anchor: 'page', y: 1, offset: { y: 20 } }, durationMs: 1100, keyframe: true },
        { kind: 'surfaceState', id: 'showRemote', anchor: 'page', state: 'remote-open', transition: 'zoom', durationMs: 520 },
        {
            kind: 'caption', id: 'remote',
            textKey: 'ponder.captions.desktop.remote',
            pointTo: { anchor: 'remoteWindow' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readRemote' },

        { kind: 'highlight', id: 'markRemote', anchor: 'remoteWindow', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'remoteChrome',
            textKey: 'ponder.captions.desktop.remoteChrome',
            pointTo: { anchor: 'remoteWindow' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readRemoteChrome' },
    ],
};

export default {
    id: 'folia-desktop',
    titleKey: 'ponder.targets.foliaDesktop',
    category: 'desktop',
    summaryKey: 'ponder.summaries.folia_desktop',
    hoverSelector: null,
    // 瀏覽器裡這三樣一個都打不開，講一遍純屬噪聲。
    isAvailable: () => typeof window !== 'undefined' && Boolean(window.electron),
    scenes: [wallpaper, tray, remote],
} satisfies PonderTargetDefinition;
