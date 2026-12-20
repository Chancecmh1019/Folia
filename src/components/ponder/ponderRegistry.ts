import { PONDER_TARGET_CATEGORIES, type PonderTargetCategory, type PonderTargetDefinition, type PonderTargetId } from '../../types/ponder';

// src/components/ponder/ponderRegistry.ts
// 可教學目標的登入檔。照 dev/probes/registry.ts 和 visualizer registry 的做法：
// 新增一個目標只要在 targets/ 下它那一屏的資料夾里加一個 *.target.ts 並預設匯出定義，這裡不用改。
//
// eager 載入是有意的 —— 這些檔案只有宣告式資料，沒有 animejs、沒有元件，
// 不會把教程層那個懶載入 chunk 拖進 bootstrap。

const targetModules = import.meta.glob<{ default: PonderTargetDefinition }>(
    './targets/**/*.target.ts',
    { eager: true },
);

const buildRegistry = () => {
    const byId = {} as Record<PonderTargetId, PonderTargetDefinition>;
    for (const [path, module] of Object.entries(targetModules)) {
        if (!module.default) {
            throw new Error(`[PonderRegistry] Missing default export in ${path}`);
        }
        if (byId[module.default.id]) {
            throw new Error(`[PonderRegistry] Duplicate target id "${module.default.id}"`);
        }
        byId[module.default.id] = module.default;
    }
    return byId;
};

export const PONDER_TARGETS = buildRegistry();

export const PONDER_TARGET_LIST = Object.values(PONDER_TARGETS)
    .sort((a, b) => a.id.localeCompare(b.id));

/*
 * 模組（Folium 實驗介面 ponder.targets）在執行時追加/撤下的目標。和內建目標一樣進
 * PONDER_TARGETS 與 PONDER_TARGET_LIST，所以導航頁、懸停命中、命令面板的思索列表不用
 * 各自再認一遍模組目標。id 由 Folium 加上 `<modid>:` 字首，撞不到內建目標。
 */
export const registerPonderTarget = (definition: PonderTargetDefinition): boolean => {
    if (PONDER_TARGETS[definition.id]) {
        return false;
    }
    PONDER_TARGETS[definition.id] = definition;
    PONDER_TARGET_LIST.push(definition);
    PONDER_TARGET_LIST.sort((a, b) => a.id.localeCompare(b.id));
    return true;
};

export const unregisterPonderTarget = (id: PonderTargetId): boolean => {
    if (!PONDER_TARGETS[id]) {
        return false;
    }
    delete PONDER_TARGETS[id];
    const index = PONDER_TARGET_LIST.findIndex(target => target.id === id);
    if (index >= 0) {
        PONDER_TARGET_LIST.splice(index, 1);
    }
    return true;
};

export const findPonderTarget = (id: PonderTargetId): PonderTargetDefinition | null =>
    PONDER_TARGETS[id] ?? null;

/**
 * 按分類分好組的全部目標。導航頁照這個順序渲染。
 *
 * 從登入檔算出來而不是手寫一張表：手寫的表和登入檔必然走散，新加的目標會靜悄悄地
 * 不出現在導航頁上 —— 而「找不到某個元件的教程」這件事本來就沒有任何東西會報警。
 */
export const ponderTargetsByCategory = (): { category: PonderTargetCategory; targets: PonderTargetDefinition[] }[] => (
    PONDER_TARGET_CATEGORIES
        .map(category => ({
            category,
            targets: PONDER_TARGET_LIST.filter(target => target.category === category),
        }))
        .filter(group => group.targets.length > 0)
);

/**
 * 指標底下那個元素屬於哪個可教學目標。
 *
 * 一個元素常常同時落在多個目標的選擇器裡 —— 槽位按鈕既在整條控制條內、又是自己的目標。
 * 先比命中深度（最具體的那個才是使用者真正指著的東西），深度相同再比 priority。
 */
export const resolveHoveredPonderTarget = (element: Element | null): PonderTargetDefinition | null => {
    if (!element) {
        return null;
    }

    // 導航頁上的卡片直接宣告自己教的是哪個目標。
    //
    // 不走 hoverSelector：那樣每個目標的選擇器都要額外寫一條指向導航頁的分支，
    // 二十多個目標就是二十多處耦合，新加一個目標還會忘。這裡反過來 —— 元素說自己是誰。
    const declared = element.closest('[data-ponder-nav-target]');
    if (declared) {
        const id = declared.getAttribute('data-ponder-nav-target');
        return id ? findPonderTarget(id as PonderTargetId) : null;
    }

    let best: PonderTargetDefinition | null = null;
    let bestDepth = -1;
    let bestPriority = -Infinity;

    for (const target of PONDER_TARGET_LIST) {
        if (!target.hoverSelector) {
            continue;
        }
        const matched = element.closest(target.hoverSelector);
        if (!matched) {
            continue;
        }
        let depth = 0;
        for (let node: Element | null = matched; node; node = node.parentElement) {
            depth += 1;
        }
        const priority = target.priority ?? 0;
        if (depth > bestDepth || (depth === bestDepth && priority > bestPriority)) {
            best = target;
            bestDepth = depth;
            bestPriority = priority;
        }
    }

    return best;
};
