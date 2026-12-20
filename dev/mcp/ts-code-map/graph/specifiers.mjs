// dev/mcp/ts-code-map/graph/specifiers.mjs

/**
 * 讀出一個檔案裡 import / export 的模組說明符：靜態 import（含 `import type` 和只為副作用的
 * `import 'x'`）、`export ... from` / `export type ... from`、動態 `import('x')`，
 * 以及型別位置的 `typeof import('x')`、`import('x').T`。
 *
 * 以前是逐行正則（`[^;\n]*?`），寫成多行的 `import {\n  a,\n} from '...'` 整條進不了模組圖，
 * 分層檢查也就看不見經由它的依賴。現在先切詞再按詞讀語句：換行只是空白，
 * 註釋、字串、模板串里長得像 import 的文字也不會再被當成依賴。
 *
 * 切詞是自己寫的，沒用 TypeScript：codemap-sync workflow 不裝依賴，生成器只能用 Node 內建模組；
 * 而且 TS 7 的 npm 包裡 parser 在 Go 二進位制那邊，JS 端只有標著 unstable 的 scanner
 * （碰到 `#000` 這種 `#` 還會原地死迴圈）。import / export 的形狀固定，切出詞就夠讀了。
 */

/** 詞的種類。模板串按 `${` 切段：OPEN 段後面跟表示式，CLOSE 段和完整的模板串一樣收尾一個表示式。 */
const EOF = 0;
const NAME = 1; // 識別符號和關鍵字
const STRING = 2;
const TEMPLATE = 3; // 沒有 `${}` 的完整模板串
const TEMPLATE_OPEN = 4; // 以 `${` 結尾的一段
const TEMPLATE_CLOSE = 5; // `}` 之後、以反引號結尾的最後一段
const NUMBER = 6;
const REGEX = 7;
const PUNCT = 8;

/** 花括號棧裡的兩種開口：普通的 `{`，和模板串裡的 `${`（它的 `}` 之後接著讀模板）。 */
const BRACE = 0;
const SUBSTITUTION = 1;

/** 關鍵字裡只有這些後面跟的是表示式；別的（`this`、`null`，以及常被當名字用的 `type`、`from`……）按名字算。 */
const KEYWORDS_BEFORE_EXPRESSION = new Set([
    'await', 'case', 'delete', 'do', 'else', 'in', 'instanceof', 'new', 'return', 'throw', 'typeof', 'void', 'yield',
]);

/** 收尾一個表示式的符號，後面的 `/` 是除號。 */
const PUNCT_ENDS_EXPRESSION = new Set([')', ']', '}', '++', '--']);

const JSX_FILE = /\.[jt]sx$/;

const isLineBreak = ch => ch === 10 || ch === 13 || ch === 0x2028 || ch === 0x2029;
const isSpace = ch => ch === 32 || (ch >= 9 && ch <= 13) || ch === 0xa0 || ch === 0xfeff || ch === 0x1680
    || (ch >= 0x2000 && ch <= 0x200a) || ch === 0x2028 || ch === 0x2029 || ch === 0x202f || ch === 0x205f
    || ch === 0x3000;
const isDigit = ch => ch >= 48 && ch <= 57;
/** 名字裡的字元，放得很寬：ASCII 字母數字、`_`、`$`、轉義用的 `\`，以及所有非 ASCII 字元（JSX 裡的中文也就切成名字）。 */
const isNamePart = ch => (ch >= 97 && ch <= 122) || (ch >= 65 && ch <= 90) || isDigit(ch)
    || ch === 95 || ch === 36 || ch === 92 || (ch >= 0x80 && !isSpace(ch));

