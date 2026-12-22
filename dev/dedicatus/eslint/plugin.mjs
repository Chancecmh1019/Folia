import path from 'node:path';
import { FORBIDDEN_ICON_LIBRARIES } from '../codes.mjs';
// dev/dedicatus/eslint/plugin.mjs
// Dedicatus 的專案約定規則（ESLint 本地外掛，零依賴）。訊息以程式碼開頭，格式化時按訊息裡的程式碼歸類。
// - no-icon-libraries（D412）：圖示只用 lucide-react；
// - log-module-prefix（D413）：console 的第一個引數是字面量時以 `[模組名]` 開頭；
// - log-error-object（D414）：catch 到的錯誤整個交給 console，不要只交 `.message`（會丟呼叫棧）；
// - credential-write-sites（D604）：賬號憑據只在 dev/dedicatus/credentialWriters.mjs 登記過的函數里寫；
// - restricted-apis（D112、D124、D131、D312、D445–D447、D508、D605–D609、D612、D614）：某些 API 只在 dev/dedicatus/restrictedApis.mjs 登記過的地方用；
// - registered-sites（D120、D121、D310、D442、D514）：某些寫法只在 dev/dedicatus/registeredSites.mjs 登記過的函數里出現；
// - preload-window-isolation（D605）：帶 preload 的視窗建好後要過 isolateFirstPartyWindow；
// - window-rebuild-handoff（D610）、stale-after-await（D311）、error-text-in-ui（D444）、hot-callback-state（D440）、
//   effect-cleanup（D441）、ui-literal-text（D443）：各自的說明見規則定義處。

/** 本檔案在儲存庫裡的相對路徑（正斜槓）。 */
const repoPath = context => path.relative(context.cwd, context.filename).split(path.sep).join('/');

const CONSOLE_METHODS = new Set(['log', 'info', 'warn', 'error', 'debug']);

/** 名單按字首匹配：`@tabler/icons` 同時擋住 `@tabler/icons-react`。 */
const isForbiddenIcon = source => typeof source === 'string' && FORBIDDEN_ICON_LIBRARIES.some(prefix => source.startsWith(prefix));

/** `console.xxx(...)` 的呼叫；不是返回 null。 */
const consoleMethodOf = node => {
    const callee = node.callee;
    if (callee?.type !== 'MemberExpression' || callee.computed) return null;
    if (callee.object?.type !== 'Identifier' || callee.object.name !== 'console') return null;
    const name = callee.property?.name;
    return CONSOLE_METHODS.has(name) ? name : null;
};

/** 字面量或模板字串的開頭文字；不是這兩種返回 null。 */
const leadingText = node => {
    if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
    if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.cooked ?? '';
    return null;
};

const noIconLibraries = {
    meta: {
        type: 'problem',
        docs: { description: '圖示只用 lucide-react（D412）' },
        schema: [],
        messages: { forbidden: 'D412：圖示只用 lucide-react，不要從 {{source}} 引入。' },
    },
    create(context) {
        const check = (node, source) => {
            if (isForbiddenIcon(source)) context.report({ node, messageId: 'forbidden', data: { source } });
        };
        return {
            ImportDeclaration: node => check(node, node.source.value),
            ExportNamedDeclaration: node => node.source && check(node, node.source.value),
            ExportAllDeclaration: node => check(node, node.source.value),
            ImportExpression: node => check(node, node.source?.value),
            CallExpression(node) {
                if (node.callee.type === 'Identifier' && node.callee.name === 'require') check(node, node.arguments[0]?.value);
            },
        };
    },
};

const logModulePrefix = {
    meta: {
        type: 'suggestion',
        docs: { description: '日誌行首寫 [模組名]（D413）' },
        schema: [],
        messages: { missing: 'D413：日誌行首寫 [模組名]，例如 console.{{method}}(\'[Playback] ...\')。' },
    },
    create(context) {
        return {
            CallExpression(node) {
                const method = consoleMethodOf(node);
                if (!method || node.arguments.length === 0) return;
                const text = leadingText(node.arguments[0]);
                // GitHub Actions 的工作流命令（::error ...）必須頂格，不算日誌。
                if (text === null || text.startsWith('::')) return;
                if (/^\[[^\]\s][^\]]*\]/.test(text)) return;
                context.report({ node: node.arguments[0], messageId: 'missing', data: { method } });
            },
        };
    },
};

const logErrorObject = {
    meta: {
        type: 'suggestion',
        docs: { description: '把錯誤本身交給 console，不要只交 .message（D414）' },
        schema: [],
        messages: { messageOnly: 'D414：把錯誤 {{name}} 整個交給 console，只交 {{name}}.message 會丟掉呼叫棧。' },
    },
    create(context) {
        const caught = [];
        return {
            CatchClause(node) {
                caught.push(node.param?.type === 'Identifier' ? node.param.name : null);
            },
            'CatchClause:exit'() {
                caught.pop();
            },
            CallExpression(node) {
                if (caught.length === 0 || !consoleMethodOf(node)) return;
                const names = new Set(caught.filter(Boolean));
                for (const arg of node.arguments) {
                    const target = arg.type === 'TemplateLiteral' ? arg.expressions : [arg];
                    for (const expression of target) {
                        if (expression.type === 'MemberExpression' && !expression.computed
                            && expression.object.type === 'Identifier' && names.has(expression.object.name)
                            && expression.property.name === 'message') {
                            context.report({ node: expression, messageId: 'messageOnly', data: { name: expression.object.name } });
                        }
                    }
                }
            },
        };
    },
};

/**
 * 一個節點所在的、有名字的函式：`function f`、`const f = () => …`、`{ f() {} }`、`{ f: () => … }`、`obj.f = …`、類欄位 `f = () => …`。
 * 匿名回撥（forEach 裡的箭頭函式）往外找，算進外層有名字的函式；不在任何函數里是 `(module)`。
 */
const enclosingFunctionName = (sourceCode, node) => {
    const ancestors = sourceCode.getAncestors(node);
    for (let i = ancestors.length - 1; i >= 0; i--) {
        const current = ancestors[i];
        if (!/Function/.test(current.type)) continue;
        if (current.id?.name) return current.id.name;
        const parent = ancestors[i - 1];
        if (parent?.type === 'VariableDeclarator' && parent.id.type === 'Identifier') return parent.id.name;
        // `const playSong = useCallback(async () => …)`：算 playSong，不算外面整個 hook
        const grandparent = ancestors[i - 2];
        if (parent?.type === 'CallExpression' && parent.arguments[0] === current
            && ['useCallback', 'useMemo'].includes(parent.callee.type === 'MemberExpression' ? parent.callee.property.name : parent.callee.name)
            && grandparent?.type === 'VariableDeclarator' && grandparent.id.type === 'Identifier') return grandparent.id.name;
        if (['Property', 'MethodDefinition', 'PropertyDefinition'].includes(parent?.type) && !parent.computed && parent.key.type === 'Identifier') return parent.key.name;
        if (parent?.type === 'AssignmentExpression' && parent.left.type === 'MemberExpression' && !parent.left.computed) return parent.left.property.name;
    }
    return '(module)';
};

/** 編譯期就能確定的字串：字面量，或者沒有插值的模板字串。 */
const literalString = node => {
    if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
    if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? null;
    return null;
};

/** 物件字面量裡寫到的鍵；有展開或計算出來的鍵時多算一個 `*`。 */
const objectLiteralKeys = (node, isSameObject = () => false) => {
    if (node?.type !== 'ObjectExpression') return ['*'];
    return node.properties.flatMap(property => {
        // 展開會話物件自己（`{ ...cookies, token }`）不帶進新鍵
        if (property.type === 'SpreadElement') return isSameObject(property.argument) ? [] : ['*'];
        if (property.type !== 'Property') return ['*'];
        if (!property.computed && property.key.type === 'Identifier') return [property.key.name];
        return [literalString(property.key) ?? '*'];
    });
};

