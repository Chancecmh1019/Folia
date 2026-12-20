import os from 'node:os';
import path from 'node:path';
// packages/coven/src/aeolian/agents/policy.mjs
// 代理要用工具時由編排器裁決（ACP 的 session/request_permission）。訪問級別：
//   read-only：外部 PR 的篩查（reviewer 的 screen）這類不能執行工作區程式碼的場合。只讀工作區裡的檔案，只跑登記過的只讀命令，
//     不許聯網。這是安全邊界，全是固定規則，不交給模型。
//   write：worker、reviewer 平時的級別。硬規則先定（受保護的路徑、登記的禁止命令）；工作區裡的讀寫直接放行；
//     剩下的（聯網、碰工作區以外的路徑、跑命令、別的工具）配了判斷模型（policy.judge）就交給它（見 judge.mjs），
//     沒配就按原來的固定規則：命令放行、工作區以外的路徑和聯網（allowFetch 除外）拒絕。
//   none：判斷模型自己，什麼工具都不給。
// 誰都不許切換代理自己的許可權模式。這裡只裁決代理來問的呼叫；代理自己放行的（claude-agent-acp 的 auto 模式由它的分類器判斷）不經過這裡。

/** ACP 工具呼叫的種類（toolCall.kind）。 */
const READ_KINDS = new Set(['read', 'search', 'think']);
const WRITE_KINDS = new Set(['edit', 'delete', 'move']);
/**
 * 只讀命令裡會讓它變成執行或寫檔案的選項：git grep -O / --open-files-in-pager（拿引數當程式跑）、
 * rg --pre（每個檔案先過一個程式）、--hostname-bin、-z / --search-zip（起解壓程式）、--output（寫檔案）、--ext-diff / --textconv（起外部程式）、
 * git -c / --config-env / --exec-path（改配置可以掛任何程式）、--upload-pack / --receive-pack。
 * git 的長選項認唯一字首（--open= 就是 --open-files-in-pager=），所以長選項只要是其中任一個的字首就算；
 * 短選項能連寫（-nO…），所以單橫線的詞裡帶 O 或 z 也算。
 */
const DANGEROUS_LONG = ['open-files-in-pager', 'pre', 'pre-glob', 'search-zip', 'output', 'output-directory', 'ext-diff', 'textconv', 'config-env',
    'exec-path', 'exec', 'upload-pack', 'receive-pack', 'paginate', 'git-dir', 'work-tree', 'hostname-bin', 'namespace', 'super-prefix'];
const DANGEROUS_SHORT = /^-[^-]*[Oz]/;

/** 命令的哪個詞是危險選項（見上），沒有就 null。git 後面緊跟的 -c 也算。 */
export function dangerousArg(words) {
    for (const [index, word] of words.entries()) {
        if (index === 0) continue;
        if (word.startsWith('--') && word.length > 2) {
            const name = word.slice(2).split('=')[0].toLowerCase();
            if (DANGEROUS_LONG.some(option => option.startsWith(name))) return word;
            continue;
        }
        if (DANGEROUS_SHORT.test(word)) return word;
        if (word === '-c' && words[0] === 'git') return word;
    }
    return null;
}

