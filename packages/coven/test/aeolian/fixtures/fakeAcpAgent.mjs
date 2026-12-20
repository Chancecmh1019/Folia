import readline from 'node:readline';

// packages/coven/test/aeolian/fixtures/fakeAcpAgent.mjs
// 假的 ACP 代理（stdio 上一行一個 JSON-RPC）：列出兩個模型（預設舊版 models，FAKE_ACP_OPTIONS=config 時用 configOptions 帶思考檔位），收到提示後先請求兩次許可權（一次讀工作區裡的檔案、
// 一次寫工作區外的檔案），把客戶端的答覆寫進回覆裡，再分兩段發出一個 JSON。FAKE_ACP_MODE=crash 時收到提示就退出。

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
let nextId = 1000;
const waiting = new Map();
const ask = (method, params) => new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    send({ id, method, params });
});
const state = { model: 'default', effort: 'default', cwd: null };
const configOptions = () => [
    { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: state.model, options: [{ group: 'g', name: 'All', options: [{ value: 'default', name: 'Default' }, { value: 'claude-opus-x', name: 'Opus' }] }] },
    { id: 'effort', name: 'Effort', category: 'thought_level', type: 'select', currentValue: state.effort, options: [{ value: 'default', name: 'Default' }, { value: 'high', name: 'High' }] },
];

const lines = readline.createInterface({ input: process.stdin });
lines.on('line', async (line) => {
    const message = JSON.parse(line);
    if (message.id !== undefined && !message.method) {
        waiting.get(message.id)?.(message.result);
        return;
    }
    if (message.method === 'initialize') send({ id: message.id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } });
    else if (message.method === 'session/new') {
        state.cwd = message.params.cwd;
        state.meta = message.params._meta ?? null;
        if (process.env.FAKE_ACP_OPTIONS === 'config') send({ id: message.id, result: { sessionId: 's1', configOptions: configOptions() } });
        else send({ id: message.id, result: { sessionId: 's1', models: { currentModelId: 'default', availableModels: [{ modelId: 'default', name: 'Default' }, { modelId: 'claude-opus-x', name: 'Opus' }] } } });
    } else if (message.method === 'session/set_config_option') {
        state[message.params.configId] = message.params.value;
        send({ id: message.id, result: { configOptions: configOptions() } });
    } else if (message.method === 'session/set_model') {
        state.model = message.params.modelId;
        send({ id: message.id, result: {} });
    } else if (message.method === 'session/prompt') {
        if (process.env.FAKE_ACP_MODE === 'crash') process.exit(3);
        // silent：第一輪什麼也不說就結束（像 agy 工具被拒後那樣），之後的輪次回顯收到的追問
        state.turns = (state.turns ?? 0) + 1;
        if (process.env.FAKE_ACP_MODE === 'silent') {
            if (state.turns === 1) {
                send({ id: message.id, result: { stopReason: 'end_turn', usage: { inputTokens: 7, outputTokens: 0, totalTokens: 7 } } });
                return;
            }
            send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify({ turns: state.turns, followUp: message.params.prompt[0].text }) } } } });
            send({ id: message.id, result: { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 3, totalTokens: 8 } } });
            return;
        }
        const options = [{ optionId: 'yes', name: 'Allow', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }];
        // tools：像 claude-agent-acp 那樣先發只有標題的 tool_call，引數在之後的 tool_call_update 裡；有的自己放行、不來要許可權
        if (process.env.FAKE_ACP_MODE === 'tools') {
            const update = fields => send({ method: 'session/update', params: { sessionId: 's1', update: fields } });
            update({ sessionUpdate: 'tool_call', toolCallId: 'a', title: 'Terminal', kind: 'execute', status: 'pending', rawInput: {} });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'a', title: 'python - <<EOF', rawInput: { command: "python - <<'EOF'\nprint(1)\nEOF" } });
            await ask('session/request_permission', { sessionId: 's1', toolCall: { toolCallId: 'a', title: "python - <<'EOF'\nprint(1)\nEOF", kind: 'execute', rawInput: { command: "python - <<'EOF'\nprint(1)\nEOF" } }, options });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'a', status: 'completed' });
            update({ sessionUpdate: 'tool_call', toolCallId: 'b', title: 'Preparing file…', kind: 'edit', status: 'pending' });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'b', title: 'Write', rawInput: { file_path: `${state.cwd}/notes.md` } });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'b', status: 'completed' });
            update({ sessionUpdate: 'tool_call', toolCallId: 'c', title: 'ls -la', kind: 'execute', status: 'pending', rawInput: { command: 'ls -la' } });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'c', status: 'completed' });
            update({ sessionUpdate: 'tool_call', toolCallId: 'd', title: 'Think', kind: 'think', status: 'pending' });
            update({ sessionUpdate: 'tool_call_update', toolCallId: 'd', status: 'failed' });
            update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '{"done":true}' } });
            send({ id: message.id, result: { stopReason: 'end_turn', usage: { inputTokens: 5, outputTokens: 3, totalTokens: 8 } } });
            return;
        }
        const read = await ask('session/request_permission', { sessionId: 's1', toolCall: { toolCallId: 't1', title: 'Read', kind: 'read', locations: [{ path: `${state.cwd}/README.md` }] }, options });
        const write = await ask('session/request_permission', { sessionId: 's1', toolCall: { toolCallId: 't2', title: 'Write', kind: 'edit', locations: [{ path: '/etc/passwd' }] }, options });
        const text = JSON.stringify({ model: state.model, effort: state.effort, meta: state.meta, read: read.outcome.optionId, write: write.outcome.optionId, prompt: message.params.prompt[0].text });
        send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `好的。\n${text.slice(0, 10)}` } } } });
        send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: text.slice(10) } } } });
        send({ id: message.id, result: { stopReason: 'end_turn', usage: { inputTokens: 100, outputTokens: 20, cachedReadTokens: 900, totalTokens: 1020 } } });
    } else if (message.id !== undefined) send({ id: message.id, error: { code: -32601, message: 'nope' } });
});
