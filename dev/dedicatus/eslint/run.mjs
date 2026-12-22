import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLINT_SUPPRESSIONS_FILE, suppressionGrowthWithTransfers } from '../baseline.mjs';
import { ESLINT_RULE_CODES } from '../codes.mjs';
import { showAt } from '../git.mjs';
// dev/dedicatus/eslint/run.mjs
// 呼叫隔離環境（dev/dedicatus/lint）裡的 ESLint，把結果換成 Dedicatus 的程式碼。
// 現有違規由 ESLint 的批次抑制（eslint-suppressions.json，按“檔案 × 規則”計數）擋掉。計數一超，ESLint 會把這個檔案裡
// 這條規則的所有舊違規一起報出來；selectNewFindings 把它收窄到這次新寫的行，收不窄的合成一條，不刷屏。
// 有比較基點時只檢查這次改過的檔案（scopedLintTargets）：結果本來就只對碰過的檔案下結論，全倉跑一遍要 7 GB 記憶體、
// 兩分鐘，有的機器會 OOM；只跑改過的檔案 2～3 GB、二十秒以內，每個檔案的結果和全倉跑一樣（2026-11-08 實測）。

const RUNTIME = 'dev/dedicatus/lint';

const LINTABLE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** 目錄裡有沒有可查的程式碼檔案：交給 ESLint 一個沒有程式碼檔案的目錄，它會報錯退出。 */
const hasLintableFiles = dir => fs.existsSync(dir) && fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .some(entry => entry.isFile() && LINTABLE.test(entry.name) && !entry.parentPath.split(path.sep).includes('node_modules'));

/**
 * 要檢查的目錄和檔案。顯式列出而不是掃 `.`：主檢出裡 .claude/worktrees 下還嵌著別的工作樹。
 * sources/（Folium 2.0 的音源模組）遷進第一家之前只有 tsconfig.json 和說明，有了程式碼檔案才列進來。
 */
export const LINT_TARGETS = [
    'src', 'test', 'dev', 'electron', 'shared', 'api', 'api-ts', 'worker', 'packaging', 'build', 'deploy', 'public',
    'skills', 'sync-server', '.github/scripts', 'packages', ...(hasLintableFiles(path.join(REPO, 'sources')) ? ['sources'] : []),
    '*.ts', '*.js', '*.mjs',
];
/** 一次交給 ESLint 的檔案太多時改成全倉跑：Windows 的命令列最長 32767 個字元。 */
const MAX_SCOPED_CHARS = 20000;

/** 這個檔案（儲存庫相對路徑，正斜槓）是不是全倉跑時會檢查的程式碼檔案。 */
export function isLintTarget(file) {
    if (!LINTABLE.test(file)) return false;
    return LINT_TARGETS.some(target => (target.startsWith('*.')
        ? !file.includes('/') && file.endsWith(target.slice(1))
        : file.startsWith(`${target}/`)));
}

/**
 * 有比較基點時要檢查的檔案：這次改過、現在還在的程式碼檔案。沒有就是空陣列（不用跑 ESLint）；
 * 太多（命令列裝不下）時返回 LINT_TARGETS。
 * @param {{ newPath: string | null }[]} files parseDiff 的結果
 */
export function scopedLintTargets(files) {
    const targets = [...new Set(files.map(file => file.newPath).filter(file => file && isLintTarget(file)))].sort();
    return targets.join(' ').length > MAX_SCOPED_CHARS ? LINT_TARGETS : targets;
}

/** 風格類程式碼：檔案本來就是舊風格（已有這條規則的抑制）時不追究新行，等以後整檔案格式化。 */
const STYLE_CODES = new Set(['D430', 'D431', 'D432']);

export function eslintBin(root) {
    const bin = path.join(root, RUNTIME, 'node_modules', 'eslint', 'bin', 'eslint.js');
    if (!fs.existsSync(bin)) throw new Error('lint 環境還沒裝：先跑 npm run lint:install');
    return bin;
}

/** 以儲存庫根目錄為工作目錄跑 ESLint。型別感知的檢查吃記憶體，給足堆。 */
export function spawnEslint(root, args, { capture = false } = {}) {
    return spawnSync(process.execPath, ['--max-old-space-size=8192', eslintBin(root), ...args], {
        cwd: root,
        encoding: 'utf8',
        stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
        maxBuffer: 512 * 1024 * 1024,
    });
}

