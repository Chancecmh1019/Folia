import type React from 'react';
import type {
    LibraryDeclaredActions,
    LibrarySuiteId,
    LibrarySuiteManifest,
    LibrarySuiteStageProps,
    LibrarySuiteTransitions,
    LibrarySurfaceId,
    LibrarySurfacePropsMap,
} from './core/suite/suite.contract';
import { buildLibrarySuiteIndex, DEFAULT_LIBRARY_SUITE_ID, isLibrarySuiteChoiceAvailable } from './core/suite/librarySuites';

// src/library/registry.ts
// Library 的 suite 登入檔：從各 suite 的 `suites/<id>/entry.ts` 自動發現（照 visualizer registry 的做法，
// eager glob；entry 裡除預設 suite 外的元件必須是 React.lazy），按 surface 與當前選中的 suite 解析由誰渲染——
// 選中的 suite 沒實現就回退預設 suite（grid）。純規則在 core/suite/librarySuites，這裡只做發現與型別還原。
// 只有 UI 側（首頁外殼、集合宿主、suite 切換、DEV 浮層、探針）引用它；core 與 stores 不碰。

type LibrarySuiteEntryModule = { default?: LibrarySuiteManifest };

const suiteEntryModules = import.meta.glob<LibrarySuiteEntryModule>('./suites/*/entry.ts', { eager: true });

const SUITE_INDEX = buildLibrarySuiteIndex(Object.entries(suiteEntryModules).map(([path, module]) => {
    if (!module.default) {
        throw new Error(`[LibraryRegistry] Missing default export in ${path}`);
    }
    return module.default;
}));

export { DEFAULT_LIBRARY_SUITE_ID };

/** 當前建置裡可用的 suite（預設 suite 在最前）。DEV 浮層的按鈕、探針的 suite 列表都來自這裡。 */
export const listLibrarySuites = (): readonly LibrarySuiteManifest[] => SUITE_INDEX.suites;

export const hasLibrarySuite = (suiteId: string): suiteId is LibrarySuiteId => SUITE_INDEX.has(suiteId);

export const getLibrarySuite = (suiteId: string): LibrarySuiteManifest | undefined => SUITE_INDEX.get(suiteId);

/**
 * 實際生效的 suite：store 裡存的選擇可能是這個建置裡沒有的（初始選擇、舊版本的記錄），那時生效的是預設 suite。
 * 設定項、命令面板的 picker 與 DEV 浮層展示「當前 suite」都用它，不直接讀 store 的值。
 */
export const resolveActiveLibrarySuiteId = (suiteId: string): LibrarySuiteId => SUITE_INDEX.resolveId(suiteId);

/** 有沒有得選（可用的 suite 不止一套）：設定項與命令面板共用這一個判斷。 */
export const hasLibrarySuiteChoice = (): boolean => isLibrarySuiteChoiceAvailable(SUITE_INDEX.suites);

export type ResolvedLibrarySurface<Surface extends LibrarySurfaceId> = {
    /** 實際渲染這個 surface 的 suite（回退時是預設 suite）。 */
    suiteId: LibrarySuiteId;
    component: React.ComponentType<LibrarySurfacePropsMap[Surface]>;
    /**
     * 這套 suite 在這個 surface 上宣告的動作；同一組輸入總是同一個物件，可以直接當 props 傳。
     * 型別按 surface 收窄（賬戶 surface 是 LibraryAccountDeclaredActions）：建索引時已按 surface 校驗過動作清單。
     */
    declaredActions: LibrarySurfacePropsMap[Surface]['declaredActions'];
    transitions: LibrarySuiteTransitions | undefined;
    isFallback: boolean;
};

const resolvedCache = new Map<string, ResolvedLibrarySurface<LibrarySurfaceId>>();

/**
 * 這個 surface 由誰渲染：選中的 suite 實現了就用它，否則（或 id 未知、在這個建置裡不可用）回退預設 suite。
 * 結果按 (surface, 實際 suite, 回退狀態) 快取，元件引用穩定——在兩個都回退到網格的 suite 之間切換不會讓網格重新掛載。
 */
