import fs from 'node:fs';
import readline from 'node:readline';
import { approxTokens } from './output.mjs';
import { commandOf, decidePermission, pathsOf, pickOption } from './policy.mjs';
import { exited, killTree, spawnAgent, tail } from './spawn.mjs';
// packages/coven/src/aeolian/agents/acp.mjs
// Agent Client Protocol（https://agentclientprotocol.com）的最小客戶端：stdio 上一行一個 JSON-RPC 2.0 訊息。
// 一次角色呼叫 = 起程序 → initialize → session/new → （可選）設模型、思考檔位、模式 → session/prompt（回覆裡沒有 JSON 時追問）→ 關程序。
// 代理自己跑工具；它要許可權時（session/request_permission）由 policy.mjs 按角色裁決，這是 ACP 相對 `claude -p` 的好處。
// 但代理自己先放行的工具呼叫不會來問（Claude Code 會按本機設定放行），所以要靠配置的 modes、sessionMeta 讓它都來問；
// 見 packages/coven/README.md 的 Aeolian 一節。客戶端不宣告 fs、terminal 能力，代理用它自己的工具。

/** 日誌裡的一行：多行的命令（heredoc 之類）只留第一行，寫上一共幾行；超長截斷。 */
export function clip(text, max = 200) {
    const lines = String(text ?? '').split(/\r?\n/);
    const first = lines[0].trim();
    const cut = first.length > max ? `${first.slice(0, max - 1)}…` : first;
    return lines.length > 1 ? `${cut}（共 ${lines.length} 行）` : cut;
}

/**
 * 一次工具呼叫在日誌裡怎麼寫：命令寫命令，讀寫檔案寫路徑，搜尋寫模式；都看不出來時返回 null（引數還沒到：
 * claude-agent-acp 先發只有標題的 tool_call，比如 “Terminal”、“Preparing file…”，引數在之後的 tool_call_update 裡）。
 */
export function describeToolCall(toolCall) {
    const command = commandOf(toolCall);
    if (command) return `命令 ${clip(command)}`;
    const title = clip(toolCall.title ?? toolCall.kind ?? '?', 80);
    const paths = pathsOf(toolCall);
    if (paths.length > 0) return `${title} ${clip(paths.join(' '), 160)}`;
    const raw = toolCall.rawInput ?? {};
    const pattern = raw.pattern ?? raw.query ?? raw.url;
    if (typeof pattern === 'string' && pattern) return `${title} ${clip(pattern, 160)}`;
    return null;
}

const PROTOCOL_VERSION = 1;
const MAX_FOLLOW_UPS = 2;
const CANCEL_GRACE_MS = 5000;

/**
 * 跑一次 ACP 代理。
 * @param {{
 *   command: string, args?: string[], env?: Record<string, string>, cwd: string, prompt: string,
 *   model?: string|null, effort?: string|null, mode?: string|null, sessionMeta?: Record<string, unknown>|null,
 *   followUp?: ((turn: { text: string, denied: Array<{ title: string, reason: string }>, round: number }) => string|null)|null, policy: import('./policy.mjs').AgentPolicy, timeoutMs: number,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<{ text: string, stopReason: string, usage: { tokens: number, approx: boolean }, denied: Array<{ title: string, reason: string }> }>}
 */
