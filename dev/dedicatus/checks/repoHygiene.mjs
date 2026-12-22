import fs from 'node:fs';
import path from 'node:path';
import { FORMAL_MODELS, FORMAL_MODEL_DIR, FORMAL_MODEL_SUFFIX } from '../formalModels.mjs';
import { DOC_REFERENCE_EXEMPTIONS, RULE_DOCS, SKILL_INDEX, SKILLS_DIR } from '../ruleDocs.mjs';
import { TEST_FILE_READS, TEST_READ_KINDS } from '../testFileReads.mjs';
// dev/dedicatus/checks/repoHygiene.mjs
// 7xx：測試、形式化模型和給代理看的規則文件自己的規矩。都只讀工作區裡的檔案，不看模組圖，也不進基線：
// 登記表就是例外的唯一入口，改登記表的 diff 審查時看得見。
//   D701 單測讀檔案要登記讀的是什麼（資料 / 拿來執行 / 契約），不許讀原始碼文本去斷言“程式碼是這樣寫的”；
//   D702 登記要有形式化模型的模組，模型檔案在、而且真的引了那個模組；test/formal 下的模型都登記了；
//   D703 規則文件（docs/repository-layout.md、skills、Dedicatus README）裡提到的儲存庫路徑和 npm 指令碼都還在；
//   D704 docs/repository-layout.md 的 skill 索引和 skills/ 目錄一一對應，frontmatter 的 name 等於目錄名。

const read = (root, file) => {
    try {
        return fs.readFileSync(path.join(root, file), 'utf8');
    } catch {
        return null;
    }
};
const exists = (root, file) => fs.existsSync(path.join(root, file));