const credentialWriteSites = {
    meta: {
        type: 'problem',
        docs: { description: '賬號憑據只在登記過的入口寫（D604）' },
        schema: [{
            type: 'object',
            properties: {
                keys: { type: 'array', items: { type: 'string' } },
                calls: { type: 'array', items: { type: 'string' } },
                // 檔案 → 會話物件的名字 / 返回它的函式名：只在登記的檔案裡認，別處同名的變數和會話無關
                objects: { type: 'object' },
                objectFactories: { type: 'object' },
                storageKeyCalls: { type: 'array', items: { type: 'string' } },
                // 返回同步頁面儲存的呼叫（folium.sources.pageStore(id)）：它的 `.set(鍵, 值)` 也是寫會話值
                pageStoreCalls: { type: 'array', items: { type: 'string' } },
                writers: { type: 'object' },
            },
            additionalProperties: false,
        }],
        messages: {
            unregistered: 'D604：賬號憑據（{{key}}）只能在登記過的入口寫，{{fn}} 不能寫它。確實要在這裡寫的話，在 dev/dedicatus/credentialWriters.mjs 登記並說明為什麼只會寫入確認的登入。',
        },
    },
    create(context) {
        const { keys = [], calls = [], objects = {}, objectFactories = {}, storageKeyCalls = [], pageStoreCalls = [], writers = {} } = context.options[0] ?? {};
        const credentialKeys = new Set(keys.map(key => key.toLowerCase()));
        const relative = repoPath(context);
        const allowed = writers[relative] ?? {};
        // 寫憑據的函式和會話物件可能被改名：`import { writeProviderSessionValue as w }`、`const jar = ensureCookies()`。
        const callNames = new Set(calls);
        const objectNames = new Set(objects[relative] ?? []);
        const factories = objectFactories[relative] ?? [];

        const check = (node, key) => {
            if (key !== '*' && !credentialKeys.has(key.toLowerCase())) return;
            const fn = enclosingFunctionName(context.sourceCode, node);
            const keysHere = (allowed[fn] ?? []).map(item => item.toLowerCase());
            // `*` 只放行執行時才知道的鍵（`obj[key] = …`）：登記了 `*` 的函式照樣不能直接寫 token、userid。
            if (keysHere.includes(key.toLowerCase())) return;
            context.report({ node, messageId: 'unregistered', data: { key: key === '*' ? '執行時才知道的鍵' : key, fn } });
        };

        const calleeName = callee => (callee.type === 'Identifier' ? callee.name
            : callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : null);
        /** 是不是會話物件：登記的名字、它的別名，或者直接是 `ensureCookies()` 的返回值。 */
        const isCredentialObject = node => (node.type === 'Identifier' && objectNames.has(node.name))
            || (node.type === 'CallExpression' && factories.includes(calleeName(node.callee) ?? ''));
        // 同步頁面儲存：`folium.sources.pageStore(id)` 的返回值，和存著它的變數（`const store = …pageStore(id)`）。
        const pageStoreNames = new Set();
        const isPageStore = node => (node.type === 'Identifier' && pageStoreNames.has(node.name))
            || (node.type === 'CallExpression' && pageStoreCalls.includes(calleeName(node.callee) ?? ''));

        return {
            ImportSpecifier(node) {
                const imported = node.imported.type === 'Identifier' ? node.imported.name : node.imported.value;
                if (calls.includes(imported)) callNames.add(node.local.name);
            },
            VariableDeclarator(node) {
                if (node.id.type === 'Identifier' && node.init && isCredentialObject(node.init)) objectNames.add(node.id.name);
                if (node.id.type === 'Identifier' && node.init && isPageStore(node.init)) pageStoreNames.add(node.id.name);
            },
            CallExpression(node) {
                const name = calleeName(node.callee);
                if (!name) return;
                if (callNames.has(name)) {
                    check(node, literalString(node.arguments[1]) ?? '*');
                    return;
                }
                // 音源模組的會話值：`folium.sources.pageStore(id).set(鍵, 值)`、`store.set(鍵, 值)`（Folium 2.0 S5）
                if (name === 'set' && node.callee.type === 'MemberExpression' && isPageStore(node.callee.object)) {
                    check(node, literalString(node.arguments[0]) ?? '*');
                    return;
                }
                // `localStorage.setItem(getProviderSessionKey(平臺, 鍵), 值)`：繞過 writeProviderSessionValue 直接寫
                const target = node.arguments[0];
                if (name === 'setItem' && target?.type === 'CallExpression' && storageKeyCalls.includes(calleeName(target.callee) ?? '')) {
                    check(node, literalString(target.arguments[1]) ?? '*');
                    return;
                }
                // `Object.assign(會話物件, { token, … })`
                if (name === 'assign' && node.callee.type === 'MemberExpression' && node.callee.object.type === 'Identifier'
                    && node.callee.object.name === 'Object' && target && isCredentialObject(target)) {
                    for (const source of node.arguments.slice(1)) for (const key of objectLiteralKeys(source)) check(node, key);
                }
            },
            AssignmentExpression(node) {
                const target = node.left;
                // 整個換掉會話物件：`cookies = { ...cookies, token }`、`jar = ensureCookies()`（後者只是取別名）
                if (target.type === 'Identifier' && objectNames.has(target.name)) {
                    if (isCredentialObject(node.right)) return;
                    for (const key of objectLiteralKeys(node.right, isCredentialObject)) check(node, key);
                    return;
                }
                if (target.type === 'Identifier' && isCredentialObject(node.right)) {
                    objectNames.add(target.name);
                    return;
                }
                if (target.type !== 'MemberExpression' || !isCredentialObject(target.object)) return;
                const key = !target.computed && target.property.type === 'Identifier' ? target.property.name : literalString(target.property) ?? '*';
                check(node, key);
            },
        };
    },
};

/** 極簡的路徑 glob：`**` 跨目錄，`*` 不跨目錄。 */
export const globToRegExp = glob => {
    let out = '';
    for (let i = 0; i < glob.length; i++) {
        const char = glob[i];
        if (char === '*' && glob[i + 1] === '*') {
            const crossesDirectory = glob[i + 2] === '/';
            out += crossesDirectory ? '(?:.*/)?' : '.*';
            i += crossesDirectory ? 2 : 1;
        } else if (char === '*') {
            out += '[^/]*';
        } else {
            out += /[.+?^${}()|[\]\\]/.test(char) ? `\\${char}` : char;
        }
    }
    return new RegExp(`^${out}$`);
};

const matchesAny = (file, globs) => globs.some(glob => globToRegExp(glob).test(file));

const restrictedApis = {
    meta: {
        type: 'problem',
        docs: { description: '某些 API 只能在登記過的地方用（dev/dedicatus/restrictedApis.mjs）' },
        schema: [{ type: 'object', properties: { entries: { type: 'array' } }, additionalProperties: false }],
        messages: { restricted: '{{code}}：{{message}}' },
    },
    create(context) {
        const file = repoPath(context);
        const visitors = {};
        for (const entry of context.options[0]?.entries ?? []) {
            if (!matchesAny(file, entry.include ?? ['**'])) continue;
            if (matchesAny(file, (entry.exclude ?? []).map(item => item.path))) continue;
            for (const selector of entry.selectors) {
                const previous = visitors[selector];
                visitors[selector] = node => {
                    previous?.(node);
                    context.report({ node, messageId: 'restricted', data: { code: entry.code, message: entry.message } });
                };
            }
        }
        return visitors;
    },
};

const isDevFlag = node => node?.type === 'MemberExpression' && !node.computed && node.property.name === 'DEV'
    && node.object.type === 'MemberExpression' && node.object.property.name === 'env'
    && node.object.object.type === 'MetaProperty';

/** 條件成立時一定是開發環境：`DEV`、`DEV && x`、`!(!DEV)`；`DEV || x`、`!DEV` 不算。 */
const truthyMeansDev = test => {
    if (isDevFlag(test)) return true;
    if (test?.type === 'UnaryExpression' && test.operator === '!') return falsyMeansDev(test.argument);
    if (test?.type === 'LogicalExpression' && test.operator === '&&') return truthyMeansDev(test.left) || truthyMeansDev(test.right);
    if (test?.type === 'LogicalExpression' && test.operator === '||') return truthyMeansDev(test.left) && truthyMeansDev(test.right);
    return false;
};

