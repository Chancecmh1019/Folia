import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as NoticeModule from '../../src/components/external-sources/externalSourcesNotice';
import type * as InstallModule from '../../src/components/external-sources/externalSourceInstall';
import { explore, type FormalAction } from './explorer';

// test/formal/externalSourcesNotice.model.test.ts
// 外部音源提示（src/components/external-sources/externalSourcesNotice.ts）和它用的按音源去重的安裝
// （src/components/external-sources/externalSourceInstall.ts）的有界窮舉模型。兩個音源排隊：a 是“用過”的（有「移除」），
// b 是開箱引導裡沒裝上的；動作是啟動流程開啟提示、提示裡的三條路（移除、下載推薦模組、去模組市場）和關掉、「設定 → 音源」
// 那一行的安裝（提示是模態的，只在提示沒開著時能點）、社群模組確認答應或不答應，以及在路上的下載、清除各自以各種結果了結，
// 這些動作的所有交錯。
// 要保證的是（模組對外的承諾，見兩個檔案的檔案頭）：
//   - 同一音源同時只下載一次，誰來要都併到正在進行的那次；running 和在路上的下載一致；
//   - 安裝中、移除中按鈕互斥：移除中別的回答都不起作用、也關不掉；安裝中（包括別處發起的同一音源的安裝）不能移除；
//   - 每個音源的回答一次執行裡最多記一次；安裝失敗、社群模組沒答應、清除被拒或失敗都不記，之後關掉也不記；
//   - 從提示發起的安裝裝上了就記 installed，提示中途關掉也照常記，並用提示條說結果；只從音源頁發起的不記；
//   - 清除成功或部分成功記 removed 並輪到下一個；
//   - 放著不管，在路上的下載和清除都了結後，不再有安裝中、移除中的標記，也沒有音源停在 running。
//
// 依賴都換成這裡的替身：下載（模組市場的 install）和清除（clearSourceData）交回一個由動作來了結的 promise，社群模組確認、
// 開啟模組、讀持有情況都立即答。每個動作之後等到微任務和動態 import 都跑完再看結果。提示裡哪些安裝在等結果、關沒關掉
// （模組裡的 installingUnseen）由模型自己按規格記賬，放進觀察值。

type SourceId = 'a' | 'b';
const SOURCES: SourceId[] = ['a', 'b'];
const AWESOME: Record<SourceId, string> = { a: 'a-mod', b: 'b-mod' };

const world = vi.hoisted(() => ({
    /** 社群模組的原生確認答不答應。 */
    communityDeclines: false,
    /** 還在路上的下載，按先後。 */
    downloads: [] as Array<{ modId: string; settle: (ok: boolean) => void }>,
    /** 還在路上的清除，按先後。 */
    clears: [] as Array<{ sourceId: string; settle: (answer: { ok: boolean; error?: string }) => void }>,
    /** 裝上了推薦模組的音源（之後讀持有情況時它有一行）。 */
    held: new Set<string>(),
    /** 記下來的回答（externalSourcesNotice 的 ANSWERS_KEY）。 */
    stored: new Map<string, string>(),
    /** 每個音源的回答被寫了幾次。 */
    writes: {} as Record<string, number>,
    /** 最近一條提示條。 */
    toasts: [] as string[],
}));

const NOTICE_ANSWERS_KEY = 'folia_external_source_notices';

vi.mock('../../src/i18n/config', () => ({ default: { t: (key: string) => key } }));

vi.mock('../../src/stores/storagePrimitives', () => ({
    getStoredString: (key: string, fallback: string) => world.stored.get(key) ?? fallback,
    setStoredString: (key: string, value: string) => {
        if (key === NOTICE_ANSWERS_KEY) {
            const before = JSON.parse(world.stored.get(key) ?? '{}') as Record<string, string>;
            const after = JSON.parse(value) as Record<string, string>;
            for (const [sourceId, answer] of Object.entries(after)) {
                if (before[sourceId] !== answer || !(sourceId in before)) world.writes[sourceId] = (world.writes[sourceId] ?? 0) + 1;
            }
        }
        world.stored.set(key, value);
    },
    listStoredKeysStartingWith: () => [],
}));