/** 遞迴列出目錄下的檔案（儲存庫相對路徑，正斜槓）。目錄不存在時是空的。 */
function listFiles(root, dir) {
    const out = [];
    const walk = (relative) => {
        let entries;
        try {
            entries = fs.readdirSync(path.join(root, relative), { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            const child = `${relative}/${entry.name}`;
            if (entry.isDirectory()) walk(child);
            else out.push(child);
        }
    };
    walk(dir.replace(/\/$/, ''));
    return out.sort();
}

/** 測試檔案裡讀檔案內容的寫法。只認呼叫，不認 import 行（很多測試 import 了 fs 只為建臨時目錄）。 */
const FILE_READ = /\b(readFileSync|readFile|createReadStream)\s*\(|\?raw['"]/;

/** D701 */
export function checkTestFileReads(root, registry = TEST_FILE_READS) {
    const findings = [];
    const registered = new Map(registry.map(entry => [entry.file, entry]));
    const reading = new Set();
    for (const file of listFiles(root, 'test/unit')) {
        if (!/\.(ts|tsx|mjs|cjs)$/.test(file)) continue;
        const text = read(root, file);
        if (text === null || !FILE_READ.test(text)) continue;
        reading.add(file);
        const entry = registered.get(file);
        if (!entry) {
            findings.push({
                code: 'D701',
                file,
                message: '這個單測讀了檔案但沒登記：測行為就執行程式碼、不要讀原始碼文本做斷言；讀的是資料（清單、語言表、夾具、生成物）或拿來執行的，登記在 dev/dedicatus/testFileReads.mjs 並寫明讀的是什麼',
                key: `D701:${file}`,
            });
        } else if (!TEST_READ_KINDS.includes(entry.kind) || !entry.reads?.trim()) {
            findings.push({ code: 'D701', file: 'dev/dedicatus/testFileReads.mjs', message: `${file} 的登記不完整：kind 只能是 ${TEST_READ_KINDS.join(' / ')}，reads 寫明讀的是什麼`, key: `D701:${file}:entry` });
        }
    }
    for (const file of registered.keys()) {
        if (!reading.has(file)) {
            findings.push({ code: 'D701', file: 'dev/dedicatus/testFileReads.mjs', message: `登記的 ${file} 已經不讀檔案（或不存在）了，刪掉這一條`, key: `D701:${file}:stale` });
        }
    }
    return findings;
}

/** D702 */
export function checkFormalModels(root, registry = FORMAL_MODELS) {
    const findings = [];
    const table = 'dev/dedicatus/formalModels.mjs';
    const models = new Set();
    for (const { module, model, invariants } of registry) {
        models.add(model);
        if (!exists(root, module)) {
            findings.push({ code: 'D702', file: table, message: `登記的模組 ${module} 不存在了：挪了就改路徑，刪了就連模型一起刪`, key: `D702:${module}:module` });
            continue;
        }
        const text = read(root, model);
        if (text === null) {
            findings.push({ code: 'D702', file: table, message: `${module} 登記的模型 ${model} 不存在`, key: `D702:${module}:model` });
            continue;
        }
        if (!model.startsWith(FORMAL_MODEL_DIR) || !model.endsWith(FORMAL_MODEL_SUFFIX)) {
            findings.push({ code: 'D702', file: table, message: `模型 ${model} 要放在 ${FORMAL_MODEL_DIR} 下、以 ${FORMAL_MODEL_SUFFIX} 結尾，否則單測不會跑它`, key: `D702:${module}:place` });
        }
        // 模型要檢查真的程式碼：檔案裡得出現被檢查模組的路徑（去掉副檔名的末兩段，import 和 vi.mock 都這樣寫）。
        const stem = module.replace(/\.[^./]+$/, '').split('/').slice(-2).join('/');
        if (!text.includes(stem) || !/\bexplore\s*[<(]/.test(text)) {
            findings.push({ code: 'D702', file: model, message: `這個模型沒有用 explore() 檢查 ${module}（文件里找不到 ${stem}）`, key: `D702:${module}:unused` });
        }
        if (!invariants?.trim()) {
            findings.push({ code: 'D702', file: table, message: `${module} 的登記沒寫模型保證了什麼（invariants）`, key: `D702:${module}:invariants` });
        }
    }
    for (const file of listFiles(root, FORMAL_MODEL_DIR)) {
        if (file.endsWith(FORMAL_MODEL_SUFFIX) && !models.has(file)) {
            findings.push({ code: 'D702', file, message: `這個模型沒登記在 ${table}`, key: `D702:${file}:unregistered` });
        }
    }
    return findings;
}

/** 文件裡看起來像儲存庫路徑的寫法：反引號裡、以儲存庫頂層目錄或根檔案開頭。 */
const TOP_LEVEL = ['src', 'electron', 'dev', 'test', 'docs', 'sources', 'packages', 'skills', 'shared', 'mods', 'api-ts', 'api', 'worker', 'packaging', 'deploy', 'build', 'sync-server', '.github'];
const PATH_LIKE = new RegExp(`^(${TOP_LEVEL.map(name => name.replace('.', '\\.')).join('|')})/[\\w./@-]+$`);
/** 佔位或通配：不是一個具體的路徑，不查。 */
const PLACEHOLDER = /[*<>{}…]|\.\.\./;
/** 裝出來的依賴目錄：在不在看這臺機器裝沒裝，不進 git，查了本機和 CI 結論會不一樣。 */
const INSTALLED = /(^|\/)node_modules(\/|$)/;

/** 一份文件裡所有要核對的引用：`路徑`（可帶 :行號）和 `npm run 指令碼`。 */
export function docReferences(text) {
    const references = [];
    const lines = text.split('\n');
    lines.forEach((line, index) => {
        for (const match of line.matchAll(/`([^`]+)`/g)) {
            const raw = match[1].trim();
            const script = /^npm run ([\w:.-]+)/.exec(raw);
            if (script) {
                // `npm run coven:*`、`npm run lint:fix -- <路徑>` 的指令碼名後面緊跟通配的不是一個具體指令碼。
                if (/^[*<]/.test(raw.slice(script[0].length))) continue;
                references.push({ kind: 'script', value: script[1], line: index + 1 });
                continue;
            }
            if (PLACEHOLDER.test(raw)) continue;
            const candidate = raw.replace(/:\d+(-\d+)?$/, '').replace(/\/$/, '');
            if (INSTALLED.test(candidate)) continue;
            if (PATH_LIKE.test(candidate)) references.push({ kind: 'path', value: candidate, line: index + 1 });
        }
    });
    return references;
}

/** D703 */
export function checkDocReferences(root, docs = ruleDocFiles(root), exemptions = DOC_REFERENCE_EXEMPTIONS) {
    const findings = [];
    const scripts = JSON.parse(read(root, 'package.json') ?? '{}').scripts ?? {};
    const exempt = new Set(exemptions.map(entry => `${entry.doc}\u0000${entry.reference}`));
    const used = new Set();
    for (const doc of docs) {
        const text = read(root, doc);
        if (text === null) continue;
        for (const reference of docReferences(text)) {
            const ok = reference.kind === 'script' ? Object.hasOwn(scripts, reference.value) : exists(root, reference.value);
            if (ok) continue;
            const exemptKey = `${doc}\u0000${reference.value}`;
            if (exempt.has(exemptKey)) {
                used.add(exemptKey);
                continue;
            }
            findings.push({
                code: 'D703',
                file: doc,
                line: reference.line,
                message: reference.kind === 'script'
                    ? `提到的 npm run ${reference.value} 不在 package.json 里`
                    : `提到的 ${reference.value} 不存在：改成現在的路徑，或者刪掉這句`,
                key: `D703:${doc}:${reference.value}`,
            });
        }
    }
    for (const entry of exemptions) {
        if (!used.has(`${entry.doc}\u0000${entry.reference}`)) {
            findings.push({ code: 'D703', file: 'dev/dedicatus/ruleDocs.mjs', message: `例外 ${entry.doc} → ${entry.reference} 已經用不上了，刪掉`, key: `D703:${entry.doc}:${entry.reference}:stale` });
        }
    }
    return findings;
}

/** 規則文件：登記的幾份，加上每個 skill 的 SKILL.md。 */
export function ruleDocFiles(root) {
    const skills = listFiles(root, SKILLS_DIR).filter(file => file.endsWith('/SKILL.md'));
    return [...RULE_DOCS, ...skills].filter((file, index, all) => all.indexOf(file) === index);
}

/** D704 */
export function checkSkillIndex(root) {
    const findings = [];
    const index = read(root, SKILL_INDEX);
    const marker = '## 維護工具索引';
    const offset = index?.indexOf(marker) ?? -1;
    if (offset < 0) return [{ code: 'D704', file: SKILL_INDEX, message: '缺少維護工具索引', key: 'D704:index:missing' }];
    const section = index.slice(offset + marker.length).split(/^## /m)[0];
    const listed = new Set([...section.matchAll(/^- \[`([\w-]+)`\]\(\.\.\/skills\/\1\/SKILL\.md\)\s*$/gm)].map(match => match[1]));
    const present = new Set();
    for (const file of listFiles(root, SKILLS_DIR)) {
        const match = /^skills\/([^/]+)\/SKILL\.md$/.exec(file);
        if (!match) continue;
        const [, dir] = match;
        present.add(dir);
        const text = read(root, file) ?? '';
        const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
        const name = /^name:\s*(.+)$/m.exec(frontmatter)?.[1].trim();
        if (name !== dir) findings.push({ code: 'D704', file, message: `frontmatter 的 name（${name ?? '沒有'}）要等於目錄名 ${dir}`, key: `D704:${dir}:name` });
        if (!/^description:\s*\S/m.test(frontmatter)) findings.push({ code: 'D704', file, message: 'frontmatter 缺 description：代理靠它决定要不要读这个 skill', key: `D704:${dir}:description` });
        if (!listed.has(dir)) findings.push({ code: 'D704', file: SKILL_INDEX, message: `skills/${dir} 沒列在“維護工具索引”里`, key: `D704:${dir}:unlisted` });
    }
    for (const name of listed) {
        if (!present.has(name)) findings.push({ code: 'D704', file: SKILL_INDEX, message: `索引里的 skill ${name} 沒有 skills/${name}/SKILL.md`, key: `D704:${name}:missing` });
    }
    return findings;
}

/** 7xx 的全部檢查。 */
export const checkRepoHygiene = root => [
    ...checkTestFileReads(root),
    ...checkFormalModels(root),
    ...checkDocReferences(root),
    ...checkSkillIndex(root),
];
