import { approxTokens } from './output.mjs';
import { exited, killTree, spawnAgent, tail } from './spawn.mjs';
// packages/coven/src/aeolian/agents/cli.mjs
// 不走 ACP、直接跑代理命令列的退路：`claude -p`、`codex exec`、`agy -p` 這類“讀 stdin 的提示、列印結果”的程式。
// 許可權只能靠各自的命令列引數（配置裡按角色的訪問級別給不同的引數），編排器看不到每一次工具呼叫，所以 ACP 是首選。
// parse 說明怎麼從輸出裡取最終回覆和用量：
//   claude-json：`claude -p --output-format json` 的單個結果物件
//   codex-jsonl：`codex exec --json` 一行一個事件
//   json：一個物件，回覆在 result / response / text / output 裡（agy -p --output-format json 等）
//   text：整段輸出就是回覆

export const PARSERS = ['claude-json', 'codex-jsonl', 'json', 'text'];

const sumTokens = (...values) => values.reduce((sum, value) => sum + (Number.isFinite(Number(value)) ? Number(value) : 0), 0);

/**
 * 按 parse 取出回覆和用量。
 * @param {string} parse
 * @param {string} stdout
 * @returns {{ text: string, tokens: number|null, error: string|null }}
 */
export function parseCliOutput(parse, stdout) {
    const output = String(stdout ?? '').trim();
    if (parse === 'claude-json') {
        const result = JSON.parse(output.split('\n').filter(Boolean).at(-1) ?? '{}');
        const usage = result.usage ?? {};
        return {
            text: String(result.result ?? ''),
            // 讀快取的 token 不計：一次呼叫會反覆讀幾十萬 token 的快取，算進來預算就沒有意義了
            tokens: sumTokens(usage.input_tokens, usage.output_tokens, usage.cache_creation_input_tokens) || null,
            error: result.is_error ? String(result.result ?? result.subtype ?? 'claude 报错') : null,
        };
    }
    if (parse === 'codex-jsonl') {
        let text = '';
        let tokens = 0;
        let error = null;
        for (const line of output.split('\n')) {
            let event;
            try {
                event = JSON.parse(line);
            } catch {
                continue;
            }
            if (event.type === 'item.completed' && event.item?.type === 'agent_message') text = String(event.item.text ?? '');
            if (event.type === 'turn.completed') tokens += sumTokens(event.usage?.input_tokens, event.usage?.output_tokens) - sumTokens(event.usage?.cached_input_tokens);
            if (event.type === 'turn.failed' || event.type === 'error') error = String(event.error?.message ?? event.message ?? 'codex 报错');
        }
        return { text, tokens: tokens > 0 ? tokens : null, error };
    }
    if (parse === 'json') {
        const result = JSON.parse(output);
        const text = result.result ?? result.response ?? result.text ?? result.output ?? '';
        const usage = result.usage ?? result.stats ?? {};
        const tokens = sumTokens(usage.input_tokens ?? usage.inputTokens, usage.output_tokens ?? usage.outputTokens) || sumTokens(usage.total_tokens ?? usage.totalTokens);
        return { text: typeof text === 'string' ? text : JSON.stringify(text), tokens: tokens || null, error: result.is_error || result.error ? String(result.error ?? result.result ?? '报错') : null };
    }
    return { text: output, tokens: null, error: null };
}

/**
 * 跑一次命令列代理：提示寫進 stdin，等它退出。
 * @param {{ command: string, args?: string[], env?: Record<string, string>, cwd: string, prompt: string, parse: string, timeoutMs: number }} options
 * @returns {Promise<{ text: string, stopReason: string, usage: { tokens: number, approx: boolean }, denied: [] }>}
 */
export async function runCliAgent({ command, args = [], env = {}, cwd, prompt, parse, timeoutMs }) {
    if (!PARSERS.includes(parse)) throw new Error(`不认识的 parse：${parse}（可用：${PARSERS.join('、')}）`);
    const child = spawnAgent({ command, args, cwd, env });
    let stdout = '';
    const stderr = tail();
    child.stdout.on('data', chunk => {
        stdout += chunk;
    });
    child.stderr.on('data', chunk => stderr.push(chunk));
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        killTree(child);
    }, timeoutMs);
    const { code, error } = await exited(child);
    clearTimeout(timer);
    if (timedOut) throw new Error(`${command} ${Math.round(timeoutMs / 60000)} 分钟没做完，已停掉`);
    if (error) throw new Error(`${command} 没跑起来：${error.message}`);
    let parsed;
    try {
        parsed = parseCliOutput(parse, stdout);
    } catch (parseError) {
        throw new Error(`${command} 的输出解析不了（${parse}）：${parseError.message}；stderr：${stderr.text.trim().slice(-500)}`, { cause: parseError });
    }
    if (code !== 0 || parsed.error) throw new Error(`${command} 失败（退出码 ${code}）：${parsed.error ?? stderr.text.trim().slice(-800)}`);
    return {
        text: parsed.text,
        stopReason: 'exit',
        usage: parsed.tokens ? { tokens: parsed.tokens, approx: false } : { tokens: approxTokens(prompt, parsed.text), approx: true },
        denied: [],
    };
}