vi.mock('../../src/stores/useDesktopSettingsStore', () => ({
    useDesktopSettingsStore: {
        getState: () => ({
            modSystemEnabled: true,
            handleToggleCommunityMods: async () => !world.communityDeclines,
        }),
    },
}));

vi.mock('../../src/stores/useStatusMessageStore', () => ({
    setStatusMessage: (message: { type: string }) => { world.toasts.push(message.type); },
}));
vi.mock('../../src/stores/useSettingsModalStore', () => ({ openSettings: () => {} }));
vi.mock('../../src/stores/useOnlineProviderAccountStore', () => ({
    useOnlineProviderAccountStore: { getState: () => ({ chosenProviderId: '', setActiveProviderId: () => {} }) },
}));

vi.mock('../../src/mods/ipc', () => ({
    getSourceStates: async () => ({
        states: {},
        sources: [...world.held].map(sourceId => ({ sourceId, modId: `${sourceId}-mod`, tier: 'user', takeover: false })),
        externalSources: { a: { awesome: 'a-mod' } },
    }),
    listMods: async () => ({ mods: [...world.held].map(sourceId => ({ id: `${sourceId}-mod`, enabled: true, sources: [] })), startSkipped: false }),
    assignSourceClaim: async () => ({ ok: true }),
}));

vi.mock('../../src/mods/market/useModMarketStore', () => ({
    useModMarketStore: {
        getState: () => ({
            requestQuery: () => {},
            install: (modId: string) => new Promise<{ ok: boolean; error?: string }>((resolve) => {
                world.downloads.push({
                    modId,
                    settle: (ok) => {
                        if (ok) world.held.add(modId.replace(/-mod$/, ''));
                        resolve(ok ? { ok: true } : { ok: false, error: 'market-offline:ENOTFOUND' });
                    },
                });
            }),
        }),
    },
}));
vi.mock('../../src/mods/useModsStore', () => ({
    useModsStore: {
        getState: () => ({
            mods: SOURCES.map(sourceId => ({ id: `${sourceId}-mod`, enabled: false, sources: [] })),
            toggleMod: async () => ({ ok: true }),
            refresh: async () => {},
        }),
    },
}));
vi.mock('../../src/mods/market/modSwitch', () => ({ switchModOn: async () => ({ ok: true }) }));
vi.mock('../../src/mods/runtime/sourceSwitches', () => ({
    clearSourceData: (sourceId: string) => new Promise((resolve) => { world.clears.push({ sourceId, settle: resolve }); }),
}));

vi.mock('../../src/components/external-sources/externalSourceUsage', () => ({
    readExternalSourceTraces: async () => ({ pageStore: ['cookie'], recordedState: null }),
    hasUsedExternalSource: () => true,
}));

interface System {
    notice: typeof NoticeModule;
    install: typeof InstallModule;
    /** 規格的賬：提示發起（或並進去）、還在等結果的安裝，以及等的時候提示關沒關掉。 */
    awaiting: Partial<Record<SourceId, 'seen' | 'unseen'>>;
    /** 這一步裡新出現的提示條。 */
    lastToasts: string[];
}

interface Observed {
    items: string[];
    isOpen: boolean;
    installing: boolean;
    error: string | null;
    removing: boolean;
    removeError: string | null;
    status: string;
    running: string[];
    failed: string[];
    downloads: string[];
    clears: string[];
    held: string[];
    answers: Record<string, string>;
    writes: Record<string, number>;
    communityDeclines: boolean;
    awaiting: Partial<Record<SourceId, 'seen' | 'unseen'>>;
    /** 不可列舉，JSON.stringify 看不到。 */
    lastToasts?: string[];
}

/** 等到微任務和動態 import（替身模組已預先載入）都跑完。 */
const quiesce = async () => {
    for (let round = 0; round < 4; round += 1) await new Promise<void>((resolve) => { setImmediate(resolve); });
};

const answers = (): Record<string, string> => JSON.parse(world.stored.get(NOTICE_ANSWERS_KEY) ?? '{}') as Record<string, string>;

const step = async (system: System, act: () => void) => {
    const toasts = world.toasts.length;
    act();
    await quiesce();
    system.lastToasts = world.toasts.slice(toasts);
};

const first = (system: System) => system.notice.useExternalSourcesNoticeStore.getState().items.at(0) ?? null;

