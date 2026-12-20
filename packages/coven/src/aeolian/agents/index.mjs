import { runAcp } from './acp.mjs';
import { runCliAgent } from './cli.mjs';
import { createJudge } from './judge.mjs';
import { extractJson } from './output.mjs';
import { fillArgs } from './spawn.mjs';
// packages/coven/src/aeolian/agents/index.mjs
// 角色怎麼調模型：配置的 aeolian.agents 登記可用的代理（ACP 或命令列），aeolian.roles 給每個角色選一個代理和模型。
// 啟動時可以用 --agent 換掉（全部角色，或者 角色=代理）。呼叫的結果一律要是 JSON 物件，取不出來報 D851。

// 兩個角色（worker、reviewer）預設都是寫級別：能改工作區裡的檔案、跑命令，許可權由硬規則加判斷模型定（policy.mjs、judge.mjs）。
// 工作區每次開工前重置，改動只有編排器提交的才留下。想收緊某個角色，在 aeolian.roles.<角色>.access 寫 read-only。
// 呼叫時也可以按階段要求只讀：reviewer 篩查外部 PR（screen）時不能執行工作區裡的程式碼，固定按只讀跑。
export const ACCESSES = ['read-only', 'write'];
export const DEFAULT_ACCESS = 'write';
/** 會執行工作區裡的程式碼的命令（npm run 跑的是檢出裡的指令碼）：按階段只讀時，只讀命令表裡去掉。 */
const RUNS_PROJECT_CODE = /\b(npm|npx|pnpm|yarn|node|tsc|vitest|bun|deno)\b/;
export const PROTOCOLS = ['acp', 'cli'];

/**
 * 解析 --agent：`claude-acp`（全部角色）或 `intake=agy-acp,generator=codex-cli`。
 * @returns {Record<string, string>} 角色 → 代理名；鍵 `*` 表示全部角色
 */
export function parseAgentOverride(value) {
    if (!value) return {};
    const result = {};
    for (const part of String(value).split(',').map(entry => entry.trim()).filter(Boolean)) {
        const [left, right] = part.split('=').map(entry => entry.trim());
        if (right === undefined) result['*'] = left;
        else result[left] = right;
    }
    return result;
}

/**
 * 某個角色實際用的代理和模型。access 是這次呼叫要求的訪問級別（screen 要求 read-only），比配置的嚴就用它。
 */
export function roleSetup(aeolian, role, overrides = {}, access = null) {
    const roleConfig = aeolian.roles?.[role];
    if (!roleConfig) throw new Error(`aeolian.roles 里没有 ${role}`);
    const agentName = overrides[role] ?? overrides['*'] ?? roleConfig.agent;
    const agent = aeolian.agents?.[agentName];
    if (!agent) throw new Error(`代理 ${agentName} 没有登记在 aeolian.agents 里（有：${Object.keys(aeolian.agents ?? {}).join('、')}）`);
    // 換了代理時，原角色的模型名多半對不上（opus 不是 codex 的模型）：用代理自己登記的預設模型
    const switched = agentName !== roleConfig.agent;
    return {
        agentName,
        agent,
        model: switched ? agent.model ?? null : roleConfig.model ?? agent.model ?? null,
        effort: switched ? agent.effort ?? null : roleConfig.effort ?? agent.effort ?? null,
        timeoutMs: (roleConfig.timeoutMinutes ?? 30) * 60_000,
        access: access === 'read-only' ? 'read-only' : roleConfig.access ?? DEFAULT_ACCESS,
        // 只讀命令表可以按角色給；按階段要求只讀時（不能執行工作區程式碼）去掉會跑專案程式碼的那些
        readCommands: access === 'read-only'
            ? (roleConfig.readCommands ?? aeolian.readCommands ?? []).filter(pattern => !RUNS_PROJECT_CODE.test(pattern))
            : roleConfig.readCommands ?? aeolian.readCommands ?? [],
    };
}

/**
 * 建一個角色呼叫器。
 * @param {{ aeolian: any, overrides?: Record<string, string>, log?: (line: string) => void,
 *   backends?: { acp?: typeof runAcp, cli?: typeof runCliAgent } }} options backends 只給測試替換
 */