/** 條件不成立時一定是開發環境：`!DEV`、`!DEV || x`。 */
const falsyMeansDev = test => {
    if (test?.type === 'UnaryExpression' && test.operator === '!') return truthyMeansDev(test.argument);
    if (test?.type === 'LogicalExpression' && test.operator === '||') return falsyMeansDev(test.left) || falsyMeansDev(test.right);
    if (test?.type === 'LogicalExpression' && test.operator === '&&') return falsyMeansDev(test.left) && falsyMeansDev(test.right);
    return false;
};

/** 一條語句執行完一定離開當前塊：return、throw，或者最後一句是它們的塊。 */
const alwaysExits = statement => {
    if (!statement) return false;
    if (statement.type === 'ReturnStatement' || statement.type === 'ThrowStatement') return true;
    return statement.type === 'BlockStatement' && alwaysExits(statement.body.at(-1));
};

/**
 * 一個節點是不是只在開發環境下執行：在 `if (import.meta.env.DEV)` 的成立分支、`if (!import.meta.env.DEV)` 的 else 分支、
 * 三元和 `&&`/`||` 對應的那一支裡，或者同一個塊前面有 `if (!import.meta.env.DEV) return;`。
 */
const insideDevGuard = (sourceCode, node) => {
    const ancestors = sourceCode.getAncestors(node);
    return ancestors.some((ancestor, index) => {
        const child = ancestors[index + 1] ?? node;
        if (ancestor.type === 'IfStatement' || ancestor.type === 'ConditionalExpression') {
            if (ancestor.consequent === child) return truthyMeansDev(ancestor.test);
            if (ancestor.alternate === child) return falsyMeansDev(ancestor.test);
            return false;
        }
        if (ancestor.type === 'LogicalExpression' && ancestor.right === child) {
            return ancestor.operator === '&&' ? truthyMeansDev(ancestor.left) : ancestor.operator === '||' && falsyMeansDev(ancestor.left);
        }
        if (ancestor.type === 'BlockStatement' || ancestor.type === 'Program') {
            const before = ancestor.body.slice(0, ancestor.body.indexOf(child));
            return before.some(statement => statement.type === 'IfStatement' && !statement.alternate
                && alwaysExits(statement.consequent) && falsyMeansDev(statement.test));
        }
        return false;
    });
};

/**
 * 登記過的寫入點：某種寫法（選擇器）只能出現在登記過的檔案，或登記過的“檔案 → 函式”裡（D121、D120、D442 等）。
 * 和 D604 一樣按所在的有名字的函式放行；登記表在 dev/dedicatus/registeredSites.mjs。
 */
const registeredSites = {
    meta: {
        type: 'problem',
        docs: { description: '某種寫法只能出現在登記過的地方（dev/dedicatus/registeredSites.mjs）' },
        schema: [{ type: 'object', properties: { entries: { type: 'array' } }, additionalProperties: false }],
        messages: { unregistered: '{{code}}：{{message}}（{{fn}} 沒有登記）' },
    },
    create(context) {
        const file = repoPath(context);
        const visitors = {};
        // 同一函式同一行只報一次：`{ state: 'unavailable', reason: 'taken-down' }` 會被兩個選擇器各命中一次（#891 演習）
        const reported = new Set();
        for (const entry of context.options[0]?.entries ?? []) {
            if (!matchesAny(file, entry.include ?? ['**'])) continue;
            if (matchesAny(file, (entry.allowFiles ?? []).map(item => item.path))) continue;
            const sitesHere = entry.sites?.[file] ?? {};
            for (const selector of entry.selectors) {
                const previous = visitors[selector];
                visitors[selector] = node => {
                    previous?.(node);
                    const fn = enclosingFunctionName(context.sourceCode, node);
                    if (Object.hasOwn(sitesHere, fn)) return;
                    if (entry.allowInsideDevGuard && insideDevGuard(context.sourceCode, node)) return;
                    const key = `${entry.code}\u0000${fn}\u0000${node.loc.start.line}`;
                    if (reported.has(key)) return;
                    reported.add(key);
                    context.report({ node, messageId: 'unregistered', data: { code: entry.code, message: entry.message, fn } });
                };
            }
        }
        return visitors;
    },
};

/** 一個函式自己的函式體裡（不進裡層的函式）滿足條件的節點。 */
const ownNodes = (sourceCode, fn, matches) => {
    const found = [];
    const visit = node => {
        if (matches(node)) found.push(node);
        if (/Function/.test(node.type) && node !== fn) return;
        for (const key of sourceCode.visitorKeys[node.type] ?? []) {
            const child = node[key];
            if (Array.isArray(child)) child.forEach(item => item && visit(item));
            else if (child) visit(child);
        }
    };
    visit(fn);
    return found;
};

const OPAQUE = Symbol('opaque');

/**
 * 物件字面量裡一個鍵最後寫的是什麼：那條 Property；確定沒有寫時 null；看不出來時 OPAQUE（鍵是算出來的、展開的不是
 * 物件字面量）。展開認物件字面量、三元和 `&&` / `||` / `??` 的各支。
 */
const staticProperty = (object, name) => {
    const fromSpread = argument => {
        if (argument.type === 'ObjectExpression') return staticProperty(argument, name);
        const branches = argument.type === 'ConditionalExpression' ? [argument.consequent, argument.alternate]
            : argument.type === 'LogicalExpression' ? (argument.operator === '&&' ? [argument.right] : [argument.left, argument.right])
                : null;
        if (!branches) return OPAQUE;
        const results = branches.map(fromSpread);
        return results.includes(OPAQUE) ? OPAQUE : results.find(Boolean) ?? null;
    };
    for (const property of [...object.properties].reverse()) {
        if (property.type === 'SpreadElement') {
            const result = fromSpread(property.argument);
            if (result) return result;
            continue;
        }
        const key = property.computed && property.key.type !== 'Literal' ? OPAQUE : property.key.name ?? property.key.value;
        if (key === OPAQUE) return OPAQUE;
        if (key === name) return property;
    }
    return null;
};

const memberName = node => (node.type === 'Identifier' ? node.name
    : node.type === 'MemberExpression' ? (node.computed ? (node.property.type === 'Literal' ? node.property.value : undefined) : node.property.name)
        : undefined);

const isInlineFunction = node => node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';

/**
 * D605：`any` 級別的 IPC 通道之所以只有第一方視窗調得到，是因為帶 preload 的視窗開不出別的視窗（window.open、
 * target="_blank"、中鍵點連結開出來的會繼承 preload），也導航不到應用以外的頁面。查三件事：
 * - `new BrowserWindow(…)`（`new electron.BrowserWindow(…)` 也算）的選項和 webPreferences 要內聯寫成物件字面量，
 *   否則看不出帶不帶 preload；
 * - webPreferences 裡寫了 preload 的，視窗要賦給一個變數，這個變數要作為實參交給隔離函式（按變數的引用找，
 *   所以兩個視窗各要各的一次）；
 * - 隔離函式自己：setWindowOpenHandler 的回撥內聯寫，每個 return（或箭頭函式的表示式體）都是 `{ action: 'deny' }`，
 *   return 之前可以先做別的（把地址交給系統瀏覽器）；`.on('will-navigate', …)` 的處理函式內聯寫，函式體裡（不算
 *   裡層函式）要對第一個引數調 `.preventDefault()`。main.cjs 是“應用自己的頁面放行、別的才 preventDefault”，
 *   所以只要求有這次呼叫，不要求每條路徑都走到——判斷放行條件對不對不歸這條規則。
 */
