import { edgeKey } from '../../mcp/ts-code-map/graph/modules.mjs';
import { BOUNDARY_RULES, GLOB_PINNED_REGISTRIES, UI_DIRS, computeUiModules, ruleMatches } from '../rules.mjs';
// dev/dedicatus/checks/boundaries.mjs
// 分層邊界檢查：拿 rules.mjs 的規則去比對模組圖裡的每條值匯入邊，命中的按規則的程式碼報；
// 指向 UI 目錄、目標卻不含 UI 的邊報 D190（檔案住錯了目錄，不是依賴方向錯了），
// 目標是登記過的、被 glob 釘在原目錄的登入檔時不報（GLOB_PINNED_REGISTRIES）。

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * 找出所有越界的值匯入邊。
 * @returns {{ violations: object[], misplaced: object[] }} 兩組都按 from、to 排序；每項帶 code、from、to、why、rule。
 */
export function findBoundaryEdges(graph, pinnedRegistries = GLOB_PINNED_REGISTRIES) {
    const uiModules = computeUiModules(graph);
    const pinned = new Set(pinnedRegistries.map(entry => entry.file));
    const violations = [];
    const misplaced = [];
    for (const [from, targets] of graph.forward) {
        for (const to of targets) {
            // `import type` 只對帶 `types: true` 的規則算（編譯邊界，見 rules.mjs）。
            const typeOnly = graph.typeOnly.has(edgeKey(from, to));
            const rule = BOUNDARY_RULES.find(r => (!typeOnly || r.types) && ruleMatches(r, from, to));
            if (!rule) continue;
            // 指向 UI 目錄（components、library 的 suites / app / registry）但目標其實不含 UI：
            // 依賴方向沒問題，是檔案住錯了目錄。
            const nominal = UI_DIRS.test(to) && !uiModules.has(to);
            if (nominal && pinned.has(to)) continue;
            if (nominal) misplaced.push({ code: 'D190', from, to, why: rule.why, rule: rule.code });
            else violations.push({ code: rule.code, from, to, why: rule.why, rule: rule.code });
        }
    }
    const byPath = (a, b) => byText(a.from, b.from) || byText(a.to, b.to);
    violations.sort(byPath);
    misplaced.sort(byPath);
    return { violations, misplaced };
}

/** 邊界檢查的結果，轉成 Dedicatus 的統一格式。 */
export function checkBoundaries(graph, pinnedRegistries = GLOB_PINNED_REGISTRIES) {
    const { violations, misplaced } = findBoundaryEdges(graph, pinnedRegistries);
    return [
        ...violations.map(edge => ({
            code: edge.code,
            file: edge.from,
            to: edge.to,
            message: edge.why,
            key: `${edge.code}:${edge.from}->${edge.to}`,
        })),
        ...misplaced.map(edge => ({
            code: 'D190',
            file: edge.from,
            to: edge.to,
            message: `目标在运行时不含 UI，是文件住错了目录（命中 ${edge.rule}：${edge.why}）`,
            key: `D190:${edge.from}->${edge.to}`,
        })),
    ];
}
