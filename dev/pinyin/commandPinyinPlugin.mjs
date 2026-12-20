import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'vite';
import { containsCjk, toFullPinyin, toInitials } from './pinyinTerms.mjs';

// 解析器用 Vite 自帶的 parseAst（rolldown 的解析器，直接吃 TS），而不是 typescript 包：
// 儲存庫裡的 typescript 已經是 7.x，經典的 ts.createSourceFile / ts.forEachChild 編譯器 API
// 不在包根了（根入口只剩 version.cjs，AST 挪到 typescript/unstable/*，也沒有 createSourceFile）。
// 外掛本來就跑在 Vite 裡，用它自己的解析器等於零新依賴。

// dev/pinyin/commandPinyinPlugin.mjs
// 建置期生成命令面板檢索用的拼音字典，以 Vite 虛擬模組形式提供，不簽入儲存庫。
//
// 為什麼是「短語 -> 拼音」的扁平字典，而不是「命令 id -> 拼音」的索引：
// 關鍵詞經由八種不同的工廠位置引數傳進命令物件（createSettingsCommand 的第 4 個引數、
// createVisualizerCommand 的第 4 個引數、內聯物件字面量……），建置期靠靜態分析把字串歸屬到
// 具體命令並不可靠；而要拿到歸屬就得執行 registry，那會把 React、lucide、整張模組圖都拖進
// 建置指令碼。改成按短語查表後，歸屬交給執行時的索引建置器——它本來就握著命令物件——
// 這個外掛只需要做純靜態掃描。
//
// 語言庫只在 devDependencies 裡，執行時零字典體積。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');

export const VIRTUAL_MODULE_ID = 'virtual:folia-command-pinyin';
const RESOLVED_VIRTUAL_MODULE_ID = `\0${VIRTUAL_MODULE_ID}`;

const ZH_LOCALE_PATH = path.join(ROOT, 'src/i18n/locales/zh-TW.ts');
const COMMANDS_DIR = path.join(ROOT, 'src/components/command-palette/commands');
const COMMAND_FACTORIES_PATH = path.join(ROOT, 'src/components/command-palette/commandFactories.ts');
const LIBRARY_SUITES_DIR = path.join(ROOT, 'src/library/suites');
/** library suite 的外觀動作（manifest 的 chromeActions）只能宣告在這兩種檔案裡，關鍵詞才會生成拼音。 */
const SUITE_CHROME_FILE_NAMES = ['entry.ts', 'chromeActions.ts'];
const VISUALIZER_DIR = path.join(ROOT, 'src/components/visualizer');
const MODE_ENTRY_FILE = 'entry.tsx';

const parse = (filePath) => parseAst(fs.readFileSync(filePath, 'utf8'), { lang: filePath.endsWith('.tsx') ? 'tsx' : 'ts' });

/** 泛型 ESTree 遍歷：任何帶 type 的物件都當節點，陣列逐個下鑽。 */
const walk = (node, visit) => {
    if (!node || typeof node !== 'object') {
        return;
    }
    if (Array.isArray(node)) {
        node.forEach(child => walk(child, visit));
        return;
    }
    if (typeof node.type !== 'string') {
        return;
    }
    visit(node);
    for (const key of Object.keys(node)) {
        if (key === 'type' || key === 'loc' || key === 'range' || key === 'parent') {
            continue;
        }
        walk(node[key], visit);
    }
};

const propertyKeyName = (property) => {
    if (property?.type !== 'Property') {
        return null;
    }
    const key = property.key;
    if (key?.type === 'Literal' && typeof key.value === 'string') {
        return key.value;
    }
    if (key?.type === 'Identifier' && !property.computed) {
        return key.name;
    }
    return null;
};

/** 在一個物件字面量裡按名字找屬性值，找不到返回 null。 */
const findProperty = (objectExpression, name) => {
    if (objectExpression?.type !== 'ObjectExpression') {
        return null;
    }
    for (const property of objectExpression.properties) {
        if (propertyKeyName(property) === name) {
            return property.value;
        }
    }
    return null;
};

