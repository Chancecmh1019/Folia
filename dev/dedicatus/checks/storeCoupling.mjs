import { edgeKey } from '../../mcp/ts-code-map/graph/modules.mjs';
import { libraryLayerOf } from '../../mcp/ts-code-map/libraryLayers.mjs';
import { ALLOWED_STORE_EDGES, STORE_INFRASTRUCTURE, TUNING_DIR, TUNING_FILE, TUNING_STORE } from '../storeEdges.mjs';
// dev/dedicatus/checks/storeCoupling.mjs
// D313：store 之間的依賴只限登記過的邊（dev/dedicatus/storeEdges.mjs）。在模組圖上查：一個 store 檔案 import 另一個
// store 檔案（連 `import type` 也算，型別上認識了也是耦合）。設定 store 另算一種間接的：它的欄位由各樣式、各背景的
// tuning.ts / settings.ts 拼出來，這些檔案（和它們在同一個目錄樹裡值匯入的檔案，一直跟到頭）import 的 store 也算它的依賴。
// 登記了卻已經不存在的邊也報：表要和程式碼對得上。

const STORES_DIR = /^src\/stores\/[^/]+\.ts$/;
const TABLE = 'dev/dedicatus/storeEdges.mjs';

export const isStoreFile = file => STORES_DIR.test(file) || (file.endsWith('.ts') && libraryLayerOf(file) === 'state');
const storeName = file => file.slice(file.lastIndexOf('/') + 1).replace(/\.ts$/, '');

/** tuning / settings 檔案背後的 store：沿值匯入走，只穿過 TUNING_DIR 裡的檔案，碰到 store 就記下、不再往裡走。 */
export function storesBehindTunings(graph, { dir = TUNING_DIR, pattern = TUNING_FILE } = {}) {
    const stores = new Set();
    const seen = new Set();
    const queue = graph.files.filter(file => file.startsWith(dir) && pattern.test(file));
    while (queue.length > 0) {
        const file = queue.pop();
        if (seen.has(file)) continue;
        seen.add(file);
        for (const target of graph.forward.get(file) ?? []) {
            if (graph.typeOnly.has(edgeKey(file, target))) continue;
            if (isStoreFile(target)) stores.add(target);
            else if (target.startsWith(dir)) queue.push(target);
        }
    }
    return [...stores].sort();
}

export function checkStoreCoupling(graph, {
    allowed = ALLOWED_STORE_EDGES, infrastructure = STORE_INFRASTRUCTURE, tuningStore = TUNING_STORE,
} = {}) {
    const findings = [];
    const infra = new Set(infrastructure);
    const allowedKeys = new Set(allowed.map(edge => `${edge.from}->${edge.to}`));
    const present = new Set();
    const behindTunings = storesBehindTunings(graph);
    for (const file of graph.files.filter(isStoreFile)) {
        const from = storeName(file);
        if (infra.has(from)) continue;
        const direct = [...graph.forward.get(file) ?? []].filter(isStoreFile);
        const targets = new Set(from === tuningStore ? [...direct, ...behindTunings] : direct);
        for (const target of targets) {
            const to = storeName(target);
            if (to === from || infra.has(to)) continue;
            present.add(`${from}->${to}`);
            if (allowedKeys.has(`${from}->${to}`)) continue;
            findings.push({
                code: 'D313',
                file,
                to: target,
                message: `store 之間多了一條沒登記的依賴（${from} → ${to}）：能不依賴就不依賴；確實要的話在 ${TABLE} 登記並寫明原因`,
                key: `D313:${file}->${target}`,
            });
        }
    }
    for (const edge of allowed) {
        if (present.has(`${edge.from}->${edge.to}`)) continue;
        findings.push({ code: 'D313', file: TABLE, message: `登記的邊 ${edge.from} → ${edge.to} 已經不存在了：刪掉這一條`, key: `D313:${edge.from}->${edge.to}:stale` });
    }
    return findings;
}
