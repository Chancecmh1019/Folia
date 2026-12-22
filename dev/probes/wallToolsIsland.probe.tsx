import { useEffect, useState } from 'react';
import type { ProbeDefinition } from './definition';
import type { SongResult } from '../../src/types';
import { WallToolsSurface } from '../../src/components/wall/WallToolsButton';
import { WallToolsHostContext, type WallToolsHost, type WallToolsHostSnapshot } from '../../src/components/wall/wallToolsHost';
import { registerOnlineMusicProvider } from '../../src/services/onlineMusic/providerRegistry';
import type { OnlineMusicProvider } from '../../src/types/onlineMusic';
import { usePlaybackStore } from '../../src/stores/usePlaybackStore';
import { useLatticeSettingsStore } from '../../src/stores/useLatticeSettingsStore';
import { getPlaybackSongKey } from '../../src/utils/appPlaybackGuards';
import { moveQueueItem, moveQueueItemToNext } from '../../src/utils/queueReorder';
import { resolveTextOnAccent } from '../../src/components/app/presentation/buildAppStyle';
import type { IslandProbeApi, IslandProbeCall } from './wallToolsIsland/islandProbeApi';

// dev/probes/wallToolsIsland.probe.tsx
// 牆面工具面板的佇列浮島（components/wall/WallToolsQueueIsland）：就地掛一份 WallToolsSurface（沒有 dock），外面包一個
// 假宿主——佇列動作直接改 usePlaybackStore（與真 App 的 createQueueMutations 一樣的語義），每一次呼叫記進
// window.__wallToolsIslandProbe.calls()。預設 200 首線上歌、第 0 首在播；seed({ local: true }) 換成全是本地歌的佇列
// （能存為本地歌單）。用例經 window.__wallToolsIslandProbe 切私人 FM、外部舞臺、日光與讓下一次儲存失敗；
// setAccentMatchesText 把強調色換成正文色（預設暗色主題就是這樣），--text-on-accent 與真 App 一樣由 buildAppStyle 的
// resolveTextOnAccent 從底色與正文色裡挑。

// 可用性：外部舞臺播放時不能洗牌（與真 App 的 selectQueueShufflable 一致），其餘時候都能。
let snapshot: WallToolsHostSnapshot = { themeGeneration: 'ready', canShuffleQueue: true };
const snapshotListeners = new Set<() => void>();
const setProbeStage = (on: boolean) => {
    usePlaybackStore.getState().setActivePlaybackContext(on ? 'stage' : 'main');
    snapshot = { ...snapshot, canShuffleQueue: !on };
    for (const listener of snapshotListeners) listener();
};

const buildQueue = (count: number, local: boolean): SongResult[] => Array.from({ length: count }, (_, index) => {
    const id = `${local ? 'local' : 'island'}-${index}`;
    const base = {
        id,
        name: `Island Track ${index}`,
        artists: [{ id: index % 7, name: `Island Artist ${index % 7}` }],
        album: { id: 1, name: 'Island Album' },
        durationMs: 180_000,
    };
    if (local) {
        return { ...base, isLocal: true, localRef: { songId: id }, sourceRef: { kind: 'local', mediaId: id } } as unknown as SongResult;
    }
    return {
        ...base,
        sourceRef: { kind: 'online', providerId: 'netease', mediaId: id },
        // 第 3 首在它的平臺上已下架（下面登記的探針音源按 privilege.st < 0 判）：行上帶「不可用」標籤。
        ...(index === 3 ? { privilege: { st: -200 } } : {}),
    } as SongResult;
});

// 音源外接成模組（Folium 2）以後探針頁裡沒有任何平臺：歌能不能播由歌所屬的音源自己說（playback.getAvailability），
// 沒有音源就一律「不知道」、行上不出標籤。這裡登記一個只會回答這一件事的探針音源。
const PROBE_PROVIDER = {
    id: 'netease',
    displayName: 'Probe source',
    capabilities: {},
    normalizeSong: (raw: unknown) => raw,
    playback: {
        getAvailability: (song: SongResult) => (
            ((song as { privilege?: { st?: number } }).privilege?.st ?? 0) < 0 ? { state: 'unavailable' } : { state: 'playable' }
        ),
    },
} as unknown as OnlineMusicProvider;
registerOnlineMusicProvider(PROBE_PROVIDER);

let calls: IslandProbeCall[] = [];
let failNextSave = false;
const record = (call: IslandProbeCall) => {
    calls = [...calls, call];
};
const editQueue = (edit: (queue: SongResult[]) => SongResult[]) => {
    const { playQueue } = usePlaybackStore.getState();
    const next = edit(playQueue);
    if (next !== playQueue) usePlaybackStore.getState().setPlayQueue(next);
};