export const resolveLibrarySurface = <Surface extends LibrarySurfaceId>(
    surface: Surface,
    suiteId: string,
): ResolvedLibrarySurface<Surface> => {
    const resolved = SUITE_INDEX.resolve(surface, suiteId);
    // 未知或當前建置不可用的 id 共用解析結果；快取大小由有限的 surface / suite 組合決定。
    const cacheKey = `${surface}\u0000${resolved.suite.id}\u0000${resolved.isFallback}`;
    const cached = resolvedCache.get(cacheKey);
    if (cached) return cached as unknown as ResolvedLibrarySurface<Surface>;

    const result: ResolvedLibrarySurface<Surface> = {
        suiteId: resolved.suite.id,
        // 契約裡的元件只是結構化的最小型別；entry 裡放的都是 React 元件（即時或 lazy），這裡還原。
        component: resolved.declaration.component as unknown as React.ComponentType<LibrarySurfacePropsMap[Surface]>,
        declaredActions: resolved.declaredActions as LibrarySurfacePropsMap[Surface]['declaredActions'],
        transitions: resolved.suite.transitions,
        isFallback: resolved.isFallback,
    };
    resolvedCache.set(cacheKey, result as unknown as ResolvedLibrarySurface<LibrarySurfaceId>);
    return result;
};

/** 用於門控的有效動作集：渲染這個 surface 的那套 suite 宣告的動作（再與 core 能力取交集的是 surface 自己）。 */
export const resolveLibrarySurfaceActions = (surface: LibrarySurfaceId, suiteId: string): LibraryDeclaredActions => (
    resolveLibrarySurface(surface, suiteId).declaredActions
);

/** 聲明瞭轉場層的 suite（宿主常駐渲染它們的 Overlay，只有當前負責集合層的那套收到 enabled）。 */
export const listLibrarySuiteOverlays = (): ReadonlyArray<{
    suiteId: LibrarySuiteId;
    Overlay: React.ComponentType<{ enabled: boolean }>;
}> => SUITE_INDEX.suites.flatMap(suite => (
    suite.transitions?.Overlay
        ? [{ suiteId: suite.id, Overlay: suite.transitions.Overlay as unknown as React.ComponentType<{ enabled: boolean }> }]
        : []
));

export type ResolvedLibraryStage = {
    /** stage 所屬的 suite（就是生效的 suite）。 */
    suiteId: LibrarySuiteId;
    component: React.ComponentType<LibrarySuiteStageProps>;
};

/**
 * 生效 suite 的 stage（B1）：宿主只掛這一個。id 未知或不可用時生效的是預設 suite（grid 沒有 stage），結果為 null；
 * 選中的 suite 沒宣告 stage 也是 null（stage 屬於整套 suite，不回退）。同一套 suite 總是同一個物件。
 */
export const resolveLibraryStage = (suiteId: string): ResolvedLibraryStage | null => (
    // 契約裡的元件只是結構化的最小型別；entry 裡放的是 React 元件（非預設 suite 為 lazy），這裡只還原型別。
    SUITE_INDEX.resolveStage(suiteId) as unknown as ResolvedLibraryStage | null
);

/**
 * 生效 suite 的 stage 是否參與與 Lattice 的翻牌交接（manifest 的 stageWallHandoff）。離開 Lattice 回首頁的那一刻
 * stage 還沒掛上，App 的交接 director 用它決定要不要讓 Lattice 留著等 stage 接手；沒有 stage（grid / TUI）時為 false。
 */
export const libraryStageHandsOffWall = (suiteId: string): boolean => {
    const stage = resolveLibraryStage(suiteId);
    return Boolean(stage && SUITE_INDEX.get(stage.suiteId)?.stageWallHandoff);
};

/**
 * 「完成」（返回按鈕）時忘掉這一層的佈局記錄：問**每一套**可用的 suite，不只是正在渲染它的那套
 * （在 TUI 裡看完的集合，下次在網格里開啟也從頭開始）。沒有佈局記錄的 suite 不宣告 layout。
 */
export const forgetLibraryLayouts = (sessionKey: string): void => {
    for (const suite of SUITE_INDEX.suites) {
        suite.layout?.forget(sessionKey);
    }
};