/** 提示裡點「下載推薦模組」：之後提示在等這個音源的結果（發起了，或並進了別處的那次）。 */
const installFromNotice = (system: System) => {
    const item = first(system);
    const wasInstalling = system.notice.useExternalSourcesNoticeStore.getState().installing;
    const wasRemoving = system.notice.useExternalSourcesNoticeStore.getState().removing;
    void system.notice.installFromExternalSourcesPrompt();
    if (item && !wasInstalling && !wasRemoving) system.awaiting[item.sourceId as SourceId] = 'seen';
};

/** 關掉提示：安裝中關掉的那個音源，之後由安裝自己記結果。 */
const closeNotice = (system: System) => {
    const state = system.notice.useExternalSourcesNoticeStore.getState();
    const item = state.items.at(0);
    system.notice.closeExternalSourcesPrompt();
    if (item && state.installing && !state.removing && system.awaiting[item.sourceId as SourceId]) {
        system.awaiting[item.sourceId as SourceId] = 'unseen';
    }
};

/** 「去模組市場找更多」：和關掉一樣。 */
const openMarket = (system: System) => {
    system.notice.openExternalSourceMarket();
};

const settleDownload = (system: System, sourceId: SourceId, ok: boolean) => {
    const index = world.downloads.findIndex(download => download.modId === AWESOME[sourceId]);
    const [download] = world.downloads.splice(index, 1);
    download.settle(ok);
};

const actions = (system: System): FormalAction<System>[] => {
    const state = system.notice.useExternalSourcesNoticeStore.getState();
    const item = state.items.at(0) ?? null;
    const list: FormalAction<System>[] = [];
    if (item && !state.isOpen) {
        list.push({ label: 'open', run: s => step(s, () => s.notice.openExternalSourcesPrompt()) });
    }
    if (item && state.isOpen) {
        // 按鈕在介面上會變灰，這裡照樣去按：模組自己的守法要擋住。
        list.push(
            { label: 'install', run: s => step(s, () => installFromNotice(s)) },
            { label: 'close', run: s => step(s, () => closeNotice(s)) },
            { label: 'market', run: s => step(s, () => openMarket(s)) },
        );
        if (item.reason === 'used') list.push({ label: 'remove', run: s => step(s, () => { void s.notice.removeFromExternalSourcesPrompt(); }) });
    }
    // 「設定 → 音源」那一行：提示是模態的，開著時點不到；裝上了的音源不再有這一行。
    if (!state.isOpen) {
        for (const sourceId of SOURCES) {
            if (!world.held.has(sourceId)) {
                list.push({ label: `settings install ${sourceId}`, run: s => step(s, () => { void s.install.installExternalSourceMod({ sourceId, awesome: AWESOME[sourceId] }); }) });
            }
        }
    }
    for (const sourceId of SOURCES) {
        if (world.downloads.some(download => download.modId === AWESOME[sourceId])) {
            list.push(
                { label: `download ${sourceId} ok`, run: s => step(s, () => settleDownload(s, sourceId, true)) },
                { label: `download ${sourceId} fails`, run: s => step(s, () => settleDownload(s, sourceId, false)) },
            );
        }
    }
    if (world.clears.length > 0) {
        const answersByLabel: Record<string, { ok: boolean; error?: string }> = {
            'clear ok': { ok: true },
            'clear partial': { ok: false, error: 'clear-partial' },
            'clear declined': { ok: false, error: 'clear-declined' },
            'clear fails': { ok: false, error: 'source-not-found' },
        };
        for (const [label, answer] of Object.entries(answersByLabel)) {
            list.push({ label, run: s => step(s, () => { world.clears.shift()?.settle(answer); }) });
        }
    }
    list.push({ label: 'toggle community answer', run: s => step(s, () => { world.communityDeclines = !world.communityDeclines; }) });
    return list;
};

