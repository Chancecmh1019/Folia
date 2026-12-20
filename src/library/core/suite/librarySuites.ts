import type { LibraryAccountActionId } from '../account/account.contract';
import type { CollectionMutationCapabilities } from '../collection/mutations/mutations.contract';
import type {
    LibraryActionId,
    LibraryArtistActionId,
    LibraryDeclaredActions,
    LibraryHomeActionId,
    LibrarySuiteId,
    LibrarySuiteManifest,
    LibrarySuiteStageProps,
    LibrarySurfaceComponent,
    LibrarySurfaceDeclaration,
    LibrarySurfaceId,
    LibrarySurfacePropsMap,
} from './suite.contract';
import { assertLibrarySuiteChromeActions } from './suiteChrome';

// src/library/core/suite/librarySuites.ts
// suite 清單的純規則：建索引（去重、預設 suite 必須實現全部 surface、丟掉不可用的）、按 surface 解析
// 「由哪套 suite 渲染」（沒實現就回退預設 suite）、宣告的動作與 core 能力取交集。
// registry.ts 只負責用 glob 發現 entry，再把清單交給這裡；單測直接喂假清單。
// account surface（A5）同樣整體回退：選中的 suite 沒宣告它就由網格的登入彈窗與確認框答覆；聲明瞭就必須列全
// 基礎動作（LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS），缺了在建索引時拋錯。

/** 預設 suite：任何 suite 沒實現的 surface 都由它渲染，所以它必須實現全部 surface。 */
export const DEFAULT_LIBRARY_SUITE_ID: LibrarySuiteId = 'grid';

/** 沒有建置變數覆蓋時的初始選擇：bravais（下一版起的預設，2026-10-10 使用者定）。 */
const LIBRARY_SUITE_INITIAL_CHOICE_FALLBACK: LibrarySuiteId = 'bravais';

/**
 * 初始選擇的取值：建置變數（VITE_LIBRARY_INITIAL_SUITE）給了非空值就用它，否則用內建的初始選擇。
 * 這裡不判斷合法性——初始選擇可以是當前建置裡沒有的 suite，渲染時照常經 registry 回退到預設 suite。
 */
export const resolveLibrarySuiteInitialChoice = (override: unknown): LibrarySuiteId => (
    typeof override === 'string' && override.trim() ? override.trim() : LIBRARY_SUITE_INITIAL_CHOICE_FALLBACK
);

/**
 * 初始選擇：使用者從沒選過 suite（儲存裡沒有記錄）時 store 的初值。與預設 suite（回退 suite）是兩回事：
 * 預設 suite 負責兜底渲染，初始選擇只是「沒選過的人先看到哪套」。測試配置用 VITE_LIBRARY_INITIAL_SUITE=grid 釘住。
 */
export const LIBRARY_SUITE_INITIAL_CHOICE: LibrarySuiteId = resolveLibrarySuiteInitialChoice(
    import.meta.env.VITE_LIBRARY_INITIAL_SUITE,
);

/** 可用的 suite 不止一套時才有得選（設定項、命令面板與 DEV 浮層都按它決定出不出現）。 */
export const isLibrarySuiteChoiceAvailable = (suites: readonly unknown[]): boolean => suites.length > 1;

export const LIBRARY_SURFACE_IDS: readonly LibrarySurfaceId[] = ['home', 'collection', 'artist', 'account'];

/** 集合 surface 的全部動作（與 LibraryActionId 一一對應，單測核對）。 */
export const LIBRARY_ACTION_IDS: readonly LibraryActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    'shuffle-scope',
    'enqueue-scope',
    'collect',
    'collect-scope',
    'save-to-playlist',
    'filter',
    'sort',
    'reload',
    'resume-sync',
    'remove-entry',
    'subscribe',
    'rename',
    'delete-collection',
    'resync-folder',
    'resync-all-folders',
    'reorder-playlist',
    'export-playlist',
    'save-to-folia',
    'refresh-from-origin',
    'edit-entity',
    'set-cover',
    'organize-song-info',
    'match-song',
    'add-to-playlist',
    'create-playlist',
    'daily-date',
    'open-album',
    'open-artist',
];