const preloadWindowIsolation = {
    meta: {
        type: 'problem',
        docs: { description: '帶 preload 的視窗建好後要隔離（D605）' },
        schema: [{ type: 'object', properties: { isolate: { type: 'string' } }, additionalProperties: false }],
        messages: {
            notIsolated: 'D605：帶 preload 的視窗建好後要調 {{isolate}}({{name}})：否則它開出來的視窗會繼承 preload，any 級別的 IPC 通道就不只有第一方視窗調得到了。',
            unnamed: 'D605：帶 preload 的視窗要先賦給一個變數，再調 {{isolate}}(變數)：別的寫法看不出這個視窗有沒有隔離。',
            opaque: 'D605：new BrowserWindow 的選項和 webPreferences 要內聯寫成物件字面量：否則看不出視窗帶不帶 preload。',
            weakened: 'D605：{{isolate}} 要拒掉 window.open（setWindowOpenHandler）並攔住導航（will-navigate）：{{missing}}。',
        },
    },
    create(context) {
        const isolate = context.options[0]?.isolate ?? 'isolateFirstPartyWindow';
        const sourceCode = context.sourceCode;
        const isCallOf = (node, method) => node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && memberName(node.callee) === method;
        const deniesWindow = node => {
            if (node?.type !== 'ObjectExpression') return false;
            const action = staticProperty(node, 'action');
            return Boolean(action) && action !== OPAQUE && action.value.type === 'Literal' && action.value.value === 'deny';
        };
        const openHandlerProblem = call => {
            const handler = call.arguments[0];
            if (!isInlineFunction(handler)) return 'setWindowOpenHandler 的回撥要內聯寫';
            const returned = handler.body.type === 'BlockStatement'
                ? ownNodes(sourceCode, handler, child => child.type === 'ReturnStatement').map(statement => statement.argument)
                : [handler.body];
            return returned.length > 0 && returned.every(deniesWindow) ? null : "setWindowOpenHandler 的回撥每個 return 都要是 { action: 'deny' }";
        };
        const navigateProblem = call => {
            const handler = call.arguments[1];
            const event = handler?.params?.[0];
            if (!isInlineFunction(handler) || event?.type !== 'Identifier') return 'will-navigate 的處理函式要內聯寫、第一個引數是事件';
            const prevents = ownNodes(sourceCode, handler, child => isCallOf(child, 'preventDefault')
                && child.callee.object.type === 'Identifier' && child.callee.object.name === event.name);
            return prevents.length > 0 ? null : `will-navigate 的處理函式要調 ${event.name}.preventDefault()`;
        };
        const checkIsolateBody = (node, name) => {
            if (name !== isolate) return;
            const openHandlers = ownNodes(sourceCode, node, child => isCallOf(child, 'setWindowOpenHandler'));
            const navigations = ownNodes(sourceCode, node, child => (isCallOf(child, 'on') || isCallOf(child, 'addListener'))
                && child.arguments[0]?.type === 'Literal' && child.arguments[0].value === 'will-navigate');
            const missing = [
                openHandlers.length === 0 ? '缺了 setWindowOpenHandler' : null,
                ...openHandlers.map(openHandlerProblem),
                navigations.length === 0 ? "缺了 .on('will-navigate', …)" : null,
                ...navigations.map(navigateProblem),
            ].filter(Boolean);
            if (missing.length > 0) context.report({ node, messageId: 'weakened', data: { isolate, missing: [...new Set(missing)].join('；') } });
        };
        /** 帶不帶 preload：true、false，看不出來時 OPAQUE。 */
        const hasPreload = options => {
            if (!options) return false;
            if (options.type !== 'ObjectExpression') return OPAQUE;
            const webPreferences = staticProperty(options, 'webPreferences');
            if (!webPreferences || webPreferences === OPAQUE) return webPreferences === OPAQUE ? OPAQUE : false;
            if (webPreferences.value.type !== 'ObjectExpression') return OPAQUE;
            const preload = staticProperty(webPreferences.value, 'preload');
            return preload === OPAQUE ? OPAQUE : Boolean(preload);
        };
        return {
            FunctionDeclaration(node) { checkIsolateBody(node, node.id?.name); },
            VariableDeclarator(node) {
                if (node.id.type === 'Identifier' && node.init && /Function/.test(node.init.type)) checkIsolateBody(node.init, node.id.name);
            },
            NewExpression(node) {
                if (memberName(node.callee) !== 'BrowserWindow') return;
                const preload = hasPreload(node.arguments[0]);
                if (preload === OPAQUE) context.report({ node, messageId: 'opaque' });
                if (preload !== true) return;
                const parent = node.parent;
                const target = parent.type === 'VariableDeclarator' && parent.init === node ? parent.id
                    : parent.type === 'AssignmentExpression' && parent.operator === '=' && parent.right === node ? parent.left : null;
                if (target?.type !== 'Identifier') {
                    context.report({ node, messageId: 'unnamed', data: { isolate } });
                    return;
                }
                const references = findVariable(sourceCode, node, target.name)?.references ?? [];
                const isolated = references.some(({ identifier }) => {
                    const call = identifier.parent;
                    return call.type === 'CallExpression' && call.callee.type === 'Identifier' && call.callee.name === isolate
                        && call.arguments.includes(identifier);
                });
                if (!isolated) context.report({ node, messageId: 'notIsolated', data: { isolate, name: target.name } });
            },
        };
    },
};

/** 從一個節點所在的作用域往外找一個名字的定義。 */
const findVariable = (sourceCode, node, name) => {
    for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
        const variable = scope.set.get(name);
        if (variable) return variable;
    }
    return null;
};

/**
 * D610：主程序重建主視窗一律帶上播放交接快照（#1115 → #1122 → #1128 修了三次）。快照必須是同一函式（或外層函式）裡
 * `await <交接函式>()` 得到的變數；原樣往下傳快照的函式登記在 dev/dedicatus/windowRebuild.mjs。剛建好、還沒放歌的
 * 視窗（啟動時那一處在匿名回撥裡，按函式名登記只能登記整個模組）在呼叫處寫帶原因的 eslint-disable-next-line。
 */
const windowRebuildHandoff = {
    meta: {
        type: 'problem',
        docs: { description: '重建主視窗要帶播放交接快照（D610）' },
        schema: [{ type: 'object', additionalProperties: true }],
        messages: { missing: 'D610：重建主視窗要帶上 await {{factory}}() 得到的交接快照，否則外部播放器和佇列會沒人接手（#1128）。{{fn}}：{{why}}' },
    },
    create(context) {
        const options = context.options[0] ?? {};
        if (repoPath(context) !== options.file) return {};
        const report = (node, fn, why) => context.report({ node, messageId: 'missing', data: { factory: options.handoffFactory, fn, why } });
        return {
            CallExpression(node) {
                if (node.callee.type !== 'Identifier' || node.callee.name !== options.call) return;
                const fn = enclosingFunctionName(context.sourceCode, node);
                const handoff = node.arguments[1];
                if (!handoff || (handoff.type === 'Literal' && handoff.value === null)) {
                    if (!Object.hasOwn(options.withoutHandoff ?? {}, fn)) report(node, fn, '沒有帶快照，也沒有登記成“窗口裡還沒在放歌”');
                    return;
                }
                if (handoff.type !== 'Identifier') {
                    report(node, fn, '快照要先存進一個變數');
                    return;
                }
                const definition = findVariable(context.sourceCode, node, handoff.name)?.defs[0];
                const init = definition?.type === 'Variable' ? definition.node.init : null;
                if (init?.type === 'AwaitExpression' && init.argument.type === 'CallExpression'
                    && init.argument.callee.type === 'Identifier' && init.argument.callee.name === options.handoffFactory) return;
                if (definition?.type === 'Parameter' && Object.hasOwn(options.passthrough ?? {}, fn)) return;
                report(node, fn, `${handoff.name} 不是 await ${options.handoffFactory}() 的結果`);
            },
        };
    },
};

/** 一個函式節點的第一個引數名（`.catch(error => …)` 的 error）。 */
const firstParamName = fn => (fn && /Function/.test(fn.type) && fn.params[0]?.type === 'Identifier' ? fn.params[0].name : null);

/** 把錯誤原樣變成字串的函式：`errorMessage(error)`（src/utils/errorText.ts，返回的就是原文）、`String(error)`。 */
const RAW_TEXT_FUNCTIONS = new Set(['errorMessage', 'String']);

/**
 * D444：catch 到的錯誤的原文不直接交給介面的提示函式（登記的名字）或 JSX：介面按錯誤碼顯示翻譯後的提示，
 * 原文只進日誌（#353）。認 `try/catch` 的引數和 `.catch(error => …)` 回撥的引數；原文指 `error.message`、
 * `errorMessage(error)`、`String(error)`、`error.toString()`，以及裝著它們的模板字串、三元、`||`/`??`、
 * 物件字面量的值（`setStatusMessage({ type: 'error', text: error.message })`）和先存進去的 const 變數。
 * 交給 `t('鍵', { error: … })` 插進翻譯文案的不算。
 */
