// src/components/app/home/foliumHomePageFocus.ts
// 模組首頁頁面（FoliumHomePage）的焦點小工具，借自 PR #567 的實驗版，改成首尾守衛：頁面最前和最後各放一個能 Tab
// 到的守衛元素，頁內的 Tab 順序整個交給瀏覽器（slot 投影、SVG、closed ShadowRoot、iframe 裡的控制元件都按瀏覽器自己的
// 序列走），只有焦點落到守衛上（Tab 即將離開頁面）時才把它送到另一頭。這裡給出：守衛該把焦點送到哪一頭、從那一頭
// 起依次試著聚焦（穿透模組的 open ShadowRoot），以及穿透 ShadowRoot 的當前焦點元素。只讀 DOM，不碰 React 狀態。
// 另有開啟頁面時交不交焦點的規則（claimHomePageFocus）：不從設定、命令面板這些接管鍵盤的窗口裡搶焦點。

/** 頁面首尾守衛元素帶的屬性；列可聚焦元素時跳過它們。 */
export const HOME_PAGE_FOCUS_GUARD = 'data-folium-focus-guard';

export type HomePageFocusGuard = 'start' | 'end';
export type HomePageFocusEdge = 'first' | 'last';
type FocusTarget = HTMLElement | SVGElement;

/** tabIndex 是 0 卻不可聚焦的元素：沒有 href 的 a / area（規範給它們的 tabIndex 預設值也是 0）。 */
const UNFOCUSABLE_WITH_TAB_INDEX = 'a:not([href]), area:not([href])';

/** 渲染出來的子元素：影子宿主走它的 ShadowRoot，分到了內容的 slot 走投影進來的元素，其餘走自己的子元素。 */
const renderedChildren = (element: Element): Element[] => {
    if (element.shadowRoot) return [...element.shadowRoot.children];
    if (element instanceof HTMLSlotElement) {
        const assigned = element.assignedElements({ flatten: true });
        if (assigned.length > 0) return assigned;
    }
    return [...element.children];
};

const isTabbable = (element: Element): element is FocusTarget => (element instanceof HTMLElement || element instanceof SVGElement)
    && element.tabIndex >= 0
    && !element.matches(':disabled')
    && !element.matches(UNFOCUSABLE_WITH_TAB_INDEX)
    && element.getClientRects().length > 0
    && getComputedStyle(element).visibility === 'visible';

const collectTargets = (elements: readonly Element[]): FocusTarget[] => elements.flatMap(element => {
    if (element.matches(`[inert], [hidden], [${HOME_PAGE_FOCUS_GUARD}]`)) return [];
    return [...(isTabbable(element) ? [element] : []), ...collectTargets(renderedChildren(element))];
});

/**
 * 頁面裡此刻大致能用 Tab 到達的元素，按渲染順序：模組 ShadowRoot 裡的元素排在宿主的位置上，slot 投影的元素排在
 * slot 的位置上。跳過守衛、inert / hidden 子樹、停用的控制元件、沒有 href 的連結、沒有佈局盒子或不可見的元素。
 * 它只用來找「從哪一頭起聚焦」，不決定頁內的 Tab 順序；closed ShadowRoot、iframe 裡的控制元件看不到，
 * 那時焦點落在離那一頭最近的、看得到的元素上。
 */
export const homePageFocusTargets = (root: ParentNode): FocusTarget[] => collectTargets([...root.children]);

/**
 * 焦點落到首 / 尾守衛上時該送到哪一頭。從頁面裡出來的（Tab 越過最後一個、Shift+Tab 越過頁頭的返回按鈕）繞回
 * 另一頭；從頁面外面進來的（原生首頁是 inert 的，只可能是 App 別處的控制元件）落在離它最近的那一頭，與沒有守衛時一樣。
 * 來源不明（relatedTarget 為 null）時：首守衛按「從外面進來」算——頁面裡緊挨著它的永遠是頁頭的返回按鈕；
 * 尾守衛按「從頁面裡出來」算——焦點從模組的 iframe 裡 Tab 出來時瀏覽器不給 relatedTarget。
 */
