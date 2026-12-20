import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import type { FoliumHomeTabDef } from '../../../mods/folium/contract';
import type { FoliumRegistryEntry } from '../../../mods/runtime/registry';
import type { LibraryHomeExtraTab } from '../../../library/core/suite/suite.contract';
import type { LibraryHomeData } from '../../../library/core/home/home.contract';
import type { LibraryAccountController } from '../../../library/core/account/account.contract';
import { useLibraryHomeSources } from '../../../library/core/home/useLibraryHomeSources';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { FoliumMountHost } from '../../../mods/runtime/FoliumMountHost';
import { toFoliumTheme } from '../../../mods/folium/dto';
import { closeFoliumHomeTab } from '../../../mods/folium/registries/homeTabs';
import { useFoliumPanelContext } from '../../../mods/folium/registries/useFoliumPanelContext';
import { resolveFoliumLabel } from '../../../mods/params/params';
import { isCommandPaletteShortcut, isTextEntryTarget } from '../../../utils/keyboardTargets';
import { useLibraryHomeSurfaceStore } from '../../../library/core/home/useLibraryHomeSurfaceStore';
import { selectNativeHomeTabFromPage } from './useFoliumHomeNavigation';
import {
    claimHomePageFocus,
    deepActiveElement,
    focusHomePageEdge,
    resolveHomePageGuardEdge,
    type HomePageFocusGuard,
} from './foliumHomePageFocus';

// src/components/app/home/FoliumHomePage.tsx
// The host provides a full-page box and native navigation; the mod owns only its ShadowRoot.
// 只在有頁面開著時掛載：原生頁籤（useLibraryHomeSources）、日夜間這些訂閱都在這裡，Home 外殼不常駐訂閱它們。
// 頁面蓋住整個首頁（z-[60]）：頁面開著時 Home 把原生首頁那一層設成 inert 並自成層疊上下文（isolate），集合層
// （GridView / GridMap / TUI 的 z-[110]）、過渡背板 z-[49]、宿主對話方塊都只在那一層裡比高低，整層壓在頁面下面；
// 就地渲染的登入彈窗（LibraryAccountHost，z-[100]）不在那一層裡，仍在頁面之上。頂上讓出自繪標題欄的拖拽區（pt-8，與 TUI 首頁一致）。
// 焦點：開啟時交給當前頁籤；頁內 Tab 順序交給瀏覽器，首尾各一個守衛，焦點落到守衛上才繞回另一頭（見 foliumHomePageFocus）；
// 關閉時還給開啟它的那個元素。
// 開啟時不從設定、命令面板這些接管鍵盤的窗口裡搶焦點（claimHomePageFocus）；bravais 的 F6 在頁面裡經首頁 surface 的
// 頁籤控制程式碼接著迴圈。顯式開啟集合、首頁 surface 不在時命令面板選原生頁籤，都會從外面關掉頁面（foliumHomePageDismissal）。

