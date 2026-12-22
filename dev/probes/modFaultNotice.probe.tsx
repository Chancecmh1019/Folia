import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motionValue } from 'framer-motion';
import i18n from '../../src/i18n/config';
import AppDialogs from '../../src/components/app/dialogs/AppDialogs';
import ModsPage from '../../src/components/modal/settings/pages/ModsPage';
import { SettingsKitThemeContext, settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { SettingsAnchorProvider, useSettingsAnchorStore } from '../../src/components/modal/settings/navigation/SettingsAnchorContext';
import { DAYLIGHT_THEME, DEFAULT_THEME } from '../../src/services/baseThemes';
import { useDesktopSettingsStore } from '../../src/stores/useDesktopSettingsStore';
import { useStatusMessage } from '../../src/stores/useStatusMessageStore';
import type { FoliumStageContext } from '../../src/mods/folium/contract';
import { FoliumMountHost } from '../../src/mods/runtime/FoliumMountHost';
import type { FoliumHostContext } from '../../src/mods/folium/helpers';
import { installFoliumFaultNotice } from '../../src/mods/runtime/faultNotice';
import { commandsRegistry, runFoliumCommand } from '../../src/mods/folium/registries/commands';
import { FoliumProgressButtons, useFoliumProgressContext } from '../../src/mods/folium/registries/progress';
import { visualizersRegistry } from '../../src/mods/folium/registries/visualizers';
import { foliumMountName } from '../../src/mods/folium/kinds';
import { getFoliumIssues, setFoliumFaultNoticeMuted } from '../../src/mods/runtime/status';
import type { ModRuntimeInfo } from '../../src/mods/types';
import { useModsStore } from '../../src/mods/useModsStore';
import type { ProbeDefinition } from './definition';
// dev/probes/modFaultNotice.probe.tsx

/**
 * 模組出錯時用的人看到的兩處：應用頂上的那條提示，和「設定 → 模組」裡這個模組那一行。
 *
 * 都是真的：主程序橋換成這裡的假橋，列出兩個模組；出錯的那個的介面程式碼是下面這段文字，經真的載入器啟動，
 * 它的歌詞樣式一掛載就拋錯、進度條旁的按鈕每次時間變化都拋錯、命令執行失敗、自己還記了一條 log.error。
 * 提示是真的 AppDialogs 畫的，那一行是真的 ModsPage 畫的。
 *
 * 地址上的引數：view=notice | row（看提示還是看那一行），theme=dark | light，lang=zh-CN | en | in，
 * piece=visualizer | button | start（先出錯的是哪一種條目，決定提示上的那句話），muted=1（先替這個模組選好「不再提示」）。
 *
 * 那一行上的開銷（啟動用了多久、執行時每幀多少、出錯幾次、「慢」的標記）也看這裡：
 * slow=1 讓第二個模組真的慢（啟動等 1.6 秒，每次時間變化空轉 12 毫秒，時鐘連著走 3 秒），主程序那一半的數是假橋給的；
 * open=<模組 id> 指定展開哪一行；skipped=1 是「這次不帶模組啟動」時的樣子（假橋報每個模組這次沒有啟動）。
 */
const FAILING_CLIENT = `
export default function activate(folium) {
    if (globalThis.__probeModFailsAtStart) throw new Error('settings.json: unexpected token');
    folium.registries.visualizers.register({
        id: 'text',
        label: { 'zh-CN': '虹光', en: 'Aurora' },
        mount: () => { throw new Error("Cannot read properties of undefined (reading 'glow')"); },
    });
    folium.registries.progressButtons.register({
        id: 'like',
        slot: 'progress.trailing',
        mount: (container, ctx) => {
            ctx.onPlaybackTime(() => { throw new Error('heart is not defined'); });
        },
    });
    folium.registries.commands.register({
        id: 'export',
        label: { 'zh-CN': '匯出', en: 'Export' },
        run: () => { throw new Error('ffmpeg exited with code 1'); },
    });
    folium.log.error('could not reach the lyrics server');
}
`;

const modInfo = (id: string, name: string, clientUrl: string | null): ModRuntimeInfo => ({
    id,
    name,
    version: '1.2.0',
    author: 'Probe',
    description: null,
    permissions: [],
    status: 'loaded',
    error: null,
    enabled: true,
    trustStale: false,
    signature: { status: 'unsigned', reason: null, keyId: null, keyLabel: null, signedAt: null },
    devSource: false,
    experimental: [],
    embedOrigins: [],
    folia: null,
    hasMain: false,
    clientUrl,
});

/* A client that really is slow: its start waits 1.6 s, and its listener keeps the thread for 12 ms each time. */
const SLOW_CLIENT = `
export default async function activate(folium) {
    folium.registries.progressButtons.register({
        id: 'clock',
        slot: 'progress.trailing',
        mount: (container, ctx) => {
            ctx.onPlaybackTime(() => {
                const until = performance.now() + 12;
                while (performance.now() < until) { /* busy */ }
            });
        },
    });
    await new Promise((resolve) => setTimeout(resolve, 1600));
}
`;

const FAILING_ID = 'probe-aurora';
const QUIET_ID = 'probe-quiet';
const dataUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const listedMods = (slow: boolean, skipped: boolean): ModRuntimeInfo[] => [
    modInfo(FAILING_ID, '虹光歌詞', dataUrl(FAILING_CLIENT)),
    modInfo(QUIET_ID, 'Quiet Clock', slow ? dataUrl(SLOW_CLIENT) : null),
].map((mod) => (skipped ? { ...mod, status: 'skipped', clientUrl: null } : mod));
/* What the main-process gate would have counted for the two Node entries. */
const MAIN_STATS = {
    [FAILING_ID]: { calls: 2, totalMs: 3.2, longestMs: 2.1, failures: 0 },
    [QUIET_ID]: { calls: 6, totalMs: 212.4, longestMs: 180.2, failures: 0 },
};

const clock = motionValue(0);
// One object for every render: a new context identity would mount the lyric style again.
const NO_STAGE = {} as FoliumHostContext<FoliumStageContext>;
const BAR_COLORS = { fill: '#fff', track: '#555', text: '#fff' };

/* The mod's progress-bar button, on a real progress context. */
const ButtonBar: React.FC = () => {
    const ctx = useFoliumProgressContext({ currentTime: clock, duration: 200, onSeek: () => {}, colors: BAR_COLORS });
    return <FoliumProgressButtons slot="progress.trailing" ctx={ctx} />;
};

const ModFaultNoticeProbe: React.FC = () => {
    const params = useMemo(() => new URLSearchParams(window.location.search), []);
    const view = params.get('view') === 'row' ? 'row' : 'notice';
    const piece = params.get('piece') ?? 'visualizer';
    const slow = params.get('slow') === '1';
    const skipped = params.get('skipped') === '1';
    const isDaylight = params.get('theme') === 'light';
    const theme = isDaylight ? DAYLIGHT_THEME : DEFAULT_THEME;
    const kitTheme = useMemo(() => ({ isDaylight, theme }), [isDaylight, theme]);
    const anchorStore = useSettingsAnchorStore();
    const message = useStatusMessage();
    // booting → the mod's client has started → its pieces are on the page and have failed.
    const [stage, setStage] = useState<'booting' | 'started' | 'failed'>('booting');

    useEffect(() => {
        let cancelled = false;
        const boot = async () => {
            await i18n.changeLanguage(params.get('lang') ?? 'zh-CN');
            setFoliumFaultNoticeMuted(FAILING_ID, params.get('muted') === '1');
            (globalThis as { __probeModFailsAtStart?: boolean }).__probeModFailsAtStart = piece === 'start';
            (window as unknown as { electron: unknown }).electron = {
                mods: {
                    listMods: async () => ({
                        mods: listedMods(slow, skipped),
                        ffmpeg: { available: true, path: 'ffmpeg', version: '8.1.2', candidates: [] },
                        directories: ['C:/Users/probe/AppData/Roaming/Folia/mods'],
                        startSkipped: skipped,
                    }),
                    getModCallStats: async () => ({ stats: slow ? MAIN_STATS : {} }),
                    getFfmpegStatus: async () => ({ ffmpeg: { available: true, path: 'ffmpeg', version: '8.1.2', candidates: [] } }),
                    onModsStateChanged: () => () => {},
                    onExportProgress: () => () => {},
                    onModLog: () => () => {},
                },
            };
            useModsStore.setState({ bridgeAvailable: true });
            useDesktopSettingsStore.setState({ modSystemEnabled: true });
            installFoliumFaultNotice();
            // The store hands the list to the real loader, which starts the client.
            await useModsStore.getState().refresh();
            // Started: its lyric style is registered, or (piece=start) its start has failed.
            // In a run without mods nothing starts, so there is nothing to wait for.
            const started = () => skipped || Boolean(visualizersRegistry.get(`${FAILING_ID}:text`)) || getFoliumIssues(FAILING_ID).length > 0;
            for (let tries = 0; tries < 100 && !started(); tries += 1) {
                await new Promise((resolve) => { setTimeout(resolve, 20); });
            }
            if (cancelled) return;
            useModsStore.getState().selectMod(params.get('open') ?? FAILING_ID);
            setStage('started');
        };
        void boot();
        return () => { cancelled = true; };
    }, [params, piece, slow, skipped]);

    // Once its pieces are mounted: the clock moves (the button fails each time) and the command is run.
    // Once only: StrictMode runs an effect twice.
    const drivenRef = useRef(false);
    useEffect(() => {
        if (stage !== 'started') return;
        // StrictMode's second run while the first is still moving the clock: that one ends the stage.
        if (slow && drivenRef.current) return;
        if (piece !== 'start' && !skipped && !drivenRef.current) {
            drivenRef.current = true;
            for (let tick = 1; tick <= 37; tick += 1) clock.set(tick);
            const command = commandsRegistry.get(`${FAILING_ID}:export`);
            if (command) void runFoliumCommand(command, {});
            if (slow) {
                // The clock keeps moving for three seconds, as while a song plays: the cost while
                // running is counted over the seconds in which the listeners ran.
                let tick = 37;
                const timer = setInterval(() => {
                    tick += 1;
                    clock.set(tick);
                }, 16);
                setTimeout(() => {
                    clearInterval(timer);
                    setStage('failed');
                }, 3000);
                return;
            }
        }
        setStage('failed');
    }, [stage, piece, slow, skipped]);

    const visualizer = stage === 'booting' ? null : visualizersRegistry.get(`${FAILING_ID}:text`);
    const pieces = stage === 'booting' ? null : (
        <div className="pointer-events-none absolute left-0 top-0 h-10 w-40 opacity-0">
            {visualizer && piece !== 'button' ? (
                <FoliumMountHost<FoliumStageContext>
                    modId={FAILING_ID}
                    where={`visualizer ${visualizer.id}`}
                    entryKind={foliumMountName('visualizers', 'visualizer')}
                    entryId={visualizer.id}
                    mount={visualizer.def.def.mount}
                    ctx={NO_STAGE}
                />
            ) : null}
            <ButtonBar />
        </div>
    );

    return (
        <div
            className={`relative min-h-screen p-6 ${isDaylight ? 'bg-zinc-200' : 'bg-zinc-950'}`}
            style={{ '--text-primary': theme.primaryColor, '--text-secondary': theme.secondaryColor } as React.CSSProperties}
            data-probe-mod-fault={stage}
        >
            {pieces}
            <AppDialogs
                model={{
                    statusToasts: message
                        ? [{ ...message, isDaylight, toastKey: `${message.type}:${message.text}:${message.nonce ?? 0}` }]
                        : [],
                }}
            />
            {view === 'row' && stage !== 'booting' ? (
                <div
                    data-probe-window
                    className="st-window mx-auto mt-20 rounded-2xl bg-[var(--st-win)] px-4 pb-6 pt-4 text-[color:var(--st-t1)]"
                    style={{ ...settingsTokens(isDaylight, theme), ...kitMotionTokens(false), width: 760, maxWidth: '100%' }}
                >
                    <SettingsKitThemeContext.Provider value={kitTheme}>
                        <SettingsAnchorProvider store={anchorStore} section="mods">
                            <ModsPage />
                        </SettingsAnchorProvider>
                    </SettingsKitThemeContext.Provider>
                </div>
            ) : null}
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'modFaultNotice',
    title: '模組出錯：提示和設定裡那一行',
    description: '一個介面程式碼會拋錯的假模組經真的載入器啟動：頂上是出錯提示（兩個按鈕），view=row 時是「設定 → 模組」里它那一行（出錯的地方、次數、開關、開銷）；slow=1 加一個真的慢的模組（「慢」的標記），skipped=1 是這次不帶模組啟動時的樣子。',
    Component: ModFaultNoticeProbe,
};

export default probe;