/** 找到 default export 的物件字面量；locale 檔案整份就是一個大物件。 */
const findExportedObject = (program) => {
    for (const statement of program.body) {
        if (statement.type === 'ExportDefaultDeclaration' && statement.declaration?.type === 'ObjectExpression') {
            return statement.declaration;
        }
    }
    // `const zhCN = { ... }; export default zhCN;` 這種寫法：取第一個夠大的物件字面量。
    let found = null;
    walk(program, (node) => {
        if (!found && node.type === 'ObjectExpression' && node.properties.length > 5) {
            found = node;
        }
    });
    return found;
};

/** 收集一棵子樹裡所有含 CJK 的字串字面量。 */
const collectCjkStrings = (node, sink) => {
    walk(node, (current) => {
        if (current.type === 'Literal' && typeof current.value === 'string' && containsCjk(current.value)) {
            sink.add(current.value);
            return;
        }
        if (current.type === 'TemplateLiteral' && current.expressions.length === 0) {
            const raw = current.quasis.map(quasi => quasi.value.cooked ?? '').join('');
            if (containsCjk(raw)) {
                sink.add(raw);
            }
        }
    });
};

/**
 * zh-CN 的 commandPalette.commands 區塊。整份 locale 有兩千多行中文，全收會讓字典膨脹十幾倍
 * 卻對命令檢索毫無用處，所以精確走到這一個節點再收。
 */
const collectLocaleCommandPhrases = (sink) => {
    const sourceFile = parse(ZH_LOCALE_PATH);
    const root = findExportedObject(sourceFile);
    const commands = findProperty(findProperty(root, 'commandPalette'), 'commands');
    if (!commands) {
        throw new Error(
            '[folia-command-pinyin] 在 src/i18n/locales/zh-TW.ts 里找不到 commandPalette.commands。'
            + '文案结构变了就得同步改这里，否则命令的中文和拼音会静默搜不到。',
        );
    }
    collectCjkStrings(commands, sink);
};

/**
 * 命令定義檔案裡的 CJK 字面量，也就是手寫的中文同義詞。
 * 不區分它屬於哪條命令——字典按短語查，多收幾個無害。
 */
const collectCommandSynonymPhrases = (sink) => {
    const files = fs.readdirSync(COMMANDS_DIR)
        .filter(name => name.endsWith('.ts'))
        .map(name => path.join(COMMANDS_DIR, name));
    files.push(COMMAND_FACTORIES_PATH);
    files.forEach(filePath => collectCjkStrings(parse(filePath), sink));
};

/**
 * library suite 的外觀動作（B2）：命令由命令面板在啟動時按各 suite manifest 的 chromeActions 生成，
 * 手寫的中文關鍵詞就在 `src/library/suites/<id>/entry.ts` 或同目錄的 `chromeActions.ts` 裡。
 * 只掃這兩種檔案（不掃整個 suite：元件裡的中文字面量與命令檢索無關）。
 */