/** 頁面裡的 F6 / Shift+F6（不帶 Ctrl、Alt、Meta，不是按住重複，不在輸入框裡）：往後 / 往前切首頁頁籤，與 bravais 牆上同一對鍵。 */
const resolveHomePageCycleKey = (event: KeyboardEvent): 1 | -1 | null => {
    if (event.key !== 'F6' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return null;
    if (isTextEntryTarget(event.composedPath()[0] ?? event.target)) return null;
    return event.shiftKey ? -1 : 1;
};

type FoliumHomePageProps = {
    entry: FoliumRegistryEntry<FoliumHomeTabDef>;
    extraTabs: readonly LibraryHomeExtraTab[];
    /** 原生頁籤條的資料來源（與首頁 surface 同一套 core 繫結）。 */
    account: LibraryAccountController;
    surfaceProps: Pick<LibraryHomeData, 'theme' | 'user' | 'playlists' | 'cloudPlaylist' | 'navidromeEnabled'>;
};

export function FoliumHomePage({ entry, extraTabs, account, surfaceProps }: FoliumHomePageProps) {
    const { t, i18n } = useTranslation();
    const { theme, user, playlists, cloudPlaylist, navidromeEnabled } = surfaceProps;
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    // 首頁是兩級頁籤的 suite（網格、Bravais：頁籤控制程式碼交出了 groups）時，頁頭裡列的是一級的組，與它的首頁一致；
    // 點一個組去它記住的那一頁。別的 suite（TUI）照舊一頁一個。
    const twoLevel = Boolean(useLibraryHomeSurfaceStore(state => state.tabs)?.getState().groups);
    const nativeSources = useLibraryHomeSources({ account, user, playlists, cloudPlaylist, navidromeEnabled, folia: twoLevel });
    const ctx = useFoliumPanelContext(theme, isDaylight, i18n.language);
    const foliumTheme = useMemo(() => toFoliumTheme(theme, isDaylight), [theme, isDaylight]);
    const label = resolveFoliumLabel(entry.def.label, i18n.language, entry.name);
    const sectionRef = useRef<HTMLElement>(null);
    const activeTabRef = useRef<HTMLButtonElement>(null);
    // 開啟頁面的那個元素。在渲染時取：提交之後原生首頁變成 inert，瀏覽器會把焦點從它上面挪走。
    // 頁面在幾個模組頁之間切換時不解除安裝，這個元素一直是最初開啟頁面的那一個。
    const [opener] = useState(deepActiveElement);

    // 開啟時把焦點交給當前頁籤，但不從設定、命令面板這些窗口裡搶（頁面那時開在它們下面）：等它們關掉、焦點空出來再交。
    useEffect(() => {
        const page = sectionRef.current;
        return page ? claimHomePageFocus(page, () => activeTabRef.current) : undefined;
    }, [entry.id]);
    useEffect(() => {
        const page = sectionRef.current;
        return () => {
            // 不搶別人的焦點：命令面板或別的視窗開在頁面上面時焦點在它們那裡，只在焦點隨頁面消失（落到 body）
            // 或還留在頁面裡時才還回去。解除安裝時原生首頁的 inert 已經在同一次提交裡撤掉。
            const active = document.activeElement;
            const lostWithPage = !active || active === document.body || Boolean(page?.contains(active));
            if (lostWithPage && opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
                opener.focus({ preventScroll: true });
            }
        };
    }, [opener]);

    // 首尾守衛（屬性名即 HOME_PAGE_FOCUS_GUARD）：瀏覽器的 Tab 把焦點送到這裡，說明焦點要離開頁面了；
    // 模組自己 preventDefault 的 Tab 不挪焦點，也就走不到這裡。
    const focusGuard = (guard: HomePageFocusGuard) => <span tabIndex={0} data-folium-focus-guard={guard}
        className="sr-only" onFocus={event => {
            const page = sectionRef.current;
            if (page) focusHomePageEdge(page, resolveHomePageGuardEdge(guard, event.relatedTarget, page), event.currentTarget);
        }} />;

    return <section ref={sectionRef} data-folium-home-page={entry.id} data-folia-keyboard-window="true"
        aria-label={label} className="absolute inset-0 z-[60] flex min-h-0 flex-col overflow-hidden pt-8 pointer-events-auto"
        style={{ backgroundColor: theme.backgroundColor, color: theme.primaryColor }}
        onKeyDown={event => {
            // Keep the host's explicit global palette entry reachable, including from a ShadowRoot input.
            if (isCommandPaletteShortcut(event.nativeEvent)) return;
            event.stopPropagation();
            // 首頁自己的頁籤迴圈鍵（bravais 的 F6）：頁面開著時牆的按鍵監聽讓出，這裡經首頁 surface 的頁籤控制程式碼接著迴圈——
            // 切到下一個模組頁面，或繞回原生頁籤（隨之關掉頁面）。模組自己 preventDefault 的、在輸入框裡按的不接，
            // 沒有這個迴圈的 suite（網格、TUI）不接。
            const delta = resolveHomePageCycleKey(event.nativeEvent);
            if (delta && !event.defaultPrevented && useLibraryHomeSurfaceStore.getState().tabs?.cycleTab?.(delta)) event.preventDefault();
        }}>
        {focusGuard('start')}
        <header className="flex shrink-0 items-center gap-4 px-4 py-3 md:px-8 border-b border-current/10">
            <button type="button" onClick={closeFoliumHomeTab} title={t('mods.homeBackToLibrary')}
                aria-label={t('mods.homeBackToLibrary')} className="rounded-full p-2 hover:bg-current/10">
                <ChevronLeft size={20} />
            </button>
            <nav className="flex flex-1 flex-wrap items-center gap-1" aria-label={t('mods.homePageNavigation')}>
                {twoLevel ? nativeSources.groups.map(group => <button key={group.key} type="button" disabled={group.target === null}
                    title={group.disabledReason || group.label} data-home-group={group.key}
                    onClick={() => { if (group.target) selectNativeHomeTabFromPage(group.target, nativeSources.setTab); }}
                    className="max-w-[10rem] truncate rounded-full px-3 py-1.5 text-sm opacity-70 hover:opacity-100 disabled:opacity-30">
                    {group.label}
                </button>) : nativeSources.tabs.map(tab => <button key={tab.key} type="button" disabled={Boolean(tab.disabledReason)}
                    title={tab.disabledReason || tab.label} onClick={() => { selectNativeHomeTabFromPage(tab.key, nativeSources.setTab); }}
                    className="rounded-full px-3 py-1.5 text-sm opacity-70 hover:opacity-100 disabled:opacity-30">
                    {tab.label}
                </button>)}
                {extraTabs.map(tab => <button key={tab.id} type="button" aria-pressed={tab.active}
                    ref={tab.active ? activeTabRef : undefined}
                    onClick={tab.select} className={`rounded-full px-3 py-1.5 text-sm ${tab.active ? 'bg-current/10 font-semibold' : 'opacity-70 hover:opacity-100'}`}>
                    {tab.label}
                </button>)}
            </nav>
        </header>
        <FoliumMountHost key={entry.id} modId={entry.modId} where={`home tab ${entry.id}`}
            entryKind="home-tab" entryId={entry.id} mount={entry.def.mount} ctx={ctx} shadow fill
            theme={foliumTheme} className="flex-1 min-h-0 w-full overflow-auto" />
        {focusGuard('end')}
    </section>;
}