/** 首頁 surface 的全部動作（與 LibraryHomeActionId 一一對應，單測核對）。 */
export const LIBRARY_HOME_ACTION_IDS: readonly LibraryHomeActionId[] = [
    'directory-filter',
    'directory-select',
    'directory-play-selection',
    'directory-enqueue-selection',
    'directory-create-playlist',
    'directory-remove-selection',
    'directory-rescan-root',
    'directory-remove-root',
    'directory-clear-ignore',
    'directory-manage-hidden',
    'directory-toggle-hidden',
    'home-import-folder',
    'home-refresh-folders',
    'home-import-playlist',
    'home-refresh-navidrome',
    'explore-collect',
    'explore-save-to-playlist',
];

/** 歌手頁 surface 的全部動作（與 LibraryArtistActionId 一一對應，單測核對）。 */
export const LIBRARY_ARTIST_ACTION_IDS: readonly LibraryArtistActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    'shuffle-scope',
    'enqueue-scope',
    'filter',
    'reload',
    'resume-sync',
    'edit-entity',
    'open-album',
    'open-artist',
    'open-all-songs',
];

/** 賬戶 surface 的全部動作（與 LibraryAccountActionId 一一對應，單測核對）。 */
export const LIBRARY_ACCOUNT_ACTION_IDS: readonly LibraryAccountActionId[] = [
    'account-login',
    'account-login-method',
    'account-switch-confirm',
    'account-select',
    'account-logout',
    'account-login-diagnostics',
    'account-backend-restart',
];

/**
 * 聲明瞭 account surface 就必須實現的基礎動作：登入（二維碼、狀態、重試、關閉）、多方式 provider 的選方式、
 * 切換確認。它們會阻塞流程（必須有人答覆），所以 account surface 不按動作逐項回退——少一個就是清單錯誤，
 * 建索引時拋錯（與未知動作同樣在啟動時暴露），而不是悄悄把整個 surface 交回網格、讓作者以為自己的介面在用。
 * 推薦動作（account-select / account-logout，首頁賬戶列表）與可選動作（診斷、後端重啟）沒宣告時那一項不顯示。
 */
export const LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS: readonly LibraryAccountActionId[] = [
    'account-login',
    'account-login-method',
    'account-switch-confirm',
];

/** 每個 surface 的動作清單（建索引時按 surface 校驗宣告）。 */
const KNOWN_ACTIONS_BY_SURFACE: { readonly [Surface in LibrarySurfaceId]: readonly string[] } = {
    home: LIBRARY_HOME_ACTION_IDS,
    collection: LIBRARY_ACTION_IDS,
    artist: LIBRARY_ARTIST_ACTION_IDS,
    account: LIBRARY_ACCOUNT_ACTION_IDS,
};

/**
 * 由變更控制器判定的動作 → 它在 CollectionMutationCapabilities 裡的能力鍵。沒列出的動作（播放、範圍、篩選、
 * 排序、重新拉取、續傳）的能力來自資源與 useCollectionActions。editCollection 不對應動作：編輯模式屬於
 * renderer（網格的區域性動作 toggle-edit-mode）。
 */
export const LIBRARY_ACTION_MUTATION_CAPABILITY: {
    readonly [Action in LibraryActionId]?: Exclude<keyof CollectionMutationCapabilities, 'editCollection'>;
} = {
    'remove-entry': 'removeEntry',
    subscribe: 'subscribe',
    rename: 'rename',
    'delete-collection': 'deleteCollection',
    'resync-folder': 'resyncFolder',
    'resync-all-folders': 'resyncAllFolders',
    'reorder-playlist': 'reorderPlaylist',
    'export-playlist': 'exportPlaylist',
    'save-to-folia': 'saveToFolia',
    'refresh-from-origin': 'refreshFromOrigin',
    'edit-entity': 'editEntity',
    'set-cover': 'setCover',
    'organize-song-info': 'organizeSongInfo',
    'match-song': 'matchSong',
    'add-to-playlist': 'addToPlaylist',
    'create-playlist': 'createPlaylist',
    'daily-date': 'dailyDate',
};