const observe = (system: System): Observed => {
    const state = system.notice.useExternalSourcesNoticeStore.getState();
    const installs = system.install.useExternalSourceInstalls.getState();
    const observed: Observed = {
        items: state.items.map(item => `${item.sourceId}:${item.reason}`),
        isOpen: state.isOpen,
        installing: state.installing,
        error: state.error,
        removing: state.removing,
        removeError: state.removeError,
        status: state.status,
        running: [...installs.running].sort(),
        failed: Object.keys(installs.failed).sort(),
        downloads: world.downloads.map(download => download.modId),
        clears: world.clears.map(clear => clear.sourceId),
        held: [...world.held].sort(),
        answers: answers(),
        writes: { ...world.writes },
        communityDeclines: world.communityDeclines,
        awaiting: { ...system.awaiting },
    };
    Object.defineProperty(observed, 'lastToasts', { value: system.lastToasts, enumerable: false });
    return observed;
};

/** 下載的結果到了：提示在等它的那一份賬結掉。 */
const settleAwaiting = (system: System) => {
    for (const sourceId of SOURCES) {
        if (system.awaiting[sourceId] && !world.downloads.some(download => download.modId === AWESOME[sourceId])
            && !system.install.useExternalSourceInstalls.getState().running.has(sourceId)) {
            delete system.awaiting[sourceId];
        }
    }
};

const noticeFields = (observed: Observed) => JSON.stringify([observed.items, observed.isOpen, observed.installing, observed.error, observed.removing, observed.removeError]);
const sourceOf = (label: string) => label.split(' ')[1] as SourceId;

