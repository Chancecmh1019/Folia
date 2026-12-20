// dev/probes/homeBehavior/reactFiberProbe.ts
// 讀 React fiber 樹的探針工具（只在探針裡用，生產程式碼不依賴它）。
//
// 為什麼要讀 fiber：P3.0 的首頁還沒有任何 headless 模型——條目列表、隱藏過濾、GridMap 的篩選結果與批選
// 都是元件內部狀態，滑條又是視窗化渲染（DOM 裡只有焦點附近的幾張卡）。探針因此從已提交的 fiber 上讀
// 「介面交給葉子元件的 props」：DesktopGrid3DSurface 的 items、Grid3DSlider 的可見 items、GridMap 交給
// SidePanelList 的 displayItems、GridMapBatchPanel 的 context。呼叫的也是這些 props 裡的回撥（與點選走同
// 一個函式），所以它驅動的就是介面本身。P3.1 之後目錄有了 core 模型，probe API 的實現改為讀模型，簽名不變。

export type ProbeFiber = {
    tag: number;
    type: unknown;
    elementType: unknown;
    memoizedProps: Record<string, unknown> | null;
    stateNode: unknown;
    child: ProbeFiber | null;
    sibling: ProbeFiber | null;
    return: ProbeFiber | null;
};

const HOST_COMPONENT_TAG = 5;

/** gallery 的 React root 當前已提交的那棵樹（HostRoot fiber）。 */
export const currentRootFiber = (): ProbeFiber | null => {
    const container = document.getElementById('root');
    if (!container) return null;
    const key = Object.keys(container).find(candidate => candidate.startsWith('__reactContainer$'));
    if (!key) return null;
    const hostRoot = (container as unknown as Record<string, ProbeFiber>)[key];
    const fiberRoot = hostRoot?.stateNode as { current?: ProbeFiber } | null;
    return fiberRoot?.current ?? hostRoot ?? null;
};

/** 元件身份比較：普通元件看 type，memo / forwardRef 包裝看 elementType 或內層 type。 */
export const isComponentFiber = (fiber: ProbeFiber, component: unknown): boolean => (
    fiber.type === component
    || fiber.elementType === component
    || (typeof fiber.type === 'object' && fiber.type !== null && (fiber.type as { type?: unknown }).type === component)
);

/** 先序遍歷 `from` 的子樹（含自身），返回滿足條件的 fiber。 */
export const findFibers = (from: ProbeFiber | null, predicate: (fiber: ProbeFiber) => boolean): ProbeFiber[] => {
    if (!from) return [];
    const found: ProbeFiber[] = [];
    const stack: ProbeFiber[] = [from];
    while (stack.length > 0) {
        const fiber = stack.pop()!;
        if (predicate(fiber)) found.push(fiber);
        // 子樹的兄弟節點只在子樹根以下展開：根自己的 sibling 不屬於這棵子樹。
        if (fiber !== from && fiber.sibling) stack.push(fiber.sibling);
        if (fiber.child) stack.push(fiber.child);
    }
    return found;
};

/**
 * AnimatePresence 里正在退場的子樹仍在 fiber 樹上（PresenceChild 的 isPresent 為 false），
 * 例如剛關掉的 GridMap。沿祖先找最近的 PresenceChild，判斷這棵子樹是不是「在場」。
 */
export const isFiberPresent = (fiber: ProbeFiber): boolean => {
    let current: ProbeFiber | null = fiber.return;
    while (current) {
        const props = current.memoizedProps;
        if (props && typeof props === 'object' && 'isPresent' in props && 'onExitComplete' in props) {
            return props.isPresent !== false;
        }
        current = current.return;
    }
    return true;
};

/** 某個元件在場的例項（退場中的不算），按樹序。 */
export const findPresentComponents = (component: unknown, from: ProbeFiber | null = currentRootFiber()): ProbeFiber[] => (
    findFibers(from, fiber => isComponentFiber(fiber, component)).filter(isFiberPresent)
);

export const findPresentComponent = (component: unknown, from?: ProbeFiber | null): ProbeFiber | null => (
    findPresentComponents(component, from === undefined ? currentRootFiber() : from)[0] ?? null
);

/** 元件例項渲染出的第一個 DOM 元素。 */
export const firstHostElement = (fiber: ProbeFiber | null): HTMLElement | null => {
    const host = findFibers(fiber, candidate => candidate.tag === HOST_COMPONENT_TAG && candidate.stateNode instanceof HTMLElement)[0];
    return (host?.stateNode as HTMLElement | undefined) ?? null;
};

export const propsOf = <T>(fiber: ProbeFiber | null): T | null => (fiber?.memoizedProps as T | null) ?? null;