const errorTextInUi = {
    meta: {
        type: 'suggestion',
        docs: { description: '介面不直接顯示錯誤原文（D444）' },
        schema: [{ type: 'object', properties: { notifiers: { type: 'array', items: { type: 'string' } } }, additionalProperties: false }],
        messages: { raw: 'D444：介面不直接顯示錯誤 {{name}} 的原文：按錯誤種類顯示翻譯後的提示（t(…)），原文交給 console.warn(\'[模組] …\', {{name}}) 寫日誌。' },
    },
    create(context) {
        const notifiers = new Set(context.options[0]?.notifiers ?? []);
        const caught = [];
        const isCaught = node => node?.type === 'Identifier' && caught.includes(node.name);
        /** 一個表示式裡直接裝著的錯誤原文：返回那個錯誤變數的名字，沒有返回 null。 */
        const rawErrorIn = (node, depth = 0) => {
            if (!node || depth > 4) return null;
            switch (node.type) {
                case 'MemberExpression': {
                    // `error.message`、`(error as Error).message`、`error!.message`
                    const object = node.object.type === 'TSAsExpression' || node.object.type === 'TSNonNullExpression' ? node.object.expression : node.object;
                    return !node.computed && node.property.name === 'message' && isCaught(object) ? object.name : null;
                }
                case 'ChainExpression':
                    return rawErrorIn(node.expression, depth + 1);
                case 'CallExpression': {
                    const name = calledName(node);
                    if (RAW_TEXT_FUNCTIONS.has(name) && isCaught(node.arguments[0])) return node.arguments[0].name;
                    const callee = node.callee;
                    if (callee.type !== 'MemberExpression' || callee.computed) return null;
                    if (callee.property.name === 'toString' && isCaught(callee.object)) return callee.object.name;
                    // 原文上再調字串方法：`error.message.trim()`、`.slice(0, 80)`
                    return rawErrorIn(callee.object, depth + 1);
                }
                case 'TemplateLiteral':
                    for (const part of node.expressions) {
                        const found = isCaught(part) ? part.name : rawErrorIn(part, depth + 1);
                        if (found) return found;
                    }
                    return null;
                case 'ConditionalExpression':
                    return rawErrorIn(node.consequent, depth + 1) ?? rawErrorIn(node.alternate, depth + 1);
                case 'LogicalExpression':
                    return node.operator === '&&' ? rawErrorIn(node.right, depth + 1) : rawErrorIn(node.left, depth + 1) ?? rawErrorIn(node.right, depth + 1);
                case 'ObjectExpression':
                    for (const property of node.properties) {
                        const found = property.type === 'Property' ? rawErrorIn(property.value, depth + 1) : null;
                        if (found) return found;
                    }
                    return null;
                case 'Identifier': {
                    const definition = findVariable(context.sourceCode, node, node.name)?.defs[0];
                    const declared = definition?.type === 'Variable' && definition.parent?.kind === 'const' ? definition.node.init : null;
                    return declared ? rawErrorIn(declared, depth + 1) : null;
                }
                case 'TSAsExpression':
                case 'TSNonNullExpression':
                    return rawErrorIn(node.expression, depth + 1);
                default:
                    return null;
            }
        };
        const reportIn = expression => {
            const name = rawErrorIn(expression);
            if (name) context.report({ node: expression, messageId: 'raw', data: { name } });
        };
        const catchCallback = node => node.parent?.type === 'CallExpression' && node.parent.arguments[0] === node
            && node.parent.callee.type === 'MemberExpression' && !node.parent.callee.computed && node.parent.callee.property.name === 'catch';
        return {
            CatchClause(node) { caught.push(node.param?.type === 'Identifier' ? node.param.name : null); },
            'CatchClause:exit'() { caught.pop(); },
            ':function'(node) { if (catchCallback(node)) caught.push(firstParamName(node)); },
            ':function:exit'(node) { if (catchCallback(node)) caught.pop(); },
            CallExpression(node) {
                const callee = node.callee;
                const name = callee.type === 'Identifier' ? callee.name
                    : callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : null;
                if (!name || !notifiers.has(name) || caught.length === 0) return;
                for (const argument of node.arguments) reportIn(argument);
            },
            JSXExpressionContainer(node) {
                if (caught.length > 0 && node.expression.type !== 'JSXEmptyExpression') reportIn(node.expression);
            },
        };
    },
};

/** 呼叫的名字：`f()` 或 `obj.f()`。 */
const calledName = node => (node.callee.type === 'Identifier' ? node.callee.name
    : node.callee.type === 'MemberExpression' && !node.callee.computed ? node.callee.property.name : null);

/**
 * D311：播放路徑裡，async 函式每次 await 之後、呼叫登記的寫狀態函式之前，必須先問一次本次起播的令牌
 * （在條件裡讀令牌變數、呼叫發令牌的函式、或引用了它們的小函式），不新鮮就不寫。按原始碼順序近似判斷：
 * - 互斥分支、以 return / throw 結束的分支裡的 await 不算在寫入之前；
 * - try 裡的複核護不住 catch / finally 裡的寫入（等待拋錯時複核根本沒執行）；
 * - 迴圈裡寫入排在 await 前面的，經過回邊也算在 await 之後；
 * - 只有在條件裡（if、三元、&&、||、!、迴圈條件）讀令牌才算複核，`stillWanted.abandon()`、`log(t)` 不算；
 *   寫入函式自己收了令牌（`showSong(song, { stillWanted })`）的，由它自己複核；
 *   令牌交給被等待的函式、它過期時回空值，再用 `if (!結果) return;` 判這個結果的，算那一次 await 之後的複核。
 * 查的函式：自己拿了令牌（發令牌、讀令牌、引數收令牌）的 async 函式；外層函式拿了令牌的 async 閉包；
 * 外層函式拿了令牌的 `.then` / `.catch` / `.finally` 回撥（回撥本身就在等待之後）。認不出屬於哪一次起播的不查。
 */