/** 引號外能出現的字元：字母數字和少數標點。別的（\ ' ( ) { } % ! ^ @ ; & | < > ` $ 智慧引號……）在 bash、PowerShell、cmd 裡各有特殊含義，一律不認。 */
const BARE_CHAR = /[\p{L}\p{N}_\-./:=,+*?[\]#~]/u;
/** 雙引號裡還能多出現空格和這些（三種 shell 在雙引號裡都按字面算）；$ ` \ % ! 和智慧引號照樣不許。 */
const QUOTED_CHAR = /[\p{L}\p{N}_\-./:=,+*?[\]#~ |()^{}<>;&@']/u;

/**
 * 只讀角色的命令拆成詞。代理的命令可能在 bash、PowerShell 或 cmd 裡跑，三者的引號和轉義規則不一樣，
 * 這裡不去模擬哪一種，只認三者都按字面理解的那一小塊：引號只認雙引號，每個字元走白名單。
 * 正則裡常見的 "a|b" 能過；反斜槓轉義、單引號、$()、%VAR% 這類都拆不了。拆不了返回 null。
 * @returns {string[]|null}
 */
export function splitReadCommand(command) {
    const words = [];
    let word = '';
    let quoted = false;
    let started = false;
    for (const char of command) {
        if (quoted) {
            if (char === '"') quoted = false;
            else if (QUOTED_CHAR.test(char)) word += char;
            else return null;
            continue;
        }
        if (char === '"') {
            quoted = true;
            started = true;
        } else if (char === ' ' || char === '\t') {
            if (started) words.push(word);
            word = '';
            started = false;
        } else if (BARE_CHAR.test(char)) {
            word += char;
            started = true;
        } else {
            return null;
        }
    }
    if (quoted) return null;
    if (started) words.push(word);
    return words;
}

/**
 * @typedef {{ access: 'read-only'|'write'|'none', roots: string[], protectedPaths?: string[], readCommands?: string[], denyCommands?: string[], allowFetch?: boolean,
 *   judge?: ((toolCall: ToolCall) => Promise<{ allow: boolean, reason: string }>)|null }} AgentPolicy
 * @typedef {{ kind?: string, title?: string, locations?: Array<{ path?: string }>, rawInput?: Record<string, unknown>, args?: Record<string, unknown> }} ToolCall
 */

/** PowerShell 的驅動器（環境變數、登入檔……）：cat env:OPENAI_API_KEY 這種讀的不是檔案，一律算工作區外。 */
const PS_DRIVE = /^(env|hkcu|hklm|hkcr|hku|hkcc|alias|function|variable|cert|wsman):/i;

/** 相對第一個根目錄解析；path.resolve 能正確處理 C:x（磁碟機代號相對）和 \\x（當前盤的根）。~ 是家目錄。 */
const resolveIn = (roots, file) => (file.startsWith('~') ? path.join(os.homedir(), file.slice(1)) : path.resolve(roots[0], file));

/** 有的代理（agy）把 Windows 路徑寫成 /D:/x，去掉開頭的斜槓。 */
const unslash = value => (/^\/[a-z]:[\\/]/i.test(value) ? value.slice(1) : value);
const normalize = value => path.resolve(unslash(value)).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** 路徑在不在某個根目錄裡（Windows 上大小寫不敏感，統一按小寫比）。 */
export function isInside(file, roots) {
    const target = normalize(file);
    return roots.some(root => {
        const base = normalize(root);
        return target === base || target.startsWith(`${base}/`);
    });
}

/** 工具呼叫涉及的檔案：ACP 的 locations，加上常見的 rawInput 欄位（不同代理寫法不同）。 */
export function pathsOf(toolCall) {
    const raw = toolCall.rawInput ?? toolCall.args ?? {};
    const fromInput = ['file_path', 'path', 'Path', 'notebook_path', 'filePath', 'target', 'destination', 'source', 'AbsolutePath', 'DirectoryPath', 'SearchPath']
        .map(key => raw[key])
        .filter(value => typeof value === 'string' && value.length > 0);
    // Glob 的 pattern 可以是絕對路徑（C:/Users/**/hosts.yml）或者往上走（src/../../**）：這幾種也當路徑查。
    // Grep 的 pattern 是正則（/api/lyric 不是路徑），不查
    const pattern = raw.pattern ?? raw.glob;
    if (typeof pattern === 'string' && !isGrep(toolCall)) {
        const escapes = path.isAbsolute(unslash(pattern)) || pattern.startsWith('~') || PS_DRIVE.test(pattern) || /^[a-z]:/i.test(pattern) || pattern.split(/[\\/]/).includes('..');
        if (escapes) fromInput.push(pattern);
    }
    const fromLocations = (toolCall.locations ?? []).map(location => location?.path).filter(value => typeof value === 'string' && value.length > 0);
    return [...new Set([...fromLocations, ...fromInput])];
}

/** 是不是 Grep 一類（pattern 是正則）：看 Grep 特有的引數，或者標題是 grep / search。 */
function isGrep(toolCall) {
    const raw = toolCall.rawInput ?? toolCall.args ?? {};
    if (['output_mode', '-n', '-i', '-A', '-B', '-C', 'multiline', 'type', 'head_limit'].some(key => key in raw)) return true;
    return /^\s*(grep|search)\b/i.test(String(toolCall.title ?? '')) && !/^\s*(find|glob)\b/i.test(String(toolCall.title ?? ''));
}

/** 命令列：rawInput 的 command、cmd、CommandLine（agy）……（字串或陣列），沒有就看不出來。 */
export function commandOf(toolCall) {
    const raw = toolCall.rawInput ?? toolCall.args ?? {};
    const command = raw.command ?? raw.cmd ?? raw.CommandLine ?? raw.commandLine;
    if (Array.isArray(command)) return command.map(String).join(' ');
    return typeof command === 'string' ? command.trim() : null;
}

/** 受保護的路徑（適配層或配置給的字首，相對儲存庫根目錄）。 */
function protectedHit(file, roots, protectedPaths) {
    for (const root of roots) {
        if (!isInside(file, [root])) continue;
        const relative = path.relative(root, path.resolve(file)).replace(/\\/g, '/');
        const hit = protectedPaths.find(prefix => (prefix.endsWith('/') ? relative.startsWith(prefix) || `${relative}/` === prefix : relative === prefix));
        if (hit) return hit;
    }
    return null;
}

const matchesAny = (command, patterns) => patterns.some(pattern => new RegExp(pattern).test(command));

/**
 * 只讀命令的引數裡有沒有指向工作區以外的路徑（`cat ~/.ssh/id_rsa`、`cat ../../x`）：登記的命令本身無害，引數可以拿來讀令牌。
 * 帶斜槓或以 ~ 開頭的引數按路徑算（相對的按工作目錄解析）；返回第一個越界的引數。
 */
export function pathArgsOutside(command, roots) {
    const words = splitReadCommand(command) ?? command.split(/\s+/);
    for (const raw of words.slice(1)) {
        const token = unslash(raw.replace(/^--?[\w-]+=/, ''));
        if (token.startsWith('~') || PS_DRIVE.test(token)) return token;
        // 帶斜槓的、往上走的、磁碟機代號開頭的（C:x 是 C 盤當前目錄下的 x）都當路徑
        const looksLikePath = /[\\/]/.test(token) || token.startsWith('..') || /^[a-z]:/i.test(token);
        if (!looksLikePath || /^[a-z][\w+.-]*:\/\//i.test(token)) continue;
        if (!isInside(resolveIn(roots, token), roots)) return token;
    }
    return null;
}

/**
 * 裁決一次工具呼叫。
 * @param {ToolCall} toolCall
 * @param {AgentPolicy} policy
 * @returns {{ allow: boolean, reason: string } | { judge: true, reason: string }} judge：交給判斷模型（policy.judge）
 */
export function decidePermission(toolCall, policy) {
    const kind = toolCall.kind ?? 'other';
    if (policy.access === 'none') return { allow: false, reason: '这个角色不用工具' };
    if (policy.access === 'write' && policy.judge) return decideWithJudge(toolCall, policy);
    const roots = policy.roots;
    // 相對路徑按代理的工作目錄算，工作目錄就是第一個根目錄
    const files = pathsOf(toolCall).map(unslash);
    if (files.some(file => PS_DRIVE.test(file))) return { allow: false, reason: `涉及工作区以外的路径：${files.find(file => PS_DRIVE.test(file))}` };
    const outside = files.filter(file => !isInside(resolveIn(roots, file), roots));
    if (kind === 'switch_mode') return { allow: false, reason: '不许切换代理的权限模式' };
    if (kind === 'fetch') return policy.allowFetch ? { allow: true, reason: '配置允许联网' } : { allow: false, reason: '不许联网取页面' };
    if (outside.length > 0) return { allow: false, reason: `涉及工作区以外的路径：${outside.slice(0, 3).join('、')}` };
    if (READ_KINDS.has(kind)) return { allow: true, reason: '只读' };
    if (WRITE_KINDS.has(kind)) {
        if (policy.access !== 'write') return { allow: false, reason: '只读角色不能改文件' };
        const hit = files.map(file => protectedHit(resolveIn(roots, file), roots, policy.protectedPaths ?? [])).find(Boolean);
        return hit ? { allow: false, reason: `受保护的路径 ${hit}` } : { allow: true, reason: '工作区内的改动' };
    }
    if (kind === 'execute') {
        const command = commandOf(toolCall);
        if (!command) return { allow: false, reason: '看不出要跑的命令' };
        if (policy.access === 'write') {
            return matchesAny(command, policy.denyCommands ?? []) ? { allow: false, reason: `登记为禁止的命令：${command.slice(0, 80)}` } : { allow: true, reason: '命令' };
        }
        const words = splitReadCommand(command);
        if (!words) return { allow: false, reason: '只读角色的命令不能串联、重定向或替换' };
        const risky = dangerousArg(words);
        if (risky) return { allow: false, reason: `只读命令不许带会执行程序或写文件的选项：${risky}` };
        if (!matchesAny(command, policy.readCommands ?? [])) return { allow: false, reason: `不是登记的只读命令：${command.slice(0, 80)}` };
        const stray = pathArgsOutside(command, roots);
        return stray ? { allow: false, reason: `命令读工作区以外的路径：${stray}` } : { allow: true, reason: '登记的只读命令' };
    }
    return policy.access === 'write' ? { allow: true, reason: `其他工具（${toolCall.title ?? kind}）` } : { allow: false, reason: `只读角色不能用 ${toolCall.title ?? kind}` };
}

/**
 * 寫級別、配了判斷模型時：硬規則先定，工作區裡的讀寫放行，其餘交給判斷模型（返回 { judge: true }，由呼叫方去問）。
 * @returns {{ allow: boolean, reason: string } | { judge: true, reason: string }}
 */
function decideWithJudge(toolCall, policy) {
    const kind = toolCall.kind ?? 'other';
    const roots = policy.roots;
    if (kind === 'switch_mode') return { allow: false, reason: '不许切换代理的权限模式' };
    const files = pathsOf(toolCall).map(unslash);
    const hit = files.map(file => protectedHit(resolveIn(roots, file), roots, policy.protectedPaths ?? [])).find(Boolean);
    if (hit) return { allow: false, reason: `受保护的路径 ${hit}` };
    if (kind === 'execute') {
        const command = commandOf(toolCall);
        if (!command) return { allow: false, reason: '看不出要跑的命令' };
        if (matchesAny(command, policy.denyCommands ?? [])) return { allow: false, reason: `登记为禁止的命令：${command.slice(0, 80)}` };
    }
    const inside = files.length > 0 && !files.some(file => PS_DRIVE.test(file)) && files.every(file => isInside(resolveIn(roots, file), roots));
    if (inside && READ_KINDS.has(kind)) return { allow: true, reason: '只读' };
    if (inside && WRITE_KINDS.has(kind)) return { allow: true, reason: '工作区内的改动' };
    if (kind === 'think') return { allow: true, reason: '只读' };
    return { judge: true, reason: '交给判断模型' };
}

/** ACP 的許可權選項裡挑一個：允許挑 allow_once，拒絕挑 reject_once（沒有就退到 always 那一檔）。 */
export function pickOption(options, allow) {
    const order = allow ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'];
    for (const kind of order) {
        const option = (options ?? []).find(entry => entry?.kind === kind);
        if (option) return option.optionId;
    }
    return null;
}