export const resolveHomePageGuardEdge = (guard: HomePageFocusGuard, from: EventTarget | null, page: Node): HomePageFocusEdge => {
    const known = from instanceof Node;
    const inside = known && page.contains(from);
    if (guard === 'start') return inside ? 'last' : 'first';
    return known && !inside ? 'last' : 'first';
};

/**
 * 從頁面的一頭起依次試著聚焦，直到焦點真的離開守衛（focus() 沒生效的元素跳過去）。返回接住焦點的元素，
 * 一個都沒接住時返回 null（焦點留在守衛上，下一次 Tab 照常往前走）。
 */
export const focusHomePageEdge = (page: ParentNode, edge: HomePageFocusEdge, guard: Element): FocusTarget | null => {
    const targets = homePageFocusTargets(page);
    if (edge === 'last') targets.reverse();
    const root = guard.getRootNode() as Document | ShadowRoot;
    for (const target of targets) {
        target.focus();
        if (root.activeElement !== guard) return target;
    }
    return null;
};

/** 當前焦點元素；document.activeElement 在每一層 ShadowRoot 邊界上都被改成宿主元素，這裡一層層鑽進去。 */
export const deepActiveElement = (): Element | null => {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
};

/** 接管鍵盤的視窗（命令面板、設定等模態，見 utils/keyboardTargets 的 hasBlockingWindow）。 */
const KEYBOARD_WINDOW_SELECTOR = '[data-folia-keyboard-window="true"]';

/** 頁面之外、此刻還算數的接管鍵盤的視窗：inert 子樹裡的（原生首頁那一層裡的集合對話方塊、bravais 的縫）被頁面蓋著，不算。 */
const homePageFocusBlockers = (page: Element): Element[] => [...document.querySelectorAll(KEYBOARD_WINDOW_SELECTOR)]
    .filter(element => !page.contains(element) && !element.closest('[inert]'));

/**
 * 焦點算不算「沒人拿著」：落在 body（或沒有），或在 inert 的子樹裡（開啟頁面時原生首頁整層變 inert，焦點正隨它丟掉）。
 * includePage 時焦點在頁面裡也算（頁面開啟、在幾個模組頁之間切換時焦點在頁頭上）。
 */
const isHomePageFocusFree = (page: Element, includePage: boolean): boolean => {
    const active = document.activeElement;
    if (!active || active === document.body) return true;
    if (page.contains(active)) return includePage;
    return Boolean(active.closest('[inert]'));
};

/**
 * 頁面開啟（或換成另一個模組頁）時把焦點交給頁頭的當前頁籤（focusTarget），但不搶別人的焦點：只在焦點沒人拿著（見
 * isHomePageFocusFree）、並且頁面之外沒有別的接管鍵盤的視窗時才交。設定彈窗裡執行模組命令開啟頁面時頁面在彈窗後面，
 * 搶過去的話頁面攔下的 Esc 關不掉彈窗，Tab 也只在看不見的頁面裡轉。
 * 被這樣的視窗擋著時等它們關掉（DOM 裡摘掉，或撤掉 data-folia-keyboard-window）再看一次：焦點那時空出來就交（命令面板
 * 裡點模組命令開啟頁面，面板淡出之後焦點才空出來）；焦點已經被使用者放到別處（包括頁面裡）就不再等。
 * 焦點不在窗口裡、也沒丟（例如搜尋頁的輸入框）時不交也不等。返回停止等待的函式（頁面解除安裝、換頁面時呼叫）。
 */
export const claimHomePageFocus = (page: Element, focusTarget: () => HTMLElement | null): (() => void) => {
    // 'claimed'：交了；'wait'：被視窗擋著，等；'skip'：焦點在別處，不交也不等。
    const attempt = (includePage: boolean): 'claimed' | 'wait' | 'skip' => {
        if (homePageFocusBlockers(page).length > 0) return 'wait';
        if (!isHomePageFocusFree(page, includePage)) return 'skip';
        focusTarget()?.focus({ preventScroll: true });
        return 'claimed';
    };
    if (attempt(true) !== 'wait') return () => {};
    const observer = new MutationObserver(() => {
        if (attempt(false) !== 'wait') observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-folia-keyboard-window'] });
    return () => observer.disconnect();
};
