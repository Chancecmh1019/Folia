import { useAppViewStore, type AppView } from '../../stores/useAppViewStore';
import { usePonderStore } from '../../stores/usePonderStore';
import { openSettings, useSettingsModalStore, type VisualizerSettingsSection } from '../../stores/useSettingsModalStore';
import { settingsAnchorSubview, type SettingsAnchorId } from '../../utils/settingsAnchorModel';
import type { PonderTargetId } from '../../types/ponder';

// src/services/ponder/pagePonderTarget.ts

const PAGE_TARGET_BY_VIEW: Record<AppView, PonderTargetId> = {
    home: 'grid-page',
    player: 'player-page',
    lattice: 'lattice-page',
};

const PAGE_SCOPE_TARGETS = new Set<PonderTargetId>([
    'grid-page',
    'grid-view-page',
    'local-grid-map-page',
    'player-page',
    'lattice-page',
    'help-page',
    'settings-page',
    // bravais 的首頁 / 集合 / 歌手頁：牆是頁面教程，資訊條（bravais-seam）作為本頁元件掛在它下面。
    'bravais-wall',
]);

/** A rendered page explicitly opts out; missing or unknown scopes still use the view fallback. */
export type PagePonderScope = PonderTargetId | 'none';

export const resolvePagePonderTarget = (
    view: AppView,
    visibleScopeTargetId?: string | null,
): PonderTargetId | null => visibleScopeTargetId === 'none' ? null : (
    visibleScopeTargetId && PAGE_SCOPE_TARGETS.has(visibleScopeTargetId as PonderTargetId)
        ? visibleScopeTargetId as PonderTargetId
        : PAGE_TARGET_BY_VIEW[view]
);

/** Returns the topmost mounted, visible page scope. Later overlays win over their underlying page. */
export const readVisiblePagePonderScope = (): PagePonderScope | null => {
    if (typeof document === 'undefined') {
        return null;
    }

    const scopes = Array.from(document.querySelectorAll<HTMLElement>('[data-ponder-page-scope]'));
    for (let index = scopes.length - 1; index >= 0; index -= 1) {
        const element = scopes[index];
        const targetId = element.dataset.ponderPageScope;
        if (!targetId || (targetId !== 'none' && !PAGE_SCOPE_TARGETS.has(targetId as PonderTargetId))) continue;

        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        if (style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0) {
            return targetId as PagePonderScope;
        }
    }

    return null;
};

/**
 * 思索導航頁。幫助頁那顆燈泡按鈕開的是它。
 *
 * 不直接開教程：總覽只有一章，剩下的幾十條各自獨立，使用者要的是「挑一條」而不是
 * 「從頭看一遍」。導航頁上按 Ctrl+G 才是總覽 —— 那一屏聲明瞭 help-page 作為頁面 scope。
 */
export const openPonderNavigation = (): void => {
    useSettingsModalStore.getState().closeSettings();
    usePonderStore.getState().openNavigation();
};

/**
 * 一章裡「直接去那兒」按下之後：把思索這一側的層全部收掉，再開啟設定。
 *
 * 設定視窗是 z-[100]，是整個應用裡最低的一層浮層 —— 教程層（220）和思索導航頁（195）
 * 都壓在它上面。只關教程的話，從導航頁進來的那條路會把設定開在導航頁底下，
 * 螢幕上什麼都沒變，讀起來就是「這個按鈕沒反應」。
 *
 * 不把導航頁留著等使用者回來：他按這顆按鈕就是要去那兒，回到原處反而是意外。
 */
export const openSettingsFromPonder = (anchorId: SettingsAnchorId): void => {
    const ponder = usePonderStore.getState();
    ponder.closePonder();
    ponder.closeNavigation();
    openSettings('options', settingsAnchorSubview(anchorId), null, anchorId);
};

/** 同上，去的是歌詞動畫調參臺的某一頁。收層的順序和理由與 openSettingsFromPonder 相同。 */
export const openVisualizerSettingsFromPonder = (section: VisualizerSettingsSection): void => {
    const ponder = usePonderStore.getState();
    ponder.closePonder();
    ponder.closeNavigation();
    openSettings('options', 'visualizer', section);
};

/** Records that the optional first-run lesson is no longer owed. Does not change playback or quality. */
export const dismissPonderOnboarding = (): void => {
    const modal = useSettingsModalStore.getState();
    if (!modal.isUserGuideModalOpen) return;
    if (typeof __APP_VERSION__ !== 'undefined') modal.setLastSeenGuideVersion(__APP_VERSION__);
    modal.setIsUserGuideModalOpen(false);
};

/** Opens Ponder for the foremost page and marks the first-run lesson seen if present. */
export const openCurrentPagePonder = (): PonderTargetId | null => {
    const targetId = readCurrentPagePonderTarget();
    if (targetId === null) return null;

    dismissPonderOnboarding();

    usePonderStore.getState().openPonder(targetId);
    return targetId;
};

/** Resolves the same target for shortcut feedback, touch and command entry points. */
export const readCurrentPagePonderTarget = (): PonderTargetId | null => {
    const modal = useSettingsModalStore.getState();
    // 第一次那道門是壓在首頁上的，按頁面 scope 解析出來的是海報牆 —— 而它要教的是
    // 「Folia 大致怎麼轉」。這一條比頁面 scope 優先。
    return modal.isUserGuideModalOpen
        ? 'help-page'
        : resolvePagePonderTarget(
            useAppViewStore.getState().view,
            readVisiblePagePonderScope(),
        );
};