const listSuiteChromeFiles = () => {
    if (!fs.existsSync(LIBRARY_SUITES_DIR)) {
        return [];
    }
    return fs.readdirSync(LIBRARY_SUITES_DIR, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .flatMap(entry => SUITE_CHROME_FILE_NAMES.map(name => path.join(LIBRARY_SUITES_DIR, entry.name, name)))
        .filter(filePath => fs.existsSync(filePath));
};

const collectSuiteChromePhrases = (sink) => {
    listSuiteChromeFiles().forEach(filePath => collectCjkStrings(parse(filePath), sink));
};

/** 歌詞動畫模式和背景的入口檔案：visualizer/<mode>/entry.tsx 與 visualizer/backgrounds/<mode>/entry.tsx。 */
const isModeEntryPath = (filePath) => {
    const modeDir = path.dirname(filePath);
    const parentDir = path.dirname(modeDir);
    return path.basename(filePath) === MODE_ENTRY_FILE
        && (parentDir === VISUALIZER_DIR || parentDir === path.join(VISUALIZER_DIR, 'backgrounds'));
};

const listModeEntryPaths = () => [VISUALIZER_DIR, path.join(VISUALIZER_DIR, 'backgrounds')].flatMap(dir => (
    fs.readdirSync(dir, { withFileTypes: true })
        .filter(item => item.isDirectory())
        .map(item => path.join(dir, item.name, MODE_ENTRY_FILE))
        .filter(entryPath => fs.existsSync(entryPath))
));

/**
 * 切換到某個歌詞動畫模式或背景的那條命令，文案寫在該模式自己的 entry.tsx 的 command 裡
 * （commands/visualizerCommands.ts 按 registry 生成命令），所以同義詞也得到那裡去收。
 * 只收 command 這個屬性下面的字面量：入口檔案裡還有顯示名之類的中文，和命令檢索無關。
 */
const collectModeEntryCommandPhrases = (sink) => {
    listModeEntryPaths().forEach((entryPath) => {
        walk(parse(entryPath), (node) => {
            if (propertyKeyName(node) === 'command') {
                collectCjkStrings(node.value, sink);
            }
        });
    });
};

export const collectPhrases = () => {
    const phrases = new Set();
    collectLocaleCommandPhrases(phrases);
    collectCommandSynonymPhrases(phrases);
    collectSuiteChromePhrases(phrases);
    collectModeEntryCommandPhrases(phrases);
    return phrases;
};

/**
 * 確定性輸出：key 排序、固定縮排。產物雖然不進 git，但確定性讓 dev 下的 HMR 失效不會因為
 * 順序抖動而產生假變更，也讓「同一份原始碼生成同一份字典」可被測試斷言。
 */
export const renderDictionary = () => {
    const phrases = [...collectPhrases()].sort();
    const lines = phrases.map((phrase) => {
        const full = toFullPinyin(phrase);
        const initials = toInitials(phrase);
        return `    ${JSON.stringify(phrase)}: { full: ${JSON.stringify(full)}, initials: ${JSON.stringify(initials)} },`;
    });

    return [
        '// 由 dev/pinyin/commandPinyinPlugin.mjs 在构建期生成，不签入仓库，不要手改。',
        '// 来源：src/i18n/locales/zh-TW.ts 的 commandPalette.commands，以及',
        '//       src/components/command-palette/commands/*.ts 和各模式 entry.tsx 的 command 裡手寫的中文同義詞，',
        '//       src/library/suites/*/{entry,chromeActions}.ts 里外观动作的中文关键词。',
        '',
        '/** @type {Record<string, { full: string; initials: string }>} */',
        'export const PINYIN_BY_PHRASE = {',
        ...lines,
        '};',
        '',
        `export const PINYIN_PHRASE_COUNT = ${phrases.length};`,
        '',
    ].join('\n');
};

/** 原始檔變了就讓虛擬模組失效——否則 dev 下改了中文文案，拼音還是舊的。 */
const WATCHED_PATHS = [ZH_LOCALE_PATH, COMMANDS_DIR, COMMAND_FACTORIES_PATH];

/** `src/library/suites/<id>/entry.ts` 或 `chromeActions.ts`（新增的 suite 也算，所以按形狀判斷而不是按清單）。 */
const isSuiteChromePath = (changedPath) => (
    path.dirname(path.dirname(changedPath)) === LIBRARY_SUITES_DIR
    && SUITE_CHROME_FILE_NAMES.includes(path.basename(changedPath))
);

// 模式目錄裡只認入口檔案：整個 visualizer 目錄都算進來的話，改任何一個 renderer 都會整頁重新整理。
const isWatchedPath = (changedPath) => isSuiteChromePath(changedPath) || isModeEntryPath(changedPath) || WATCHED_PATHS.some(watched => (
    changedPath === watched || changedPath.startsWith(`${watched}${path.sep}`)
));

export const commandPinyinPlugin = () => ({
    name: 'folia-command-pinyin',
    enforce: 'pre',
    resolveId(id) {
        return id === VIRTUAL_MODULE_ID ? RESOLVED_VIRTUAL_MODULE_ID : null;
    },
    load(id) {
        return id === RESOLVED_VIRTUAL_MODULE_ID ? renderDictionary() : null;
    },
    configureServer(server) {
        WATCHED_PATHS.forEach(watched => server.watcher.add(watched));
        const invalidate = (changedPath) => {
            if (!isWatchedPath(changedPath)) {
                return;
            }
            const virtualModule = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_MODULE_ID);
            if (virtualModule) {
                server.moduleGraph.invalidateModule(virtualModule);
                server.ws.send({ type: 'full-reload' });
            }
        };
        server.watcher.on('change', invalidate);
        server.watcher.on('add', invalidate);
        server.watcher.on('unlink', invalidate);
    },
});

export default commandPinyinPlugin;