/** 假宿主：身份穩定（模組級），佇列動作改播放 store，其餘只記賬。 */
const PROBE_HOST: WallToolsHost = {
    getSnapshot: () => snapshot,
    subscribe: listener => {
        snapshotListeners.add(listener);
        return () => snapshotListeners.delete(listener);
    },
    shuffleQueue: () => record({ kind: 'shuffleQueue' }),
    generateTheme: () => record({ kind: 'generateTheme' }),
    previewVolume: () => record({ kind: 'previewVolume' }),
    openPlayer: () => record({ kind: 'openPlayer' }),
    openSettings: () => record({ kind: 'openSettings' }),
    playQueueSong: song => {
        record({ kind: 'playQueueSong', id: String(song.id) });
        usePlaybackStore.getState().setCurrentSong(song);
    },
    playQueueSongNext: index => {
        record({ kind: 'playQueueSongNext', index });
        editQueue(queue => {
            const { currentSong } = usePlaybackStore.getState();
            const currentKey = currentSong ? getPlaybackSongKey(currentSong) : null;
            const currentIndex = currentKey ? queue.findIndex(song => getPlaybackSongKey(song) === currentKey) : -1;
            // 與真 App 的 createQueueMutations.moveQueueSongToNext 同一個純函式。
            return moveQueueItemToNext(queue, index, currentIndex);
        });
    },
    moveQueueSongToEnd: index => {
        record({ kind: 'moveQueueSongToEnd', index });
        editQueue(queue => moveQueueItem(queue, index, queue.length - 1));
    },
    removeQueueSong: index => {
        record({ kind: 'removeQueueSong', index });
        editQueue(queue => queue.filter((_, songIndex) => songIndex !== index));
    },
    moveQueueSong: (from, to) => {
        record({ kind: 'moveQueueSong', from, to });
        editQueue(queue => moveQueueItem(queue, from, to));
    },
    clearQueue: () => {
        record({ kind: 'clearQueue' });
        editQueue(() => []);
    },
    saveQueueAsPlaylist: async name => {
        record({ kind: 'saveQueueAsPlaylist', name });
        if (failNextSave) {
            failNextSave = false;
            throw new Error('probe: save refused');
        }
    },
};

const seed: IslandProbeApi['seed'] = ({ count = 200, currentIndex = 0, local = false } = {}) => {
    const queue = buildQueue(count, local);
    usePlaybackStore.setState({ playQueue: queue, currentSong: queue[currentIndex] ?? null, isFmMode: false, activePlaybackContext: 'main' });
    setProbeStage(false);
};

/** 探針的兩套主題色（暗 / 日光）；accentMatchesText 時強調色換成正文色。 */
const probeThemeVars = (isDaylight: boolean, accentMatchesText: boolean) => {
    const background = isDaylight ? '#efe9df' : '#121016';
    const text = isDaylight ? '#1c1917' : '#f7f4ee';
    const accent = accentMatchesText ? text : isDaylight ? '#b45309' : '#f59e0b';
    return {
        backgroundColor: background,
        color: text,
        ['--bg-color' as string]: background,
        ['--text-primary' as string]: text,
        ['--text-accent' as string]: accent,
        ['--text-on-accent' as string]: resolveTextOnAccent(accent, background, text),
    };
};

function WallToolsIslandProbe() {
    const [isDaylight, setIsDaylight] = useState(false);
    const [accentMatchesText, setAccentMatchesText] = useState(false);
    const [helpLines, setHelpLines] = useState(1);

    useEffect(() => {
        calls = [];
        failNextSave = false;
        seed();
        window.__wallToolsIslandProbe = {
            calls: () => calls,
            clearCalls: () => {
                calls = [];
            },
            queueIds: () => usePlaybackStore.getState().playQueue.map(song => String(song.id)),
            currentId: () => {
                const song = usePlaybackStore.getState().currentSong;
                return song ? String(song.id) : null;
            },
            seed,
            setCurrent: index => usePlaybackStore.getState().setCurrentSong(usePlaybackStore.getState().playQueue[index] ?? null),
            setFmMode: on => usePlaybackStore.getState().setIsFmMode(on),
            setStage: setProbeStage,
            setDaylight: setIsDaylight,
            setAccentMatchesText,
            setHelpLines,
            failNextSave: () => {
                failNextSave = true;
            },
            islandPreference: () => useLatticeSettingsStore.getState().wallToolsQueueIslandOpen,
        };
        return () => {
            delete window.__wallToolsIslandProbe;
        };
    }, []);

    return (
        <div
            className="relative h-screen w-screen overflow-hidden"
            data-probe-daylight={isDaylight}
            style={probeThemeVars(isDaylight, accentMatchesText)}
        >
            {/* 面板外面的一塊空地：點它應當收起面板與浮島。 */}
            <button type="button" data-probe-outside="" className="absolute left-6 top-6 rounded-lg px-3 py-2 text-xs opacity-60">
                outside
            </button>
            <WallToolsHostContext.Provider value={PROBE_HOST}>
                <WallToolsSurface
                    idPrefix="probe-wall-tools"
                    label="Wall tools"
                    isDaylight={isDaylight}
                    entries={[]}
                    help={Array.from({ length: helpLines }, (_, index) => <li key={index}><span>Probe help line {index + 1}</span><kbd>Ctrl K</kbd></li>)}
                />
            </WallToolsHostContext.Provider>
        </div>
    );
}

const definition: ProbeDefinition = {
    id: 'wallToolsIsland',
    title: '牆面工具 · 佇列浮島',
    description: '就地掛牆面工具面板與佇列浮島，假宿主直接改播放 store（200 首）。驗證開合與偏好、點歌、懸停動作、拖拽與鍵盤排序、清空 / 存為歌單、FM 與舞臺只讀、Esc 分層、明暗兩套樣式。',
    Component: WallToolsIslandProbe,
};

export default definition;