const staleAfterAwait = {
    meta: {
        type: 'problem',
        docs: { description: '播放路徑等待之後要先複核令牌再寫狀態（D311）' },
        schema: [{ type: 'object', additionalProperties: true }],
        messages: { stale: 'D311：等待之后直接 {{writer}}()：先問一次本次起播的令牌（{{tokens}}），不新鮮就不寫，否則晚到的結果會蓋掉新的播放（#619、#796、#1016）。' },
    },
    create(context) {
        const options = context.options[0] ?? {};
        if (!matchesAny(repoPath(context), options.files ?? [])) return {};
        const factories = new Set(options.factories ?? []);
        const writers = new Set(options.writers ?? []);
        // 別的複核寫法（問“還是不是剛才要的那首”）：算複核，但不算“拿了令牌”，免得範圍又變寬
        const readers = new Set(options.readers ?? []);
        const namePattern = options.namePattern ? new RegExp(options.namePattern) : null;
        const sourceCode = context.sourceCode;
        const visitorKeys = sourceCode.visitorKeys;
        const tokens = new Set();
        const isFunction = node => /Function/.test(node.type);
        const isLoop = node => /^(For|ForIn|ForOf|While|DoWhile)Statement$/.test(node.type);
        const within = (node, outer) => outer && node.range[0] >= outer.range[0] && node.range[1] <= outer.range[1];

        /** 檔案裡的令牌：發令牌函式的返回值、按名字認的變數、引用了令牌的小函式。 */
        const collectTokens = program => {
            const helpers = [];
            const walk = node => {
                if (!node || typeof node.type !== 'string') return;
                if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init) {
                    if (node.init.type === 'CallExpression' && factories.has(calledName(node.init) ?? '')) tokens.add(node.id.name);
                    else if (isFunction(node.init)) helpers.push(node);
                }
                if ((node.type === 'Identifier') && namePattern?.test(node.name)) tokens.add(node.name);
                for (const key of visitorKeys[node.type] ?? []) {
                    const child = node[key];
                    if (Array.isArray(child)) child.forEach(walk);
                    else walk(child);
                }
            };
            walk(program);
            // 引用了令牌（或發令牌函式）的小函式也算令牌：`const rewritten = () => wholeQueueWritesSoFar() !== atStart`；
            // 只引用了別的複核寫法的小函式算複核寫法：`const overtaken = () => askedSongKeyRef.current !== key`
            let grew = true;
            const mentions = (text, names) => [...names].some(name => new RegExp(`\\b${name}\\b`).test(text));
            while (grew) {
                grew = false;
                for (const helper of helpers) {
                    const name = helper.id.name;
                    if (tokens.has(name)) continue;
                    const text = sourceCode.getText(helper.init);
                    if (mentions(text, tokens) || mentions(text, factories)) {
                        tokens.add(name);
                        readers.delete(name);
                        grew = true;
                    } else if (!readers.has(name) && mentions(text, readers)) {
                        readers.add(name);
                        grew = true;
                    }
                }
            }
        };

        /** 一處讀是不是在條件裡：往上到語句為止，經過 if / 三元 / 迴圈的條件、switch 的判斷值、&& || ?? 的左邊。 */
        const inCondition = node => {
            let child = node;
            for (const ancestor of sourceCode.getAncestors(node).reverse()) {
                if (isFunction(ancestor)) return false;
                if ('test' in ancestor && ancestor.test === child) return true;
                if (ancestor.type === 'SwitchStatement' && ancestor.discriminant === child) return true;
                if (ancestor.type === 'LogicalExpression' && ancestor.left === child) return true;
                if (/Statement$|Declaration$/.test(ancestor.type)) return false;
                child = ancestor;
            }
            return false;
        };

        /** 令牌本身，或者令牌上的成員（`stillWanted.onceShown`）。 */
        const isTokenValue = node => (node?.type === 'Identifier' && tokens.has(node.name))
            || (node?.type === 'MemberExpression' && isTokenValue(node.object));

        /** 令牌直接交給了寫入函式（實參本身，或者物件字面量第一層的值：`showSong(song, { stillWanted })`）：它自己複核。 */
        const delegates = call => call.arguments.some(argument => isTokenValue(argument)
            || (argument.type === 'ObjectExpression' && argument.properties.some(property => property.type === 'Property' && isTokenValue(property.value))));

        /** 只是名字、不是讀：宣告處、物件的鍵、`x.名字`。 */
        const isNameOnly = node => (node.parent?.type === 'VariableDeclarator' && node.parent.id === node)
            || (node.parent?.type === 'Property' && node.parent.key === node && !node.parent.computed && !node.parent.shorthand)
            || (node.parent?.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed);

        /** 令牌或別的複核寫法本身（`stillWanted`、`askedSongKeyRef.current`、`stillWanted.onceShown`）。 */
        const isCheckValue = node => (node?.type === 'Identifier' && (tokens.has(node.name) || readers.has(node.name)))
            || (node?.type === 'MemberExpression' && isCheckValue(node.object));

        /** 內聯的判斷函式：函式體就是對令牌的判斷（`() => stillWanted()`、`() => !overtaken()`、`() => askedSongKeyRef.current === key`）。 */
        const isCheckPredicate = node => {
            if (!node || (node.type !== 'ArrowFunctionExpression' && node.type !== 'FunctionExpression')) return false;
            let body = node.body;
            if (body.type === 'BlockStatement') {
                if (body.body.length !== 1 || body.body[0].type !== 'ReturnStatement') return false;
                body = body.body[0].argument;
            }
            const strip = expression => (expression?.type === 'UnaryExpression' && expression.operator === '!' ? strip(expression.argument) : expression);
            const asks = expression => isCheckValue(expression) || (expression?.type === 'CallExpression' && isCheckValue(expression.callee));
            const core = strip(body);
            return core?.type === 'BinaryExpression' ? asks(strip(core.left)) || asks(strip(core.right)) : asks(core);
        };

        /** 令牌直接交給了被等待的函式：實參本身是令牌或內聯的判斷函式，或者物件字面量第一層的值是它們。 */
        const passesCheck = argument => isCheckValue(argument) || isCheckPredicate(argument)
            || (argument.type === 'ObjectExpression' && argument.properties.some(property => property.type === 'Property'
                && (isCheckValue(property.value) || isCheckPredicate(property.value))));

        /**
         * `const track = await resolve(…, () => !overtaken())`：被等待的函式收了令牌，過期時回空值。
         * @returns {string | null} 結果的變數名
         */
        const delegatedResultOf = awaitNode => {
            const call = awaitNode.argument;
            if (call?.type !== 'CallExpression' || !call.arguments.some(passesCheck)) return null;
            const parent = awaitNode.parent;
            return parent?.type === 'VariableDeclarator' && parent.init === awaitNode && parent.id.type === 'Identifier' ? parent.id.name : null;
        };

        /**
         * 一處讀所在的 if（讀在它的條件裡）；不在任何 if 的條件裡返回 null。寫入實參裡的三元、`&&`、`??` 不算：
         * 過期時寫進去的是空值。
         */
        const ifTestOf = node => {
            let child = node;
            for (const ancestor of sourceCode.getAncestors(node).reverse()) {
                if (isFunction(ancestor)) return null;
                if (ancestor.type === 'IfStatement' && ancestor.test === child) return ancestor;
                if (/Statement$|Declaration$/.test(ancestor.type)) return null;
                child = ancestor;
            }
            return null;
        };

        /** 一個函式體裡的事件：await 結束、讀令牌（token：是不是令牌；check：算不算複核）、寫狀態。不進巢狀函式。 */
        const eventsOf = fn => {
            const events = [];
            /** 被等待的函式交回來的結果 → 產生它的那次 await。判這個結果只算那一次 await 之後的複核。 */
            const delegatedResults = new Map();
            const walk = (node, root) => {
                if (!node || typeof node.type !== 'string') return;
                if (!root && isFunction(node)) return;
                if (node.type === 'Identifier' && (tokens.has(node.name) || readers.has(node.name)) && !isNameOnly(node)) {
                    events.push({ kind: 'read', at: node.range[0], node, token: tokens.has(node.name), check: inCondition(node) });
                }
                const guardIf = node.type === 'Identifier' && delegatedResults.has(node.name) && !isNameOnly(node) ? ifTestOf(node) : null;
                if (guardIf) {
                    // `if (!結果) return;` 護住後面所有寫入；`if (結果) 寫入` 只護住成立分支裡的寫入
                    events.push({ kind: 'read', at: node.range[0], node, token: false, check: true, forAwait: delegatedResults.get(node.name), guardIf, exits: alwaysExits(guardIf.consequent) });
                }
                if (node.type === 'CallExpression') {
                    const name = calledName(node);
                    // 發令牌、取快照本身就是一次新的起點
                    if (name && factories.has(name)) events.push({ kind: 'read', at: node.range[0], node, token: true, check: true });
                    // 寫入發生在實參算完之後：`setLyrics(await load())` 的 await 在寫入之前
                    if (name && writers.has(name)) events.push({ kind: 'write', at: node.range[1], node, name });
                }
                for (const key of visitorKeys[node.type] ?? []) {
                    const child = node[key];
                    if (Array.isArray(child)) child.forEach(item => walk(item, false));
                    else walk(child, false);
                }
                if (node.type === 'AwaitExpression') {
                    events.push({ kind: 'await', at: node.range[1], node });
                    const result = delegatedResultOf(node);
                    if (result) delegatedResults.set(result, node);
                }
            };
            walk(fn.body, true);
            return events.sort((a, b) => a.at - b.at);
        };

        const holdsToken = fn => fn.params.some(param => param.type === 'Identifier' && tokens.has(param.name))
            || eventsOf(fn).some(event => event.kind === 'read' && event.token);

        /** `.then(cb)`、`.catch(cb)`、`.finally(cb)` 的回撥：整個回撥都在等待之後。 */
        const isPromiseCallback = fn => fn.parent?.type === 'CallExpression' && fn.parent.arguments.includes(fn)
            && fn.parent.callee.type === 'MemberExpression' && !fn.parent.callee.computed
            && ['then', 'catch', 'finally'].includes(fn.parent.callee.property.name);

        /** 複核 r 護不住寫入 w：r 在某個 try 的塊裡，w 在它的 catch / finally 裡。 */
        const skippedByThrow = (r, w) => sourceCode.getAncestors(r).some(ancestor => ancestor.type === 'TryStatement'
            && within(r, ancestor.block) && (within(w, ancestor.handler) || within(w, ancestor.finalizer)));

        const check = fn => {
            const promiseCallback = !fn.async && isPromiseCallback(fn);
            if (!fn.async && !promiseCallback) return;
            const events = eventsOf(fn);
            const awaits = events.filter(event => event.kind === 'await');
            if (promiseCallback) awaits.unshift({ kind: 'await', at: fn.body.range[0], node: fn.body });
            if (awaits.length === 0) return;
            const outerHolds = sourceCode.getAncestors(fn).some(ancestor => isFunction(ancestor) && holdsToken(ancestor));
            if (!holdsToken(fn) && !outerHolds) return;
            const checks = events.filter(event => event.kind === 'read' && event.check);
            for (const write of events.filter(event => event.kind === 'write')) {
                if (delegates(write.node)) continue;
                const protects = read => !skippedByThrow(read.node, write.node)
                    && (!read.guardIf || read.exits || within(write.node, read.guardIf.consequent));
                // 判被等待函式的結果只複核產生它的那一次 await
                const answers = (read, wait) => !read.forAwait || read.forAwait === wait.node;
                const stale = awaits.some(wait => {
                    if (inExclusiveBranches(wait.node, write.node) || exitsBefore(wait.node, write.node)) return false;
                    if (wait.at <= write.at) return !checks.some(read => read.at > wait.at && read.at < write.at && protects(read) && answers(read, wait));
                    // 寫入排在 await 前面：只有同一個迴圈（在這個函數里）的回邊能讓它在 await 之後執行
                    const loop = sourceCode.getAncestors(write.node).reverse()
                        .find(ancestor => isLoop(ancestor) && within(ancestor, fn.body) && within(wait.node, ancestor));
                    if (!loop) return false;
                    return !checks.some(read => within(read.node, loop) && (read.at < write.at || read.at > wait.at) && protects(read) && answers(read, wait));
                });
                if (stale) context.report({ node: write.node, messageId: 'stale', data: { writer: write.name, tokens: [...factories].join('、') } });
            }
        };

        /** await 所在的 if 分支以 return / throw 結束，而寫入不在這個分支裡：執行流走不到寫入。 */
        const exitsBefore = (awaitNode, writeNode) => {
            const ancestors = sourceCode.getAncestors(awaitNode);
            for (let i = ancestors.length - 1; i > 0; i--) {
                const branch = ancestors[i];
                const parent = ancestors[i - 1];
                if (parent.type !== 'IfStatement' || (parent.consequent !== branch && parent.alternate !== branch)) continue;
                if (!alwaysExits(branch)) continue;
                if (!within(writeNode, branch)) return true;
            }
            return false;
        };

        /** 兩個節點是不是分處同一個 if 或三元的兩支。 */
        const inExclusiveBranches = (a, b) => {
            const chainA = [...sourceCode.getAncestors(a), a];
            const chainB = [...sourceCode.getAncestors(b), b];
            let index = 0;
            while (index < chainA.length && index < chainB.length && chainA[index] === chainB[index]) index += 1;
            const common = chainA[index - 1];
            if (common?.type !== 'IfStatement' && common?.type !== 'ConditionalExpression') return false;
            const branchA = chainA[index];
            const branchB = chainB[index];
            return branchA !== branchB && branchA !== common.test && branchB !== common.test;
        };

        return {
            Program: collectTokens,
            'FunctionDeclaration:exit': check,
            'FunctionExpression:exit': check,
            'ArrowFunctionExpression:exit': check,
        };
    },
};