describe('formal: external sources notice', () => {
    beforeAll(() => {
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    it('installs a source once at a time, keeps install and remove apart, records each answer once and never a failure', async () => {
        const result = await explore<System, Observed>({
            name: 'externalSourcesNotice',
            // 約一千個狀態，14 步內走完；留兩步餘量。
            maxDepth: 16,
            maxStates: 60000,
            setup: async () => {
                world.communityDeclines = false;
                world.downloads.length = 0;
                world.clears.length = 0;
                world.held.clear();
                world.stored.clear();
                world.writes = {};
                world.toasts.length = 0;
                vi.resetModules();
                const notice = await import('../../src/components/external-sources/externalSourcesNotice');
                const install = await import('../../src/components/external-sources/externalSourceInstall');
                // The modules they load on demand, loaded now so a dynamic import settles within quiesce().
                await Promise.all([
                    import('../../src/mods/market/useModMarketStore'),
                    import('../../src/mods/useModsStore'),
                    import('../../src/mods/market/modSwitch'),
                    import('../../src/mods/runtime/sourceSwitches'),
                ]);
                await notice.loadExternalSourcesNotice();
                notice.reportExternalSourceInstallFailure('b', 'b-mod', 'market-offline:ENOTFOUND');
                return { notice, install, awaiting: {}, lastToasts: [] };
            },
            actions: system => actions(system).map(action => ({
                label: action.label,
                run: async (target) => {
                    await action.run(target);
                    settleAwaiting(target);
                },
            })),
            observe,
            invariants: {
                '同一音源同时最多一次下载': ({ downloads }) => (
                    new Set(downloads).size === downloads.length ? null : `在路上的下载：${downloads.join('、')}`
                ),
                'running 就是在路上的下载': ({ running, downloads }) => {
                    const downloading = downloads.map(modId => modId.replace(/-mod$/, '')).sort();
                    return JSON.stringify(running) === JSON.stringify(downloading) ? null : `running ${running.join('、') || '无'}，下载 ${downloading.join('、') || '无'}`;
                },
                '安装中与移除中不同时': ({ installing, removing }) => (installing && removing ? '安装中又在移除' : null),
                '提示在装就有它的下载在路上': ({ installing, items, running }) => (
                    installing && !running.includes(items[0]?.split(':')[0] ?? '') ? `提示在装 ${items[0]}，它没在 running 里` : null
                ),
                '移除中就有它的清除在路上': ({ removing, items, clears }) => (
                    removing && clears[0] !== items[0]?.split(':')[0] ? `提示在移除 ${items[0]}，在路上的清除是 ${clears.join('、') || '无'}` : null
                ),
                '不在一个音源装着的时候清除它': ({ clears, running }) => {
                    const both = clears.find(sourceId => running.includes(sourceId));
                    return both ? `${both} 在装，又在清除` : null;
                },
                '每个音源的回答最多记一次': ({ writes }) => {
                    const twice = Object.entries(writes).find(([, count]) => count > 1);
                    return twice ? `${twice[0]} 的回答记了 ${twice[1]} 次` : null;
                },
                '有排着的就是 owed，没有就是 none': ({ items, status }) => (
                    (items.length > 0 ? 'owed' : 'none') === status ? null : `排着 ${items.length} 个，status 是 ${status}`
                ),
            },
            transitions: {
                '移除中别的回答不起作用，也关不掉': (before, label, after) => {
                    if (!before.removing || !['install', 'close', 'market'].includes(label)) return null;
                    if (noticeFields(before) !== noticeFields(after)) return `${label} 改了提示`;
                    if (after.downloads.length > before.downloads.length) return `${label} 发起了下载`;
                    return JSON.stringify(before.answers) === JSON.stringify(after.answers) ? null : `${label} 记了回答`;
                },
                '安装中（不论谁发起的）不能移除': (before, label, after) => {
                    if (label !== 'remove') return null;
                    const sourceId = before.items[0]?.split(':')[0] ?? '';
                    if (!before.installing && !before.running.includes(sourceId)) return null;
                    if (after.clears.length > before.clears.length) return '安装中发起了清除';
                    return noticeFields(before) === noticeFields(after) ? null : 'remove 在安装中改了提示';
                },
                '安装中不能再回答别的（关掉除外）': (before, label, after) => {
                    if (!before.installing || !['install', 'market'].includes(label)) return null;
                    if (after.downloads.length > before.downloads.length) return `${label} 又发起了下载`;
                    return noticeFields(before) === noticeFields(after) ? null : `${label} 在安装中改了提示`;
                },
                '失败不记录': (before, label, after) => {
                    const failing = label.endsWith(' fails') || label === 'clear declined' || label === 'clear fails'
                        || (label === 'close' && (before.error !== null || before.removeError !== null))
                        || (label === 'install' && before.communityDeclines);
                    if (!failing) return null;
                    return JSON.stringify(before.answers) === JSON.stringify(after.answers) ? null : `${label} 之后记了 ${JSON.stringify(after.answers)}`;
                },
                '提示发起的安装装上了就记 installed（中途关掉也照常），并在关掉时用提示条说': (before, label, after) => {
                    if (!label.startsWith('download ') || !label.endsWith(' ok')) return null;
                    const sourceId = sourceOf(label);
                    const waiting = before.awaiting[sourceId];
                    if (!waiting) {
                        return before.answers[sourceId] === after.answers[sourceId] ? null : `只有音源页在装 ${sourceId}，却记了 ${after.answers[sourceId]}`;
                    }
                    if (after.answers[sourceId] !== 'installed') return `${sourceId} 装上了，记的是 ${after.answers[sourceId] ?? '（没记）'}`;
                    if (waiting === 'unseen' && !after.lastToasts?.includes('success')) return `${sourceId} 关掉提示后装上了，没有提示条`;
                    return null;
                },
                '关掉提示后装失败了用提示条说': (before, label, after) => {
                    if (!label.startsWith('download ') || !label.endsWith(' fails')) return null;
                    return before.awaiting[sourceOf(label)] === 'unseen' && !after.lastToasts?.includes('error') ? '关掉提示后装失败了，没有提示条' : null;
                },
                '清除成功或部分成功记 removed，轮到下一个': (before, label, after) => {
                    if (label !== 'clear ok' && label !== 'clear partial') return null;
                    const sourceId = before.clears[0];
                    if (after.answers[sourceId] !== 'removed') return `${sourceId} 清掉了，记的是 ${after.answers[sourceId] ?? '（没记）'}`;
                    return after.items[0]?.startsWith(`${sourceId}:`) ? `${sourceId} 清掉了还排在最前` : null;
                },
            },
            eventually: {
                '下载和清除都了结后，没有安装中、移除中，也没有音源停在 running': {
                    drive: async () => {
                        while (world.downloads.length > 0 || world.clears.length > 0) {
                            world.downloads.shift()?.settle(true);
                            world.clears.shift()?.settle({ ok: true });
                            await quiesce();
                        }
                    },
                    holds: ({ installing, removing, running }) => (
                        installing || removing || running.length > 0 ? `停在 installing=${installing} removing=${removing} running=${running.join('、')}` : null
                    ),
                },
            },
        });
        // 狀態空間有限：深度內必須走完，否則上面的結論只對短序列成立。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(500);
    }, 600_000);
});
