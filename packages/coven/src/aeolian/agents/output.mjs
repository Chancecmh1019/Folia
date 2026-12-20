// packages/coven/src/aeolian/agents/output.mjs
// 從代理的最終回覆裡取出結構化結果。角色模板要求“只輸出一個 JSON”，但不同代理會加說明文字或 ```json 圍欄：
// 先認最後一個 ```json 圍欄，再從末尾往前找最後一個完整的 {...}。取不出來按 D851 處理，不猜。

/** 從文本末尾往前找最後一個括號配平的 JSON 物件（跳過字串裡的括號）。 */
function lastBalancedObject(text) {
    for (let end = text.lastIndexOf('}'); end >= 0; end = text.lastIndexOf('}', end - 1)) {
        let depth = 0;
        let inString = false;
        for (let index = end; index >= 0; index--) {
            const char = text[index];
            if (inString) {
                // 往回掃時，前面是奇數個反斜槓的引號是轉義過的
                if (char === '"') {
                    let slashes = 0;
                    for (let back = index - 1; back >= 0 && text[back] === '\\'; back--) slashes++;
                    if (slashes % 2 === 0) inString = false;
                }
                continue;
            }
            if (char === '"') inString = true;
            else if (char === '}') depth++;
            else if (char === '{') {
                depth--;
                if (depth === 0) {
                    const candidate = text.slice(index, end + 1);
                    try {
                        return JSON.parse(candidate);
                    } catch {
                        break;
                    }
                }
            }
        }
    }
    return undefined;
}

/**
 * 代理回覆裡的 JSON 物件；沒有就拋錯。
 * @param {string} text
 * @returns {Record<string, unknown>}
 */
export function extractJson(text) {
    const value = String(text ?? '');
    const fences = [...value.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)];
    for (const fence of fences.reverse()) {
        try {
            const parsed = JSON.parse(fence[1]);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        } catch {
            // 圍欄裡不是 JSON（例如說明裡貼的命令），接著找
        }
    }
    const found = lastBalancedObject(value);
    if (found && typeof found === 'object' && !Array.isArray(found)) return found;
    throw new Error(`代理的回复里没有 JSON 对象（D851）：${value.trim().slice(-300) || '（空回复）'}`);
}

/** 拿不到真實用量時按字數估：中英混排大約 3 個字元一個 token。 */
export const approxTokens = (...texts) => Math.ceil(texts.reduce((sum, text) => sum + String(text ?? '').length, 0) / 3);