/** 一個呼叫是不是“註冊高頻回撥”：返回回撥引數的節點（行內函數，或者指向函式的名字），不是返回 null。 */
const hotCallbackOf = node => {
    const name = calledName(node);
    const args = node.arguments;
    if (name === 'useMotionValueEvent' && args[1]?.type === 'Literal' && args[1].value === 'change') return args[2];
    if (name === 'requestAnimationFrame' || name === 'useFrame' || name === 'useAnimationFrame') return args[0];
    if (name === 'addEventListener' && args[0]?.type === 'Literal' && args[0].value === 'timeupdate') return args[1];
    // MotionValue 的 `.on('change', …)`
    if (name === 'on' && node.callee.type === 'MemberExpression' && args[0]?.type === 'Literal' && args[0].value === 'change') return args[1];
    return null;
};

/** 回撥引數指向的函式節點：行內函數；作用域鏈上 `function f`、`const f = () => …`、`const f = useCallback(() => …)` 定義的名字。 */
const functionNodeOf = (sourceCode, node) => {
    if (!node) return null;
    if (/Function/.test(node.type)) return node;
    if (node.type !== 'Identifier') return null;
    const definition = findVariable(sourceCode, node, node.name)?.defs[0];
    if (definition?.type === 'FunctionName') return definition.node;
    const init = definition?.type === 'Variable' ? definition.node.init : null;
    if (/Function/.test(init?.type ?? '')) return init;
    if (init?.type === 'CallExpression' && calledName(init) === 'useCallback' && /Function/.test(init.arguments[0]?.type ?? '')) return init.arguments[0];
    return null;
};

/** 函式式更新裡自己比較了新舊值：`setX(prev => prev === next ? prev : next)`、`setX(prev => { if (…) return prev; … })`。 */
const comparingUpdater = argument => {
    if (!argument || !/Function/.test(argument.type)) return false;
    const body = argument.body;
    if (body.type === 'ConditionalExpression' || body.type === 'LogicalExpression') return true;
    return body.type === 'BlockStatement' && body.body.some(statement => statement.type === 'IfStatement'
        || (statement.type === 'ReturnStatement' && ['ConditionalExpression', 'LogicalExpression'].includes(statement.argument?.type)));
};

/**
 * D440：高頻回撥（useMotionValueEvent 的 change、MotionValue 的 `.on('change')`、requestAnimationFrame、useFrame、
 * useAnimationFrame、ResizeObserver、timeupdate 和 onTimeUpdate）裡不無條件寫 React 狀態（useState 的 setter、
 * 從 store 取出來的 set*、store 的 setState / getState().set*）：要麼有判斷守衛（值真的變了才寫：if、三元、
 * 前面的 `if (未變) return;`、自己比較新舊值的函式式更新），要麼改用 ref / MotionValue
 * （frontend-runtime-guardrails；#913、#914 的無限更新）。回撥可以內聯，也可以是指向函式的名字（具名的幀迴圈）。
 */