const NO_EXTRA_ACTIONS: readonly string[] = Object.freeze([]);

/** 一個 surface 由哪套 suite 渲染、它聲明瞭什麼。同一組輸入總是返回同一個物件（可以直接當 props 傳）。 */
export type ResolvedLibrarySuiteSurface<Surface extends LibrarySurfaceId> = {
    suite: LibrarySuiteManifest;
    declaration: LibrarySurfaceDeclaration<LibrarySurfacePropsMap[Surface]>;
    declaredActions: LibraryDeclaredActions;
    /** 選中的 suite 沒實現這個 surface，由預設 suite 代為渲染。 */
    isFallback: boolean;
};

/** 生效 suite 的 stage（B1）。同一套 suite 總是同一個物件。 */
export type ResolvedLibrarySuiteStage = {
    suiteId: LibrarySuiteId;
    component: LibrarySurfaceComponent<LibrarySuiteStageProps>;
};

export type LibrarySuiteIndex = {
    /** 可用的 suite，預設 suite 在最前，其餘按 id。 */
    suites: readonly LibrarySuiteManifest[];
    defaultSuite: LibrarySuiteManifest;
    has: (suiteId: string) => boolean;
    get: (suiteId: string) => LibrarySuiteManifest | undefined;
    /** 實際生效的 suite id：可用就是它自己，未知或當前建置不可用時是預設 suite。 */
    resolveId: (suiteId: string) => LibrarySuiteId;
    /** 選中的 suite 實現了就用它，否則（或 id 未知）回退預設 suite。 */
    resolve: <Surface extends LibrarySurfaceId>(surface: Surface, suiteId: string) => ResolvedLibrarySuiteSurface<Surface>;
    /**
     * 生效 suite 的 stage：先經 resolveId（未知或不可用的 id 是預設 suite），再看它有沒有宣告 stage；沒有就是 null。
     * stage 不按 surface 回退——它屬於整套 suite，選中的 suite 沒有 stage 時不會借用預設 suite 的。
     */
    resolveStage: (suiteId: string) => ResolvedLibrarySuiteStage | null;
};

const toDeclaredActions = (declaration: LibrarySurfaceDeclaration<unknown>): LibraryDeclaredActions => Object.freeze({
    actions: declaration.actions,
    extraActions: declaration.extraActions ?? NO_EXTRA_ACTIONS,
});

/**
 * 建 suite 索引。清單有問題就在啟動時拋錯（而不是等到某個 surface 渲染時才發現）：重複 id、
 * 預設 suite 缺失或沒實現全部 surface、聲明瞭清單之外的動作。available === false 的 suite 被丟掉。
 * account surface 另要列全基礎動作（LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS）；外觀動作（chromeActions）按
 * ./suiteChrome 的 assertLibrarySuiteChromeActions 校驗。
 */