/** 訊息裡的程式碼（專案約定規則把它寫在訊息裡；no-restricted-* 會在前面加自己的話，所以不一定在開頭）。 */
const CODE_IN_MESSAGE = /(?:^|\s)(D\d{3})[：:]\s*/;

/** 一條 ESLint 訊息的程式碼：訊息裡帶程式碼的按訊息，其餘按規則 id 查表，查不到的是 D490。 */
export function codeForMessage(message) {
    if (!message.ruleId) return message.fatal ? 'D004' : 'D420';
    if (/^Definition for rule .* was not found/.test(message.message)) return 'D420';
    const inMessage = CODE_IN_MESSAGE.exec(message.message);
    if (inMessage) return inMessage[1];
    return ESLINT_RULE_CODES[message.ruleId] ?? 'D490';
}

/** hook 依賴（D407）報在依賴陣列那一行，原因卻在 hook 裡面（新用到的變數），見 selectNewFindings。 */
const HOOK_DEPS_RULE = 'react-hooks/exhaustive-deps';
const HOOK_START = /\buse(?:Effect|LayoutEffect|InsertionEffect|Callback|Memo|ImperativeHandle)\s*\(/;
/** 往上找 hook 呼叫開始的那一行（hook 不能巢狀，最近的那個就是它）。 */
const hookStartLine = (lines, line) => {
    for (let index = line - 1; index >= Math.max(0, line - 400); index--) {
        if (HOOK_START.test(lines[index] ?? '')) return index + 1;
    }
    return null;
};

/**
 * ESLint 的 JSON 結果 → Dedicatus 的統一格式。hook 依賴的問題另帶 span（hook 從哪一行到依賴陣列那一行）
 * 和 names（訊息裡點名的變數），selectNewFindings 用完就去掉。
 */
export function toFindings(root, results) {
    const findings = [];
    for (const result of results) {
        const file = path.relative(root, result.filePath).split(path.sep).join('/');
        let sourceLines = null;
        for (const message of result.messages) {
            const code = codeForMessage(message);
            const finding = {
                code,
                file,
                line: message.line,
                column: message.column,
                rule: message.ruleId ?? undefined,
                message: message.message.replace(CODE_IN_MESSAGE, (_, _code, offset) => (offset === 0 ? '' : ' ')).trim(),
                key: `${code}:${file}:${message.line}:${message.column}:${message.ruleId ?? ''}`,
            };
            if (message.ruleId === HOOK_DEPS_RULE) {
                sourceLines ??= (result.source ?? (fs.existsSync(result.filePath) ? fs.readFileSync(result.filePath, 'utf8') : '')).split('\n');
                const start = hookStartLine(sourceLines, message.line);
                if (start !== null) finding.span = [start, message.line];
                finding.names = [...message.message.matchAll(/'([A-Za-z_$][\w$]*)/g)].map(match => match[1]);
            }
            findings.push(finding);
        }
    }
    return findings;
}

/** 去掉只給挑選用的欄位（span、names），輸出（JSON 給 Aeolian）裡不帶。 */
const forOutput = ({ span: _span, names: _names, ...finding }) => finding;

/**
 * 這次新寫的行上出現的詞（變數名等），按檔案。hook 依賴的問題點名的變數在這裡面，多半就是這次引起的。
 * @param {{ newPath: string | null, added: { newLine: number, text: string }[] }[]} files
 * @param {Map<string, Set<number>> | null} written
 */
export function writtenWordsOf(files, written) {
    const words = new Map();
    for (const file of files) {
        const lines = file.newPath ? written?.get(file.newPath) : null;
        if (!lines) continue;
        const set = new Set();
        for (const entry of file.added) {
            if (!lines.has(entry.newLine)) continue;
            for (const match of entry.text.matchAll(/[A-Za-z_$][\w$]*/g)) set.add(match[0]);
        }
        words.set(file.newPath, set);
    }
    return words;
}

/** 一組（檔案 × 規則）問題合成的一條。level 為 notice 時不阻斷。 */
const folded = (code, file, rule, message, level) => ({
    code, file, rule, message, key: `${code}:${file}:folded:${rule}`, ...(level ? { level } : {}),
});

/**
 * 從 ESLint 報出來的問題裡挑出這次真正新增的，按“檔案 × 規則”分組：
 * - 沒有規則 id 的（失效的抑制註釋、解析失敗）原樣保留；
 * - 風格類規則在本來就是舊風格的檔案裡不追究；
 * - 沒有比較基點時（本機看全貌）：沒有抑制記錄的原樣保留；計數超了的合成一條；
 * - 有比較基點時：落在“新寫的行”上的原樣保留（挪過來的行不算新寫）。其餘多出來的：挪來沒遷移 / 沒登記的合成一條 D002；
 *   這次碰過的檔案裡另外多出來的合成一條 notice（目標分支上已有的，或別處改動引起的）；沒碰過的檔案不追究（目標分支自己的 CI 會報）。
 * - hook 依賴（D407）報在依賴陣列那一行，不在作者寫的行上（#1048 演習：新加的 isRemoteStageSource 讓好幾個舊 hook 缺依賴，
 *   只出了一條 notice）。多出來的先按“hook 裡有新寫的行”認領，點名了新寫的行上出現的變數的優先，最多認領多出來的條數。
 * @param {import('../baseline.mjs').Finding[]} findings
 * @param {{ suppressions: object, written: Map<string, Set<number>> | null, moved?: Map<string, Set<number>>,
 *   renameMap?: Map<string, string>, newFiles?: Set<string>, touched?: Set<string>, writtenWords?: Map<string, Set<string>> }} context
 * @returns {import('../baseline.mjs').Finding[]}
 */
export function selectNewFindings(findings, { suppressions, written, moved = new Map(), renameMap = new Map(), newFiles = new Set(), touched = new Set(), writtenWords = new Map() }) {
    const renamedFrom = new Map([...renameMap].map(([from, to]) => [to, from]));
    /** @type {Map<string, import('../baseline.mjs').Finding[]>} */
    const groups = new Map();
    /** @type {import('../baseline.mjs').Finding[]} */
    const selected = [];
    for (const finding of findings) {
        if (!finding.rule) {
            selected.push(finding);
            continue;
        }
        const key = `${finding.file}\u0000${finding.rule}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(finding);
    }

    const flagged = new Set();
    const flagOnce = (file, finding) => {
        if (flagged.has(file)) return;
        flagged.add(file);
        selected.push(finding);
    };

    for (const group of groups.values()) {
        const { file, rule, code } = group[0];
        const recorded = Number(suppressions?.[file]?.[rule]?.count ?? 0);
        if (STYLE_CODES.has(code) && recorded > 0) continue;

        if (written === null) {
            if (recorded === 0) selected.push(...group);
            else selected.push(folded(code, file, rule, `${rule}：比抑制記錄多了 ${group.length - recorded} 條（記錄 ${recorded} 條，現在 ${group.length} 條）`));
            continue;
        }

        const lines = written.get(file);
        const onWritten = lines ? group.filter(finding => lines.has(finding.line)) : [];
        selected.push(...onWritten);
        let rest = group.length - onWritten.length - recorded;
        if (rest > 0 && lines && rule === HOOK_DEPS_RULE) {
            const promoted = claimHookFindings(group.filter(finding => !lines.has(finding.line)), lines, writtenWords.get(file), rest);
            selected.push(...promoted);
            rest -= promoted.length;
        }
        if (rest <= 0) continue;

        const from = renamedFrom.get(file);
        if (recorded === 0 && from && suppressions?.[from]?.[rule]) {
            flagOnce(file, { code: 'D002', file, message: `這個檔案是從 ${from} 挪來的，舊違規的抑制還記在舊路徑上（跑 npm run dedicatus -- --migrate-renames）`, key: `D002:${file}:migrate` });
            continue;
        }
        const movedHere = moved.get(file);
        if (newFiles.has(file) && movedHere && group.some(finding => movedHere.has(finding.line))) {
            flagOnce(file, { code: 'D002', file, message: '這個新檔案裡有從別處挪來的舊違規，還沒登記（跑 npm run dedicatus -- --adopt-moved）', key: `D002:${file}:adopt` });
            continue;
        }
        if (touched.has(file)) {
            selected.push(folded(code, file, rule, `${rule}：另有 ${rest} 條不在新寫的行上（目標分支上已有，或由別處的改動引起）`, 'notice'));
        }
    }
    return selected.map(forOutput);
}

/**
 * hook 依賴的問題裡，算這次引起的：hook 裡有新寫的行；點名的變量出現在新寫的行上的排前面，其餘按行號。最多 limit 條。
 * @param {import('../baseline.mjs').Finding[]} candidates 不在新寫的行上的
 * @param {Set<number>} lines 這個檔案新寫的行
 * @param {Set<string> | undefined} words 新寫的行上出現的詞
 */
function claimHookFindings(candidates, lines, words, limit) {
    const inside = finding => finding.span && [...lines].some(line => line >= finding.span[0] && line <= finding.span[1]);
    const names = finding => (finding.names ?? []).some(name => words?.has(name));
    return candidates
        .filter(inside)
        .sort((a, b) => Number(names(b)) - Number(names(a)) || a.line - b.line)
        .slice(0, limit);
}

/**
 * 每個“檔案 × 規則”實際有多少違規：報出來的加上被批次抑制擋掉的（行內 eslint-disable 擋掉的不算）。
 * @returns {Map<string, Map<string, { count: number, lines: number[] }>>}
 */
export function actualCounts(root, results) {
    const counts = new Map();
    const add = (file, message) => {
        if (!message.ruleId) return;
        if (!counts.has(file)) counts.set(file, new Map());
        const rules = counts.get(file);
        const entry = rules.get(message.ruleId) ?? { count: 0, lines: [] };
        entry.count += 1;
        entry.lines.push(message.line);
        rules.set(message.ruleId, entry);
    };
    for (const result of results) {
        const file = path.relative(root, result.filePath).split(path.sep).join('/');
        for (const message of result.messages) add(file, message);
        for (const message of result.suppressedMessages ?? []) {
            if ((message.suppressions ?? []).some(suppression => suppression.kind === 'file')) add(file, message);
        }
    }
    return counts;
}

/** 抑制檔案裡記多了的“檔案 × 規則”（違規已經修好、或者檔案已經不在了）。 */
export function staleSuppressions(suppressions, counts) {
    const stale = [];
    for (const [file, rules] of Object.entries(suppressions ?? {})) {
        for (const [rule, entry] of Object.entries(rules ?? {})) {
            const actual = counts.get(file)?.get(rule)?.count ?? 0;
            if (Number(entry?.count ?? 0) > actual) stale.push({ file, rule, recorded: Number(entry.count), actual });
        }
    }
    return stale;
}

/**
 * 跑一遍 ESLint，返回原始結果（JSON）。抑制檔案有過期條目時 ESLint 以退出碼 2 結束，但結果照常寫出。
 * targets 是逐個列出的檔案時，配置裡忽略的檔案（生成的、夾具）不報“被忽略了”。
 */
export function lintResults(root, extraArgs = [], targets = LINT_TARGETS) {
    if (targets.length === 0) return [];
    const output = path.join(os.tmpdir(), `dedicatus-eslint-${process.pid}-${Date.now()}.json`);
    const scoped = targets === LINT_TARGETS ? [] : ['--no-warn-ignored'];
    const run = spawnEslint(root, ['--format', 'json', '--output-file', output, ...scoped, ...extraArgs, ...targets], { capture: true });
    if (!fs.existsSync(output)) {
        throw new Error(`ESLint 沒有跑完（退出碼 ${run.status}）：${(run.stderr || run.stdout || '').trim().slice(0, 2000)}`);
    }
    const results = JSON.parse(fs.readFileSync(output, 'utf8'));
    fs.rmSync(output, { force: true });
    return results;
}

export function readSuppressions(root) {
    const file = path.join(root, ESLINT_SUPPRESSIONS_FILE);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

/**
 * @param {string} root
 * @param {{ base?: string | null, written?: Map<string, Set<number>> | null, moved?: Map<string, Set<number>>,
 *   renameMap?: Map<string, string>, newFiles?: Set<string>, touched?: Set<string> }} context
 *   base 是已經解析好的比較基點（resolveBase 的結果），其餘來自同一份 diff；沒有基點時 written 為 null。
 */
export async function runEslint(root, context = {}) {
    const { base = null, files = [], written = null, moved = new Map(), renameMap = new Map(), newFiles = new Set(), touched = new Set() } = context;
    // 有比較基點時只檢查改過的檔案：沒碰過的檔案就算違規變多（別處改了型別），下面也不追究，全倉跑只是白佔記憶體
    const results = lintResults(root, [], base ? scopedLintTargets(files) : LINT_TARGETS);
    const suppressions = readSuppressions(root);
    const counts = actualCounts(root, results);
    const fresh = selectNewFindings(toFindings(root, results), { suppressions, written, moved, renameMap, newFiles, touched, writtenWords: writtenWordsOf(files, written) });

    // 記多了的抑制（修好了沒 prune）：有基點時只追究這次碰過的檔案，沒碰過的是目標分支自己的事。
    const stale = staleSuppressions(suppressions, counts).filter(entry => !base || touched.has(entry.file));
    if (stale.length > 0) {
        const files = [...new Set(stale.map(entry => entry.file))];
        fresh.push({
            code: 'D002',
            file: ESLINT_SUPPRESSIONS_FILE,
            message: `${files.length} 個檔案的抑制記多了（違規已修好），跑 npm run lint:prune：${files.slice(0, 5).join('、')}${files.length > 5 ? ' 等' : ''}`,
            key: `D002:${ESLINT_SUPPRESSIONS_FILE}`,
        });
    }

    if (base) {
        const baseText = showAt(root, base, ESLINT_SUPPRESSIONS_FILE);
        if (baseText === null) {
            fresh.push({
                code: 'D004',
                level: 'warning',
                file: ESLINT_SUPPRESSIONS_FILE,
                message: `比較基點 ${base.slice(0, 9)} 上還沒有 ${ESLINT_SUPPRESSIONS_FILE}：基點可能太舊（本機先 git fetch 再跑，或者用 --base 指定），這次沒查它有沒有變大（D001）`,
                key: `D004:${ESLINT_SUPPRESSIONS_FILE}:stale-base`,
            });
        }
        const movedCounts = new Map();
        for (const file of newFiles) {
            const movedHere = moved.get(file);
            if (!movedHere) continue;
            for (const [rule, entry] of counts.get(file) ?? []) {
                const n = entry.lines.filter(line => movedHere.has(line)).length;
                if (n > 0) movedCounts.set(`${file}\u0000${rule}`, n);
            }
        }
        const { growth } = suppressionGrowthWithTransfers(suppressions, baseText === null ? null : JSON.parse(baseText), renameMap, newFiles, movedCounts);
        for (const entry of growth) {
            fresh.push({
                code: 'D001',
                file: ESLINT_SUPPRESSIONS_FILE,
                message: `抑制計數變大：${entry.file} 的 ${entry.rule} 從 ${entry.before} 到 ${entry.after}（修掉違規而不是登記它）`,
                key: `D001:${entry.file}:${entry.rule}`,
            });
        }
    }
    return { fresh, known: [] };
}

/**
 * 把這次新建的檔案裡現有的違規登記進抑制檔案（拆檔案時搬過去的舊賬），再刪掉這次改過的檔案裡記多了的
 * （舊賬搬走的那些檔案）。CI 會核對只是搬家。
 * @param {string[]} files 新建的檔案
 * @param {string[]} pruneTargets 要清理記多了的條目的檔案（scopedLintTargets 的結果）
 */
export function adoptSuppressions(root, files, pruneTargets = LINT_TARGETS) {
    const lintable = files.filter(isLintTarget);
    if (lintable.length > 0) spawnEslint(root, ['--suppress-all', '--pass-on-unpruned-suppressions', '--no-warn-ignored', ...lintable], { capture: true });
    if (pruneTargets.length > 0) spawnEslint(root, ['--prune-suppressions', ...(pruneTargets === LINT_TARGETS ? [] : ['--no-warn-ignored']), ...pruneTargets], { capture: true });
    return lintable.length;
}