const hotCallbackState = {
    meta: {
        type: 'problem',
        docs: { description: '高頻回撥裡不無條件寫狀態（D440）' },
        schema: [],
        messages: { unguarded: 'D440：高頻回撥裡無條件呼叫 {{setter}}()：每幀都會讓元件重渲染。只在值真的變了時寫（加判斷），或改用 ref / MotionValue。' },
    },
    create(context) {
        const sourceCode = context.sourceCode;
        const setters = new Set();
        const hot = new Set();
        const calls = [];
        const isSetter = node => {
            const name = calledName(node);
            if (!name) return false;
            if (node.callee.type === 'Identifier') return setters.has(name);
            // store 的寫入：useXStore.setState(…)、useXStore.getState().setY(…)
            if (name === 'setState') return true;
            return /^set[A-Z]/.test(name) && node.callee.object.type === 'CallExpression' && calledName(node.callee.object) === 'getState';
        };
        const markHot = callback => {
            const fn = functionNodeOf(sourceCode, callback ?? null);
            if (fn) hot.add(fn);
        };
        const guarded = (node, callback) => {
            if (comparingUpdater(node.arguments[0])) return true;
            const ancestors = sourceCode.getAncestors(node);
            for (let i = ancestors.length - 1; i >= 0; i--) {
                const ancestor = ancestors[i];
                if (ancestor === callback) return false;
                if (['IfStatement', 'ConditionalExpression', 'LogicalExpression', 'SwitchCase'].includes(ancestor.type)) return true;
                if (ancestor.type === 'BlockStatement') {
                    const before = ancestor.body.slice(0, ancestor.body.indexOf(ancestors[i + 1] ?? node));
                    if (before.some(statement => statement.type === 'IfStatement' && alwaysExits(statement.consequent))) return true;
                }
            }
            return false;
        };
        const isStoreHook = init => init?.type === 'CallExpression' && /^use[A-Z]\w*Store$/.test(calledName(init) ?? '');
        return {
            VariableDeclarator(node) {
                const init = node.init;
                if (node.id.type === 'ArrayPattern' && init?.type === 'CallExpression' && calledName(init) === 'useState') {
                    const setter = node.id.elements[1];
                    if (setter?.type === 'Identifier') setters.add(setter.name);
                }
                // 從 store 取出來的寫入函式：`const setX = useXStore(s => s.setX)`、`const { setX } = useXStore()`
                if (node.id.type === 'Identifier' && isStoreHook(init) && /^set[A-Z]/.test(node.id.name)) setters.add(node.id.name);
                if (node.id.type === 'ObjectPattern' && isStoreHook(init)) {
                    for (const property of node.id.properties) {
                        if (property.type === 'Property' && property.value.type === 'Identifier' && /^set[A-Z]/.test(property.value.name)) setters.add(property.value.name);
                    }
                }
            },
            CallExpression(node) {
                markHot(hotCallbackOf(node));
                calls.push(node);
            },
            NewExpression(node) {
                if (node.callee.type === 'Identifier' && node.callee.name === 'ResizeObserver') markHot(node.arguments[0]);
            },
            JSXAttribute(node) {
                if (node.name.type === 'JSXIdentifier' && node.name.name === 'onTimeUpdate' && node.value?.type === 'JSXExpressionContainer') {
                    markHot(node.value.expression);
                }
            },
            // 具名的回撥可能定義在註冊之前：全部看完再判斷
            'Program:exit'() {
                for (const node of calls) {
                    if (!isSetter(node)) continue;
                    const callback = sourceCode.getAncestors(node).reverse().find(ancestor => hot.has(ancestor));
                    if (callback && !guarded(node, callback)) {
                        context.report({ node, messageId: 'unguarded', data: { setter: calledName(node) ?? 'set' } });
                    }
                }
            },
        };
    },
};

/** effect 裡註冊、要在 cleanup 裡釋放的東西。setTimeout 是一次性的，不算。 */
const isRegistration = node => {
    if (node.type === 'NewExpression') return node.callee.type === 'Identifier' && /^(Resize|Intersection|Mutation|Performance)Observer$/.test(node.callee.name);
    if (node.type !== 'CallExpression') return false;
    const name = calledName(node);
    return name === 'requestAnimationFrame' || name === 'setInterval' || name === 'addEventListener' || name === 'subscribe' || name === 'observe';
};

/**
 * D441：useEffect / useLayoutEffect 裡註冊了幀回撥、定時器、監聽、觀察器、訂閱，就要返回 cleanup 釋放
 * （frontend-runtime-guardrails；#304、#568、#987）。表示式寫法的箭頭函式（直接返回註冊的結果）算有返回。
 */
const effectCleanup = {
    meta: {
        type: 'problem',
        docs: { description: 'effect 裡註冊的東西要在 cleanup 裡釋放（D441）' },
        schema: [],
        messages: { missing: 'D441：effect 裡註冊了 {{what}}，卻沒有返回 cleanup：元件解除安裝後它還在跑。返回一個函式，在裡面釋放它。' },
    },
    create(context) {
        const visitorKeys = context.sourceCode.visitorKeys;
        return {
            CallExpression(node) {
                const name = calledName(node);
                if (name !== 'useEffect' && name !== 'useLayoutEffect') return;
                const effect = node.arguments[0];
                if (!effect || !/Function/.test(effect.type) || effect.body.type !== 'BlockStatement') return;
                let registration = null;
                const returns = [];
                const walk = (child, top) => {
                    if (!child || typeof child.type !== 'string') return;
                    if (!top && /Function/.test(child.type)) return;
                    if (!registration && isRegistration(child)) registration = child;
                    if (child.type === 'ReturnStatement') returns.push(child);
                    for (const key of visitorKeys[child.type] ?? []) {
                        const value = child[key];
                        if (Array.isArray(value)) value.forEach(item => walk(item, false));
                        else walk(value, false);
                    }
                };
                walk(effect.body, true);
                // 註冊之後（或者註冊本身就在 return 裡：`return store.subscribe(…)`）的某個 return 交回了能釋放的東西
                // （函式、變數、呼叫結果）；`return;`、`return undefined;`、`return null;` 和註冊之前的提前返回不算
                const returnsCleanup = registration && returns.some(statement => statement.range[1] > registration.range[0]
                    && statement.argument && statement.argument.type !== 'Literal'
                    && !(statement.argument.type === 'Identifier' && statement.argument.name === 'undefined')
                    && statement.argument.type !== 'UnaryExpression');
                if (registration && !returnsCleanup) {
                    const what = registration.type === 'NewExpression' ? `new ${registration.callee.name}` : `${calledName(registration)}()`;
                    context.report({ node: registration, messageId: 'missing', data: { what } });
                }
            },
        };
    },
};

/** 介面文字：含兩個以上字母或漢字。純符號、數字、單個字母不算。 */
const HUMAN_TEXT = /[A-Za-z぀-ヿ一-鿿]{2,}/;
const TEXT_ATTRIBUTES = new Set(['title', 'aria-label', 'placeholder', 'alt', 'aria-description']);
/** 網址、主機名、IP、主機:埠（位址列的示例值，#689 演習的 `localhost:8765`）：不翻譯。 */
const ADDRESS = /^(?:[a-z][\w+.-]*:\/\/\S+|(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|[\w-]+(?:\.[\w-]+)+)(?::\d+)?(?:\/\S*)?)$/i;
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * D443：JSX 文本和 title、aria-label、placeholder、alt 裡的字面文字儘量走 i18n（t()），每個語言檔案一起加（docs/repository-layout.md）。
 * warning，不阻斷。品牌名、產品名、單位寫進 allow：文字裡去掉它們以後不剩別的字才算沒問題（`OpenSubsonic (` 也認）。
 */
const uiLiteralText = {
    meta: {
        type: 'suggestion',
        docs: { description: '界面文字走 i18n（D443）' },
        schema: [{ type: 'object', properties: { allow: { type: 'array', items: { type: 'string' } } }, additionalProperties: false }],
        messages: { literal: 'D443：界面文字“{{text}}”寫死在程式碼裡：最好走 t()，src/i18n/locales 下每個語言檔案一起加。' },
    },
    create(context) {
        const allowed = [...(context.options[0]?.allow ?? [])].sort((a, b) => b.length - a.length);
        const names = allowed.length > 0 ? new RegExp(`(?<![A-Za-z])(?:${allowed.map(escapeRegExp).join('|')})(?![A-Za-z])`, 'g') : null;
        const check = (node, raw) => {
            const text = raw.replace(/\s+/g, ' ').trim();
            if (!text || ADDRESS.test(text)) return;
            if (!HUMAN_TEXT.test(names ? text.replace(names, ' ') : text)) return;
            context.report({ node, messageId: 'literal', data: { text: text.length > 30 ? `${text.slice(0, 30)}…` : text } });
        };
        return {
            JSXText(node) { check(node, node.value); },
            JSXAttribute(node) {
                const name = node.name.type === 'JSXIdentifier' ? node.name.name : null;
                if (!name || !TEXT_ATTRIBUTES.has(name)) return;
                if (node.value?.type === 'Literal' && typeof node.value.value === 'string') check(node.value, node.value.value);
            },
        };
    },
};

export default {
    meta: { name: 'dedicatus' },
    rules: {
        'no-icon-libraries': noIconLibraries,
        'log-module-prefix': logModulePrefix,
        'log-error-object': logErrorObject,
        'credential-write-sites': credentialWriteSites,
        'restricted-apis': restrictedApis,
        'registered-sites': registeredSites,
        'preload-window-isolation': preloadWindowIsolation,
        'window-rebuild-handoff': windowRebuildHandoff,
        'error-text-in-ui': errorTextInUi,
        'stale-after-await': staleAfterAwait,
        'hot-callback-state': hotCallbackState,
        'effect-cleanup': effectCleanup,
        'ui-literal-text': uiLiteralText,
    },
};