/**
 * 一個檔案裡的全部模組說明符，按出現順序。
 * `typeOnly`：語句級的 `import type` / `export type` 和型別位置的 `import('x')`，執行時不存在；
 * `{ type A }` 這種逐個標的不算。
 * `dynamic`：真的動態 `import('x')`，bundler 會切成獨立 chunk。
 *
 * @param {string} text 原始碼
 * @param {string} [file] 檔案路徑，只用來判斷 `</` 是不是 JSX 的閉合標籤
 * @returns {{ specifier: string, typeOnly: boolean, dynamic: boolean }[]}
 */
export function scanModuleSpecifiers(text, file = '') {
    const jsx = JSX_FILE.test(file);
    const end = text.length;
    const braces = [];
    const found = [];
    let pos = 0;
    let kind = EOF;
    let value = '';
    let previousKind = EOF;
    let previousValue = '';

    const lineEndFrom = from => {
        let at = from;
        while (at < end && !isLineBreak(text.charCodeAt(at))) at++;
        return at;
    };

    /**
     * `/` 是除號還是正則的開頭，看前一個詞：名字、字面量、`)`、`]`、`}` 後面是除號，其餘位置是正則。
     * 分不清的話，`/\/*$/` 裡的 `/*` 會被當成塊註釋的開頭，把後面的程式碼連同 import 一起吞掉。
     */
    const regexMayStart = () => {
        if (previousKind === NAME) return KEYWORDS_BEFORE_EXPRESSION.has(previousValue);
        if (previousKind === PUNCT) return !PUNCT_ENDS_EXPRESSION.has(previousValue);
        return previousKind === EOF || previousKind === TEMPLATE_OPEN;
    };

    const readQuoted = quote => {
        const start = ++pos;
        while (pos < end) {
            const ch = text.charCodeAt(pos);
            if (ch === quote || isLineBreak(ch)) break; // 沒收尾的字串只到行尾
            if (ch !== 92) pos++;
            else pos += text.charCodeAt(pos + 1) === 13 && text.charCodeAt(pos + 2) === 10 ? 3 : 2; // `\` 轉義；`\` 加 CRLF 是續行
        }
        value = text.slice(start, Math.min(pos, end));
        if (text.charCodeAt(pos) === quote) pos++;
        kind = STRING;
    };

    /** 從反引號或 `${...}` 的 `}` 之後讀模板串，讀到反引號或下一個 `${` 為止。 */
    const readTemplate = first => {
        const start = pos;
        while (pos < end) {
            const ch = text.charCodeAt(pos);
            if (ch === 96) {
                value = text.slice(start, pos++);
                kind = first ? TEMPLATE : TEMPLATE_CLOSE;
                return;
            }
            if (ch === 36 && text.charCodeAt(pos + 1) === 123) {
                pos += 2;
                braces.push(SUBSTITUTION);
                kind = TEMPLATE_OPEN;
                value = '';
                return;
            }
            pos += ch === 92 ? 2 : 1;
        }
        value = text.slice(start, end);
        pos = end;
        kind = first ? TEMPLATE : TEMPLATE_CLOSE;
    };

    const readRegex = () => {
        let inClass = false;
        pos++;
        while (pos < end) {
            const ch = text.charCodeAt(pos);
            if (isLineBreak(ch)) break; // 正則不跨行，沒收尾的只到行尾
            pos++;
            if (ch === 92) {
                if (pos < end && !isLineBreak(text.charCodeAt(pos))) pos++;
            } else if (ch === 91) {
                inClass = true;
            } else if (ch === 93) {
                inClass = false;
            } else if (ch === 47 && !inClass) {
                break;
            }
        }
        while (pos < end && isNamePart(text.charCodeAt(pos))) pos++; // 標誌位
        kind = REGEX;
        value = '';
    };

    const readPunct = ch => {
        if (ch === 125 && braces.pop() === SUBSTITUTION) {
            pos++;
            readTemplate(false);
            return;
        }
        if (ch === 123) braces.push(BRACE);
        const after = text.charCodeAt(pos + 1);
        let length = 1;
        if (ch === 46 && after === 46 && text.charCodeAt(pos + 2) === 46) length = 3; // ...
        else if (ch === 63 && after === 46 && !isDigit(text.charCodeAt(pos + 2))) length = 2; // `?.`；`a?.5:b` 是三元
        else if ((ch === 43 || ch === 45) && after === ch) length = 2; // ++ --
        else if (ch === 60 && after === 47 && jsx && text.charCodeAt(pos + 2) !== 42) length = 2; // JSX 的 `</`，`/` 不開正則
        value = length === 1 ? text[pos] : text.slice(pos, pos + length);
        pos += length;
        kind = PUNCT;
    };

    /** 讀下一個詞，跳過空白和註釋。 */
    const next = () => {
        previousKind = kind;
        previousValue = value;
        while (pos < end) {
            const ch = text.charCodeAt(pos);
            if (isSpace(ch)) {
                pos++;
                continue;
            }
            const after = text.charCodeAt(pos + 1);
            if (ch === 47) {
                if (after === 47) {
                    pos = lineEndFrom(pos + 2);
                    continue;
                }
                if (after === 42) {
                    const close = text.indexOf('*/', pos + 2);
                    pos = close < 0 ? end : close + 2;
                    continue;
                }
                if (regexMayStart()) {
                    readRegex();
                    return;
                }
                pos += after === 61 ? 2 : 1; // `/=` 和 `/` 一樣是除法
                kind = PUNCT;
                value = '/';
                return;
            }
            if (ch === 39 || ch === 34) {
                readQuoted(ch);
            } else if (ch === 96) {
                pos++;
                readTemplate(true);
            } else if (isDigit(ch) || (ch === 46 && isDigit(after))) {
                // 1.5、0xff、1_000、10n 都只是一個數，寬鬆地連著讀
                pos++;
                while (pos < end && (isNamePart(text.charCodeAt(pos)) || text.charCodeAt(pos) === 46)) pos++;
                kind = NUMBER;
                value = '';
            } else if (isNamePart(ch) || (ch === 35 && isNamePart(after) && !isDigit(after))) {
                // `#x` 私有名連著 `#` 一起讀，`this.#import` 就不會被當成 import 語句
                const start = pos++;
                while (pos < end && isNamePart(text.charCodeAt(pos))) pos++;
                value = text.slice(start, pos);
                kind = NAME;
            } else {
                readPunct(ch);
            }
            return;
        }
        kind = EOF;
        value = '';
    };

    /** 往後讀幾個詞做判斷，讀完退回原處。 */
    const lookAhead = read => {
        const saved = { pos, kind, value, previousKind, previousValue, braces: [...braces] };
        const result = read();
        ({ pos, kind, value, previousKind, previousValue } = saved);
        braces.splice(0, braces.length, ...saved.braces);
        return result;
    };

    const isWord = word => kind === NAME && value === word;
    const isPunct = mark => kind === PUNCT && value === mark;
    const record = (typeOnly, dynamic) => found.push({ specifier: value, typeOnly, dynamic });

    /** 跳過從當前 `<` 開始的一段型別引數；`=>` 裡的 `>` 不算收尾。 */
    const skipTypeArguments = () => {
        let depth = 0;
        do {
            if (isPunct('<')) depth++;
            else if (isPunct('>') && !(previousKind === PUNCT && previousValue === '=')) depth--;
            next();
        } while (depth > 0 && kind !== EOF);
    };

    /**
     * 當前詞是 `import(` 後面的字串，看它怎麼用：
     * - `'type'`：後面接 `.名字` 而不是呼叫（`import('./x').T`、`import('./x').A.B<C>[]`），這是 TS 的型別寫法，
     *   只在編譯期存在；執行時對 import() 返回的 Promise 取屬性沒有意義。
     * - `'dynamic'`：真的動態 import，包括 `.then(...)`、`.then?.(...)`、`.then<T>(...)` 這些呼叫，和帶 options 的寫法。
     * - `null`：拼出來的路徑（`'./x/' + name`），不是確定的模組。
     */
    const importUsage = () => lookAhead(() => {
        next();
        if (isPunct(',')) return 'dynamic';
        if (!isPunct(')')) return null;
        next();
        if (!isPunct('.')) return 'dynamic';
        while (isPunct('.')) {
            next();
            if (kind !== NAME) return 'dynamic';
            next();
        }
        if (isPunct('<')) skipTypeArguments();
        if (isPunct('?.')) next();
        return isPunct('(') ? 'dynamic' : 'type';
    });

    /**
     * 讀 `from` 前面的子句，讀到 `from '...'` 就記一條。子句只由名字、`{ ... }`、`,`、`*`、`as` 組成，
     * 碰到別的詞就說明這不是 import / export 宣告（比如物件字面量裡的 `import:` 鍵），放棄。
     */
    const readClause = typeOnly => {
        while (kind !== EOF) {
            if (isWord('from')) {
                next();
                if (kind === STRING) {
                    record(typeOnly, false);
                    next();
                    return;
                }
                continue; // `import from from './x'`：前一個 `from` 是繫結的名字
            }
            if (isPunct('{')) {
                // 花括號裡是名字、`as`、`type`、`,`，以及 ES2022 的字串名 `{ 'a-b' as ab }`
                next();
                while (!isPunct('}')) {
                    if (kind !== NAME && kind !== STRING && !isPunct(',')) return;
                    next();
                }
                next();
                // `}` 後面只能是 `from`；不寫分號時 `export { a }` 的下一行可能就是另一條 import，不能接著讀
                if (!isWord('from')) return;
                continue;
            }
            const isName = kind === NAME && value !== 'import' && value !== 'export';
            const isStringName = kind === STRING && previousKind === NAME && previousValue === 'as'; // `export * as 'a-b' from`
            if (!isName && !isStringName && !isPunct(',') && !isPunct('*')) return;
            next();
        }
    };

    /** `type` 是修飾詞還是預設匯入的名字：`import type { A }`、`import type A from` 是前者，`import type from './x'` 是後者。 */
    const typeIsModifier = () => lookAhead(() => {
        next();
        if (kind === PUNCT) return value === '{' || value === '*';
        if (kind !== NAME) return false;
        if (value !== 'from') return true;
        next();
        return kind !== STRING; // `import type from from './x'`
    });

    const readImport = () => {
        const typeQuery = previousKind === NAME && previousValue === 'typeof'; // `typeof import('./x')` 也是型別寫法
        next();
        if (isPunct('(')) {
            next();
            if (kind !== STRING && kind !== TEMPLATE) return;
            const usage = importUsage();
            if (usage) record(typeQuery || usage === 'type', !typeQuery && usage === 'dynamic');
            next();
            return;
        }
        if (isPunct('.')) return; // import.meta
        if (kind === STRING) { // import './x'
            record(false, false);
            next();
            return;
        }
        let typeOnly = false;
        if (isWord('type') && typeIsModifier()) {
            typeOnly = true;
            next();
        }
        readClause(typeOnly);
    };

    const readExport = () => {
        next();
        let typeOnly = false;
        if (isWord('type')) {
            const reExports = lookAhead(() => {
                next();
                return isPunct('{') || isPunct('*');
            });
            if (!reExports) return; // `export type X = ...`
            typeOnly = true;
            next();
        }
        if (isPunct('{') || isPunct('*')) readClause(typeOnly);
    };

    if (text.startsWith('#!')) pos = lineEndFrom(2);
    next();
    while (kind !== EOF) {
        // `obj.import(...)`、`x?.export` 是屬性，不是語句
        const isMember = previousKind === PUNCT && (previousValue === '.' || previousValue === '?.');
        if (isWord('import') && !isMember) readImport();
        else if (isWord('export') && !isMember) readExport();
        else next();
    }
    return found;
}