export const buildLibrarySuiteIndex = (
    manifests: readonly LibrarySuiteManifest[],
    defaultSuiteId: LibrarySuiteId = DEFAULT_LIBRARY_SUITE_ID,
): LibrarySuiteIndex => {
    const byId = new Map<string, LibrarySuiteManifest>();
    for (const manifest of manifests) {
        if (byId.has(manifest.id)) {
            throw new Error(`[LibrarySuites] Duplicate suite id "${manifest.id}"`);
        }
        for (const surface of Object.keys(manifest.surfaces) as LibrarySurfaceId[]) {
            if (!LIBRARY_SURFACE_IDS.includes(surface)) {
                throw new Error(`[LibrarySuites] Suite "${manifest.id}" declares unknown surface "${surface}"`);
            }
            const known = KNOWN_ACTIONS_BY_SURFACE[surface];
            const declared: readonly string[] = manifest.surfaces[surface]?.actions ?? [];
            const unknownAction = declared.find(action => !known.includes(action));
            if (unknownAction) {
                throw new Error(`[LibrarySuites] Suite "${manifest.id}" declares unknown action "${unknownAction}" on ${surface}`);
            }
            const missingRequired = surface === 'account'
                ? LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS.filter(action => !declared.includes(action))
                : [];
            if (missingRequired.length > 0) {
                throw new Error(`[LibrarySuites] Suite "${manifest.id}" declares the account surface without the required action(s) ${missingRequired.join(', ')}`);
            }
        }
        assertLibrarySuiteChromeActions(manifest.id, manifest.chromeActions);
        if (manifest.available !== false) byId.set(manifest.id, manifest);
    }

    const defaultSuite = byId.get(defaultSuiteId);
    if (!defaultSuite) {
        throw new Error(`[LibrarySuites] Default suite "${defaultSuiteId}" is missing`);
    }
    const missing = LIBRARY_SURFACE_IDS.filter(surface => !defaultSuite.surfaces[surface]);
    if (missing.length > 0) {
        throw new Error(`[LibrarySuites] Default suite "${defaultSuiteId}" must implement every surface; missing ${missing.join(', ')}`);
    }

    const suites = [
        defaultSuite,
        ...[...byId.values()].filter(suite => suite !== defaultSuite).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    ];

    // 預先算好每個 (suite, surface) 的解析結果：宿主每次渲染都會問，答案必須是同一個物件。
    const resolved = new Map<string, Map<LibrarySurfaceId, ResolvedLibrarySuiteSurface<LibrarySurfaceId>>>();
    for (const suite of suites) {
        const perSurface = new Map<LibrarySurfaceId, ResolvedLibrarySuiteSurface<LibrarySurfaceId>>();
        for (const surface of LIBRARY_SURFACE_IDS) {
            const own = suite.surfaces[surface];
            const renderer = own ? suite : defaultSuite;
            const declaration = (own ?? defaultSuite.surfaces[surface]!) as LibrarySurfaceDeclaration<unknown>;
            const shared = resolved.get(renderer.id)?.get(surface);
            perSurface.set(surface, {
                suite: renderer,
                declaration: declaration as ResolvedLibrarySuiteSurface<LibrarySurfaceId>['declaration'],
                // 回退時與預設 suite 自己的解析共用同一份宣告物件。
                declaredActions: shared?.declaredActions ?? toDeclaredActions(declaration),
                isFallback: !own,
            });
        }
        resolved.set(suite.id, perSurface);
    }
    const stages = new Map<string, ResolvedLibrarySuiteStage>();
    for (const suite of suites) {
        if (suite.stage) stages.set(suite.id, Object.freeze({ suiteId: suite.id, component: suite.stage }));
    }
    const resolveId = (suiteId: string): LibrarySuiteId => (byId.has(suiteId) ? suiteId : defaultSuite.id);

    return {
        suites,
        defaultSuite,
        has: suiteId => byId.has(suiteId),
        get: suiteId => byId.get(suiteId),
        resolveId,
        resolve: <Surface extends LibrarySurfaceId>(surface: Surface, suiteId: string) => (
            (resolved.get(suiteId) ?? resolved.get(defaultSuite.id)!).get(surface) as unknown as ResolvedLibrarySuiteSurface<Surface>
        ),
        resolveStage: suiteId => stages.get(resolveId(suiteId)) ?? null,
    };
};

/**
 * 宣告 ∩ core 能力：available 是 core 此刻認為能做的動作，只留下 suite 也聲明瞭的，順序按 available。
 */
export const intersectDeclaredActions = (
    declared: LibraryDeclaredActions,
    available: readonly LibraryActionId[],
): LibraryActionId[] => available.filter(action => declared.actions.includes(action));

/**
 * 變更控制器判定的那部分動作：suite 聲明瞭、且這個集合支援的（不看 enabled——進行中、載入中的動作
 * 仍然出現，只是不可用）。suite 用它決定自己的變更入口出不出現（TUI 的 Delete、星標、改名……）；
 * 命令面板走 core/collection/collectionSurface 的 GRID_SURFACE_ACTION_SOURCES，結果與這裡一致。
 */
export const resolveDeclaredMutationActions = (
    declared: LibraryDeclaredActions,
    capabilities: CollectionMutationCapabilities,
): LibraryActionId[] => declared.actions.filter((action): action is LibraryActionId => {
    const key = LIBRARY_ACTION_MUTATION_CAPABILITY[action as LibraryActionId];
    return key ? capabilities[key].supported : false;
});
