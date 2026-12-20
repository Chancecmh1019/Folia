// dev/mcp/ts-code-map/tools/batch.mjs

/**
 * 一次呼叫裡跑多個工具。
 *
 * 存在的理由是實測出來的：服務端本身很快（63 次混合呼叫合計約 1.9 秒），但每次工具呼叫都要
 * 走一整個 agent 往返，往返開銷比服務端計算高兩個數量級。所以決定總耗時的是**呼叫次數**，
 * 不是單次快慢。一條 shell 命令能用管道和 && 塞進三四個動作，MCP 工具預設一次只答一個問題——
 * 這個工具把那個差距補上。
 *
 * 已經知道要問哪幾個問題時，一律用它一次問完，不要連著發五次單獨呼叫。
 */

const MAX_CALLS = 12;
/**
 * 每個子呼叫單獨限額。整體截斷會把靠後的子呼叫整個吞掉——呼叫方看不出自己少拿了東西，
 * 這比結果長更危險。所以寧可每個都截短一點，也要保證每個都露面。
 */
const MAX_CHARS_PER_CALL = 6000;

export default {
    name: 'batch',
    description:
        '一次执行多个 ts-code-map 工具调用，结果一起返回。'
        + '决定总耗时的是往返次数而不是单次快慢，所以只要你能一次想清楚要问什么，就用它——'
        + '比如同时 outline 三个文件再查两个符号的引用。最多 12 个调用。',
    inputSchema: {
        type: 'object',
        properties: {
            calls: {
                type: 'array',
                description: '要执行的调用列表，按顺序执行',
                items: {
                    type: 'object',
                    properties: {
                        tool: { type: 'string', description: '工具名（不能是 batch 自己）' },
                        args: { type: 'object', description: '该工具的参数' },
                    },
                    required: ['tool'],
                },
            },
        },
        required: ['calls'],
    },
    async run(ctx, { calls }) {
        if (!Array.isArray(calls) || calls.length === 0) return 'calls 不能为空。';
        if (calls.length > MAX_CALLS) {
            return `一次最多 ${MAX_CALLS} 个调用，收到 ${calls.length} 个。拆成两批。`;
        }

        const chunks = [];
        for (const [index, call] of calls.entries()) {
            const label = `[${index + 1}/${calls.length}] ${call.tool} ${JSON.stringify(call.args ?? {})}`;
            if (call.tool === 'batch') {
                chunks.push(`${label}\nbatch 不能嵌套。`);
                continue;
            }
            try {
                const result = await ctx.runTool(call.tool, call.args ?? {});
                const clipped = result.length > MAX_CHARS_PER_CALL
                    ? `${result.slice(0, MAX_CHARS_PER_CALL)}\n…（本条结果过长已截断，单独调用 ${call.tool} 可看全）`
                    : result;
                chunks.push(`${label}\n${clipped}`);
            } catch (error) {
                // 單個呼叫失敗不該讓整批作廢——其餘結果通常還是有用的。
                chunks.push(`${label}\n错误: ${error.message}`);
            }
        }
        return chunks.join('\n\n────────────────────\n\n');
    },
};
