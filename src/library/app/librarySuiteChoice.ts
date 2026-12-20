import { collectionKey } from '../core/collection/collectionIdentity';
import { useLibrarySuiteStore } from '../core/suite/useLibrarySuiteStore';
import type { LibrarySuiteId } from '../core/suite/suite.contract';
import { getActiveGridViewCollection, useCollectionNavigationStore } from '../../stores/useCollectionNavigationStore';
import { listLibrarySuites, resolveActiveLibrarySuiteId } from '../registry';
import { switchLibrarySuite } from './switchLibrarySuite';

// src/library/app/librarySuiteChoice.ts
// 正式設定項（介面設定的「資料庫介面」與命令面板的 picker）用的 suite 選擇入口：從集合導航快照算出當前會話 key，
// 再走與 DEV 浮層同一條 switchLibrarySuite。展示「當前 suite」一律用實際生效的那套（store 的值可能不可用）。

/** 首頁上切 suite 時交給 switchLibrarySuite 的會話 key（首頁沒有集合瀏覽會話，沖刷什麼都不做）。 */
export const LIBRARY_HOME_SESSION_KEY = 'home';

/**
 * 當前的瀏覽會話 key：導航棧頂那一層的 collectionKey（集合頁與歌手頁都是），在首頁時是 LIBRARY_HOME_SESSION_KEY。
 * 與集合宿主交給 DEV 浮層的 key 同一個演算法（棧頂 → collectionKey）。
 */
export const resolveCurrentLibrarySessionKey = (): string => {
    const active = getActiveGridViewCollection(useCollectionNavigationStore.getState().snapshot);
    return active ? collectionKey(active) : LIBRARY_HOME_SESSION_KEY;
};

/** 使用者在設定或命令面板裡選了一套 suite。 */
export const chooseLibrarySuite = (suiteId: LibrarySuiteId): void => {
    switchLibrarySuite(resolveCurrentLibrarySessionKey(), suiteId);
};

export type LibrarySuiteOption = { id: LibrarySuiteId; labelKey: string };

// 可用的 suite 在建置時就定了，選項算一次，引用穩定。
const SUITE_OPTIONS: readonly LibrarySuiteOption[] = Object.freeze(
    listLibrarySuites().map(suite => ({ id: suite.id, labelKey: suite.labelKey })),
);

/** 設定項與命令面板列出的選項：registry 裡可用的 suite（預設 suite 在最前）。 */
export const listLibrarySuiteOptions = (): readonly LibrarySuiteOption[] => SUITE_OPTIONS;

/**
 * 首啟引導第一頁只問這兩套：網格（經典）與 bravais（無限），順序固定。TUI 這類開發用 suite 即使在這個建置裡
 * 可用也不出現——引導是給第一次開啟的人看的，設定頁與命令面板照舊列出全部可用的 suite。
 */
export const ONBOARDING_LIBRARY_SUITE_IDS: readonly LibrarySuiteId[] = Object.freeze(['grid', 'bravais']);

/** 從可用的 suite 裡挑出引導要問的那幾套（按 ONBOARDING_LIBRARY_SUITE_IDS 的順序）。 */
export const pickOnboardingLibrarySuiteIds = (available: readonly LibrarySuiteId[]): readonly LibrarySuiteId[] => (
    ONBOARDING_LIBRARY_SUITE_IDS.filter(id => available.includes(id))
);

const ONBOARDING_SUITE_IDS = Object.freeze(pickOnboardingLibrarySuiteIds(SUITE_OPTIONS.map(option => option.id)));

/** 首啟引導第一頁的選項。 */
export const listOnboardingLibrarySuiteIds = (): readonly LibrarySuiteId[] => ONBOARDING_SUITE_IDS;

/** 兩套都可用時首啟引導才有「選資料庫介面」那一頁；否則只剩「播放後進入的檢視」一頁。 */
export const hasOnboardingLibrarySuiteChoice = (): boolean => ONBOARDING_SUITE_IDS.length > 1;

/**
 * 首啟提問的「資料庫介面」那一頁關掉時呼叫：把此刻實際生效的 suite 記成使用者的選擇（寫入儲存）。沒點卡片直接確認也算
 * 選了——之後改初始選擇（LIBRARY_SUITE_INITIAL_CHOICE）不會再把這些人帶走。生效的就是它，畫面不變，不走切換。
 */
export const confirmOnboardingLibrarySuite = (): void => {
    const store = useLibrarySuiteStore.getState();
    store.setSuite(resolveActiveLibrarySuiteId(store.suite));
};

/**
 * 首頁這套 suite 是不是一面牆（bravais）：牆與 Lattice 是同一類介面，左下角的正在播放卡片在牆上與在 Lattice 上一樣常在，
 * 不看「在首頁顯示」開關（那個開關管網格 / TUI 的首頁）。
 */
export const isWallLibrarySuite = (suiteId: LibrarySuiteId): boolean => suiteId === 'bravais';

/** 此刻實際生效的 suite（非響應式，命令面板用）。 */
export const getActiveLibrarySuiteId = (): LibrarySuiteId => (
    resolveActiveLibrarySuiteId(useLibrarySuiteStore.getState().suite)
);

/** 實際生效的 suite（響應式，設定項與 DEV 浮層用）。 */
export const useActiveLibrarySuiteId = (): LibrarySuiteId => (
    useLibrarySuiteStore(state => resolveActiveLibrarySuiteId(state.suite))
);
