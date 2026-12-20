import { edgeKey } from '../../mcp/ts-code-map/graph/modules.mjs';
// dev/dedicatus/checks/cycles.mjs
// 迴圈依賴檢查（D301）：在值匯入圖上求強連通分量，處在環裡的每個檔案記一條。
// 基線記的是“哪些檔案已經在環裡”，一個原本不在環裡的檔案進了環就是新違規；這種記法不受環內部結構變化影響。
// 只看會在模組載入時執行的邊：`import type` 執行時不存在，動態 `import()` 不參與載入順序，都不算。

/**
 * 迭代版 Tarjan，返回大小不小於 2 的強連通分量（自環不算：模組圖裡不會出現自己 import 自己）。
 * 不用遞迴：全倉四千多個檔案，遞迴深度會頂到預設棧。
 */
export function findCycles(graph) {
    const adjacency = new Map();
    for (const [from, targets] of graph.forward) {
        adjacency.set(from, [...targets].filter(to => {
            const key = edgeKey(from, to);
            return !graph.typeOnly.has(key) && !graph.dynamic.has(key);
        }));
    }

    let counter = 0;
    const index = new Map();
    const low = new Map();
    const stack = [];
    const onStack = new Set();
    const components = [];

    for (const start of adjacency.keys()) {
        if (index.has(start)) continue;
        const work = [{ node: start, next: 0 }];
        index.set(start, counter);
        low.set(start, counter);
        counter += 1;
        stack.push(start);
        onStack.add(start);

        while (work.length > 0) {
            const frame = work[work.length - 1];
            const neighbours = adjacency.get(frame.node) ?? [];
            if (frame.next < neighbours.length) {
                const target = neighbours[frame.next];
                frame.next += 1;
                if (!index.has(target)) {
                    index.set(target, counter);
                    low.set(target, counter);
                    counter += 1;
                    stack.push(target);
                    onStack.add(target);
                    work.push({ node: target, next: 0 });
                } else if (onStack.has(target)) {
                    low.set(frame.node, Math.min(low.get(frame.node), index.get(target)));
                }
                continue;
            }
            work.pop();
            if (work.length > 0) {
                const parent = work[work.length - 1].node;
                low.set(parent, Math.min(low.get(parent), low.get(frame.node)));
            }
            if (low.get(frame.node) === index.get(frame.node)) {
                const component = [];
                let member;
                do {
                    member = stack.pop();
                    onStack.delete(member);
                    component.push(member);
                } while (member !== frame.node);
                if (component.length > 1) components.push(component.sort());
            }
        }
    }
    return components.sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
}

export function checkCycles(graph) {
    const findings = [];
    for (const component of findCycles(graph)) {
        for (const file of component) {
            findings.push({
                code: 'D301',
                file,
                message: `处在循环依赖里（${component.length} 个文件的环）`,
                key: `D301:${file}`,
            });
        }
    }
    return findings;
}