export async function runAcp({ command, args = [], env = {}, cwd, prompt, model = null, effort = null, mode = null, sessionMeta = null, followUp = null, policy, timeoutMs, log = () => {} }) {
    const child = spawnAgent({ command, args, cwd, env });
    child.stdin.on('error', () => {});
    const stderr = tail();
    child.stderr.on('data', chunk => stderr.push(chunk));
    const done = exited(child);
    let nextId = 1;
    const pending = new Map();
    const chunks = [];
    const denied = [];
    // 每次工具呼叫記一行（不管是不是來要許可權）：代理自己放行的命令也要在日誌裡看得到。引數到了才記，結束時還沒記的按標題記
    const toolCalls = new Map();
    const noteToolCall = (update) => {
        const id = update.toolCallId ?? `#${toolCalls.size}`;
        const seen = toolCalls.get(id) ?? { logged: false, call: {} };
        const call = { ...seen.call };
        for (const key of ['title', 'kind', 'rawInput', 'locations']) if (update[key] !== undefined && update[key] !== null) call[key] = update[key];
        const finished = update.status === 'completed' || update.status === 'failed';
        let { logged } = seen;
        if (!logged) {
            const described = describeToolCall(call);
            if (described || finished) {
                log(`工具 ${described ?? clip(call.title ?? call.kind ?? '?', 80)}${update.status === 'failed' ? '（失败）' : ''}`);
                logged = true;
            }
        }
        toolCalls.set(id, { logged, call });
    };

    // 排查代理行為用：AEOLIAN_ACP_TRACE 指一個檔案，雙向的原始報文都追加進去
    const traceFile = process.env.AEOLIAN_ACP_TRACE;
    const trace = (direction, line) => {
        if (traceFile) fs.appendFileSync(traceFile, `${direction} ${line}\n`);
    };
    const write = message => {
        const line = JSON.stringify({ jsonrpc: '2.0', ...message });
        trace('>>', line);
        if (child.stdin.writable) child.stdin.write(`${line}\n`);
    };
    const request = (method, params) => new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject, method });
        write({ id, method, params });
    });

    const onRequest = async (message) => {
        if (message.method === 'session/request_permission') {
            const toolCall = message.params?.toolCall ?? {};
            let verdict = decidePermission(toolCall, policy);
            // 硬規則定不了的交給判斷模型（只有寫級別、配了 judge 時）
            if (verdict.judge) verdict = policy.judge ? await policy.judge(toolCall) : { allow: false, reason: '没有判断模型' };
            if (!verdict.allow) denied.push({ title: clip(toolCall.title ?? toolCall.kind ?? '?', 300), reason: verdict.reason });
            // 這次呼叫已經記過一行（引數先到了）就只記裁決，不再重複命令
            const seen = toolCall.toolCallId ? toolCalls.get(toolCall.toolCallId) : null;
            log(`${verdict.allow ? '允许' : '拒绝'}${seen?.logged ? '' : ` ${describeToolCall(toolCall) ?? clip(toolCall.title ?? toolCall.kind ?? '?')}`}：${verdict.reason}`);
            if (toolCall.toolCallId) toolCalls.set(toolCall.toolCallId, { logged: true, call: { ...seen?.call, ...toolCall } });
            const optionId = pickOption(message.params?.options, verdict.allow);
            write({ id: message.id, result: { outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' } } });
            return;
        }
        // 沒宣告 fs / terminal 能力，代理不該來要；來了就說不支援
        write({ id: message.id, error: { code: -32601, message: `client does not implement ${message.method}` } });
    };

    const onNotification = (message) => {
        if (message.method !== 'session/update') return;
        const update = message.params?.update ?? {};
        if (update.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') chunks.push(update.content.text);
        else if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') noteToolCall(update);
    };

    const lines = readline.createInterface({ input: child.stdout });
    lines.on('line', (line) => {
        if (!line.trim()) return;
        trace('<<', line);
        let message;
        try {
            message = JSON.parse(line);
        } catch {
            log(`忽略不是 JSON 的输出：${line.slice(0, 120)}`);
            return;
        }
        if (message.method && message.id !== undefined) {
            onRequest(message).catch(error => {
                log(`处理 ${message.method} 出错，按拒绝算：${error?.message ?? error}`);
                write({ id: message.id, result: { outcome: { outcome: 'cancelled' } } });
            });
        }
        else if (message.method) onNotification(message);
        else if (pending.has(message.id)) {
            const entry = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) entry.reject(new Error(`${entry.method} 出错：${message.error.message ?? JSON.stringify(message.error)}`));
            else entry.resolve(message.result);
        }
    });

    // 程序提前退出：還在等的請求全部失敗，帶上 stderr 的最後一段
    done.then(({ code, error }) => {
        for (const entry of pending.values()) entry.reject(new Error(`ACP 代理退出了（${error ? error.message : `退出码 ${code}`}）：${stderr.text.trim().slice(-800)}`));
        pending.clear();
    });

    let timer = null;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`ACP 代理 ${Math.round(timeoutMs / 60000)} 分钟没做完，已取消`)), timeoutMs);
    });
    let sessionId = null;
    try {
        const conversation = (async () => {
            await request('initialize', { protocolVersion: PROTOCOL_VERSION, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
            const session = await request('session/new', { cwd, mcpServers: [], ...(sessionMeta ? { _meta: sessionMeta } : {}) });
            sessionId = session?.sessionId;
            if (!sessionId) throw new Error('session/new 没有返回 sessionId');
            await applySessionOptions({ session, model, effort, sessionId, request, log });
            if (mode) await request('session/set_mode', { sessionId, modeId: mode }).catch(error => log(`设不了模式 ${mode}：${error.message}`));
            let result = await request('session/prompt', { sessionId, prompt: [{ type: 'text', text: prompt }] });
            const turnUsages = [usageOf(result)];
            // 回覆不合要求時在同一個會話裡追問（上下文還在），最多 MAX_FOLLOW_UPS 次；只看這一輪的回覆和被拒的工具
            let deniedBefore = 0;
            for (let round = 1; followUp && round <= MAX_FOLLOW_UPS; round++) {
                const next = followUp({ text: chunks.join(''), denied: denied.slice(deniedBefore), round });
                if (!next || result?.stopReason === 'cancelled') break;
                log(`追问第 ${round} 次`);
                chunks.length = 0;
                deniedBefore = denied.length;
                result = await request('session/prompt', { sessionId, prompt: [{ type: 'text', text: next }] });
                turnUsages.push(usageOf(result));
            }
            // 用量按輪報（claude-agent-acp 報的是這一輪相對開始時的差），幾輪加起來；有一輪沒報就整體估算
            const usage = turnUsages.every(Boolean) ? { tokens: turnUsages.reduce((sum, entry) => sum + entry.tokens, 0), approx: false } : null;
            return { result, usage };
        })();
        // 超時先到時，會話這邊稍後也會因程序退出而失敗：接住，免得變成未處理的 rejection
        conversation.catch(() => {});
        const { result, usage } = await Promise.race([conversation, timeout]);
        const text = chunks.join('');
        return {
            text,
            stopReason: String(result?.stopReason ?? 'unknown'),
            usage: usage ?? { tokens: approxTokens(prompt, text), approx: true },
            denied,
        };
    } catch (error) {
        if (sessionId) write({ method: 'session/cancel', params: { sessionId } });
        throw error;
    } finally {
        clearTimeout(timer);
        child.stdin.end();
        const killer = setTimeout(() => killTree(child), CANCEL_GRACE_MS);
        await done;
        clearTimeout(killer);
        lines.close();
    }
}

/** 按配置的詞在候選裡挑：精確值優先，其次值或名字裡含這個詞的第一個。 */
export function pickChoice(choices, wanted) {
    const word = String(wanted).toLowerCase();
    return choices.find(choice => String(choice.value).toLowerCase() === word)
        ?? choices.find(choice => `${choice.value} ${choice.name ?? ''}`.toLowerCase().includes(word))
        ?? null;
}

/** select 型配置項的可選值，展開分組。 */
function choicesOf(option) {
    return (option?.options ?? []).flatMap(entry => Array.isArray(entry?.options) ? entry.options : [entry]).filter(entry => entry && entry.value !== undefined);
}

/**
 * 按配置設模型和思考檔位。新版 ACP 走 configOptions（category model / thought_level，用 session/set_config_option），
 * 舊版只有 models（session/set_model）。代理不支援就用它的預設值，記一行日誌。
 */
async function applySessionOptions({ session, model, effort, sessionId, request, log }) {
    let configOptions = Array.isArray(session?.configOptions) ? session.configOptions : [];
    const setOption = async (category, wanted, label) => {
        if (!wanted) return;
        const option = configOptions.find(entry => entry?.category === category && entry?.type === 'select');
        if (!option) return false;
        const choices = choicesOf(option);
        const match = pickChoice(choices, wanted);
        if (!match) {
            log(`可选${label}里没有 ${wanted}（有：${choices.map(choice => choice.value).join('、')}），用代理的默认值`);
            return true;
        }
        if (option.currentValue === match.value) return true;
        try {
            const result = await request('session/set_config_option', { sessionId, configId: option.id, value: match.value });
            if (Array.isArray(result?.configOptions)) configOptions = result.configOptions;
        } catch (error) {
            log(`设不了${label} ${match.value}：${error.message}`);
        }
        return true;
    };

    // 先設模型：換模型後可選的思考檔位會變
    const modelHandled = await setOption('model', model, '模型');
    if (model && !modelHandled) await legacyModel({ session, model, sessionId, request, log });
    if (effort && !(await setOption('thought_level', effort, '思考档位'))) log(`代理没有思考档位选项，忽略 ${effort}`);
}

/** 舊版 ACP 的 models / session/set_model。 */
async function legacyModel({ session, model, sessionId, request, log }) {
    const available = (session?.models?.availableModels ?? []).map(entry => ({ value: entry.modelId, name: entry.name }));
    if (available.length === 0) {
        log(`代理没有列出可选模型，用它的默认模型（配置写的是 ${model}）`);
        return;
    }
    const match = pickChoice(available, model);
    if (!match) {
        log(`可选模型里没有 ${model}（有：${available.map(entry => entry.value).join('、')}），用代理的默认模型`);
        return;
    }
    if (session.models.currentModelId === match.value) return;
    await request('session/set_model', { sessionId, modelId: match.value }).catch(error => log(`设不了模型 ${match.value}：${error.message}`));
}

/**
 * session/prompt 結果裡的用量（較新的 ACP 版本才有）。
 * 和 CLI 解析同一口徑：快取讀取不算（多輪工具呼叫每輪都重讀上下文，算進去會把預算吃穿）。
 */
export function usageOf(result) {
    const usage = result?.usage ?? result?._meta?.usage;
    if (!usage || typeof usage !== 'object') return null;
    const num = (...keys) => {
        for (const key of keys) {
            const value = Number(usage[key]);
            if (Number.isFinite(value)) return value;
        }
        return null;
    };
    const cachedRead = num('cachedReadTokens', 'cached_read_tokens', 'cacheReadInputTokens', 'cache_read_input_tokens') ?? 0;
    const total = num('totalTokens', 'total_tokens')
        ?? (num('inputTokens', 'input_tokens') ?? 0) + (num('outputTokens', 'output_tokens') ?? 0) + (num('thoughtTokens', 'thought_tokens') ?? 0) + cachedRead + (num('cachedWriteTokens', 'cached_write_tokens') ?? 0);
    const tokens = total - cachedRead;
    return tokens > 0 ? { tokens, approx: false } : null;
}