export function createRunner({ aeolian, overrides = {}, log = () => {}, backends = {} }) {
    const acp = backends.acp ?? runAcp;
    const cli = backends.cli ?? runCliAgent;
    const judge = createJudge({ aeolian, log, backends });
    /**
     * @param {{ role: string, stage?: string, access?: string|null, subject?: string, prompt: string, cwd: string, roots?: string[], protectedPaths?: string[] }} call
     *   stage：這次呼叫在做什麼（日誌、判斷模型用）；access：這次要求的訪問級別
     * @returns {Promise<{ json: Record<string, unknown>, text: string, usage: { tokens: number, approx: boolean }, denied: Array<{ title: string, reason: string }>, agent: string, model: string|null }>}
     */
    return async function runRole({ role, stage = role, access = null, subject = '', prompt, cwd, roots = [cwd], protectedPaths = [] }) {
        const setup = roleSetup(aeolian, role, overrides, access);
        const label = stage === role ? role : `${role}·${stage}`;
        const vars = { model: setup.model, effort: setup.effort, cwd };
        const { agent } = setup;
        const args = fillArgs([...(agent.args ?? []), ...(agent.accessArgs?.[setup.access] ?? [])], vars);
        const env = Object.fromEntries(Object.entries(agent.env ?? {}).map(([key, value]) => [key, String(value).replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, name) => vars[name] ?? '')]));
        log(`${label} → ${setup.agentName}${setup.model ? `（${setup.model}${setup.effort ? `，${setup.effort}` : ''}）` : ''}`);
        const policy = {
            access: setup.access, roots, protectedPaths,
            readCommands: setup.readCommands, denyCommands: aeolian.denyCommands ?? [], allowFetch: Boolean(aeolian.allowFetch),
            judge: judge ? toolCall => judge(toolCall, { role, stage, subject, roots }) : null,
        };
        const result = agent.protocol === 'acp'
            ? await acp({ command: agent.command, args, env, cwd, prompt, model: setup.model, effort: setup.effort, mode: agent.modes?.[setup.access] ?? null, sessionMeta: agent.sessionMeta?.[setup.access] ?? null, followUp: askForJson, policy, timeoutMs: setup.timeoutMs, log: line => log(`  ${label}: ${line}`) })
            : await cli({ command: agent.command, args, env, cwd, prompt, parse: agent.parse ?? 'text', timeoutMs: setup.timeoutMs });
        let json;
        try {
            json = extractJson(result.text);
        } catch (error) {
            // 有的代理（agy）工具被拒後直接結束這一輪、什麼也不說：把被拒的工具帶上，方便看是策略太嚴還是代理越界
            const denied = result.denied?.length ? `；被拒的工具：${result.denied.map(entry => `${entry.title}（${entry.reason}）`).join('、')}` : '';
            const wrapped = new Error(`${error.message}（${setup.agentName}，结束原因 ${result.stopReason}${denied}）`, { cause: error });
            // 花掉的用量帶出去，呼叫方照樣記賬
            wrapped.usage = result.usage;
            throw wrapped;
        }
        return { ...result, json, agent: setup.agentName, model: setup.model };
    };
}

/** ACP 回覆裡沒有 JSON 時的追問：有的代理（agy）工具被拒後直接結束這一輪，什麼也不說。 */
export function askForJson({ text, denied }) {
    try {
        extractJson(text);
        return null;
    } catch {
        const why = denied.length > 0
            ? `刚才这些工具调用被编排器拒了：${denied.map(entry => `${entry.title}（${entry.reason}）`).join('；')}。命令一次只跑一条，不要串联、管道或重定向；也可以直接读文件。`
            : '刚才的回复里没有要求的 JSON。';
        return `${why}\n请接着完成任务，最后只输出要求的那个 JSON 对象（放在 \`\`\`json 代码块里）。`;
    }
}

/** 配置裡 agents 的形狀檢查，返回問題列表。 */
export function agentProblems(agents) {
    const problems = [];
    for (const [name, agent] of Object.entries(agents ?? {})) {
        if (!PROTOCOLS.includes(agent?.protocol)) problems.push(`aeolian.agents.${name}.protocol 只能是 ${PROTOCOLS.join('、')}`);
        if (typeof agent?.command !== 'string' || !agent.command) problems.push(`aeolian.agents.${name}.command 要写命令`);
        if (agent?.args !== undefined && !Array.isArray(agent.args)) problems.push(`aeolian.agents.${name}.args 要是数组`);
        for (const field of ['accessArgs', 'modes', 'sessionMeta']) {
            for (const access of Object.keys(agent?.[field] ?? {})) {
                if (!['read-only', 'write'].includes(access)) problems.push(`aeolian.agents.${name}.${field} 的键只能是 read-only、write`);
            }
        }
    }
    return problems;
}
