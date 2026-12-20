import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    CREDENTIAL_KEYS,
    CREDENTIAL_OBJECT_FACTORIES,
    CREDENTIAL_OBJECTS,
    CREDENTIAL_PAGE_STORE_CALLS,
    CREDENTIAL_STORAGE_KEY_CALLS,
    CREDENTIAL_WRITE_CALLS,
    CREDENTIAL_WRITERS,
} from '../../../dev/dedicatus/credentialWriters.mjs';
import plugin from '../../../dev/dedicatus/eslint/plugin.mjs';
import { codeForMessage, toFindings } from '../../../dev/dedicatus/eslint/run.mjs';
import { platformWordPattern, readSourcePlatforms } from '../../../dev/dedicatus/eslint/sourcePlatforms.mjs';

// test/unit/dedicatus/eslintRules.test.ts
// Dedicatus 的 ESLint 部分：規則 id 和訊息換成程式碼（不依賴 ESLint，單測任務裡照常跑）；
// 專案約定規則（D412 圖示庫、D413 日誌字首、D414 只交 message、D604 憑據寫入點）用 ESLint 的 RuleTester 跑，
// 需要隔離的 lint 環境（npm run lint:install），沒裝時跳過——CI 的 Lint 任務裝了它，在那裡跑。

const RUNTIME = path.resolve(__dirname, '../../../dev/dedicatus/lint/package.json');
type RuleTesterClass = {
    new (config: object): { run: (name: string, rule: unknown, tests: object) => void };
    describe: unknown;
    it: unknown;
    itOnly: unknown;
};

const hasRuntime = existsSync(path.resolve(__dirname, '../../../dev/dedicatus/lint/node_modules/eslint'));
/**
 * 裝了 ESLint 隔離環境才註冊這一組。不能用 describe.skipIf：vitest 跳過一組時仍會執行它的回撥（為了收集裡面的測試），
 * 回撥開頭解析 eslint 就會拋錯。單測任務沒裝這個環境，這些用例在 CI 的 Lint 任務裡跑。
 */
const describeWithLintRuntime = (name: string, body: () => Promise<void>) => {
    if (hasRuntime) describe(name, body);
    else describe.skip(name, () => { it.skip('需要先 npm run lint:install', () => undefined); });
};

describe('dedicatus eslint code mapping', () => {
    it('maps rule ids, code-prefixed messages and directive problems to codes', () => {
        expect(codeForMessage({ ruleId: '@typescript-eslint/no-floating-promises', message: 'x' })).toBe('D401');
        expect(codeForMessage({ ruleId: 'no-restricted-syntax', message: 'D410：不用系统 <select>' })).toBe('D410');
        expect(codeForMessage({ ruleId: '@typescript-eslint/no-unnecessary-boolean-literal-compare', message: 'x' })).toBe('D490');
        // 多餘的條件判斷單獨編號，是 warning（2026-11-08）
        expect(codeForMessage({ ruleId: '@typescript-eslint/no-unnecessary-condition', message: 'x' })).toBe('D491');
        expect(codeForMessage({ ruleId: null, message: "Unused eslint-disable directive (no problems were reported from 'x')." })).toBe('D420');
        expect(codeForMessage({ ruleId: 'foo/bar', message: "Definition for rule 'foo/bar' was not found." })).toBe('D420');
        expect(codeForMessage({ ruleId: null, fatal: true, message: 'Parsing error' })).toBe('D004');
    });

    it('turns ESLint results into findings with repo-relative paths and stripped code prefixes', () => {
        const root = path.resolve('/repo');
        const findings = toFindings(root, [{
            filePath: path.join(root, 'src', 'a.tsx'),
            messages: [{ ruleId: 'no-restricted-syntax', message: 'D410：不用系统 <select>', line: 3, column: 5 }],
        }]);
        expect(findings).toEqual([{
            code: 'D410', file: 'src/a.tsx', line: 3, column: 5, rule: 'no-restricted-syntax',
            message: '不用系统 <select>', key: 'D410:src/a.tsx:3:5:no-restricted-syntax',
        }]);
    });
});

describe('dedicatus credential writers registry', () => {
    it('names only functions that still exist in the registered files', () => {
        const root = path.resolve(__dirname, '../../..');
        for (const [file, functions] of Object.entries(CREDENTIAL_WRITERS)) {
            const text = readFileSync(path.join(root, file), 'utf8');
            for (const name of Object.keys(functions)) {
                const defined = new RegExp(`(?:function\\s+|(?:const|let|var)\\s+)${name}\\b|^\\s*(?:async\\s+)?${name}\\s*\\(`, 'm');
                expect(defined.test(text), `${file} 里找不到登记的 ${name}`).toBe(true);
            }
        }
    });
});

describe('D124 platform ids and names from sources/*/mod.json', () => {
    it('reads the mod id, the source ids and every name, without the generic last word', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'd124-'));
        try {
            mkdirSync(path.join(root, 'sources/radioStar'), { recursive: true });
            mkdirSync(path.join(root, 'sources/_shared'), { recursive: true });
            writeFileSync(path.join(root, 'sources/radioStar/mod.json'), JSON.stringify({
                id: 'radio-star', name: '星河音乐', sources: [{ id: 'radioStar', name: { 'zh-CN': '星河音乐', en: 'Radio Star Music' } }, { id: 'rs', name: { en: 'RS Music' } }],
            }));
            expect(readSourcePlatforms(root)).toEqual({ ids: ['radio-star', 'radioStar', 'rs'], names: ['RS Music', 'Radio Star', '星河'] });
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    it('matches an id or a name as a word of its own, in any case, and in camelCase', () => {
        const pattern = new RegExp(platformWordPattern({ ids: ['radio-star', 'radioStar', 'rs'], names: ['RS Music', 'Radio Star', '星河'] }));
        for (const text of ['radioStar', 'RADIOSTAR_LIMIT', 'radiostarLogin', 'the rs source', 'Radio  Star', '打开星河']) expect(pattern.test(text), text).toBe(true);
        for (const text of ['radioStarter', 'users', 'first', 'radio', 'star']) expect(pattern.test(text), text).toBe(false);
        // esquery 的 /…/ 里不能有斜杠
        expect(pattern.source).not.toContain('/');
    });
});

describeWithLintRuntime('dedicatus eslint rules', async () => {
    const eslintEntry = createRequire(RUNTIME).resolve('eslint');
    // eslint 只裝在隔離環境裡，根目錄的 tsc 解析不到它的型別：這裡只描述用到的那一點。
    const { RuleTester } = await import(pathToFileURL(eslintEntry).href) as { RuleTester: RuleTesterClass };
    RuleTester.describe = describe;
    RuleTester.it = it;
    RuleTester.itOnly = it.only;
    const tester = new RuleTester({ languageOptions: { ecmaVersion: 'latest', sourceType: 'module' } });

    tester.run('dedicatus/no-icon-libraries', plugin.rules['no-icon-libraries'], {
        valid: ["import { Play } from 'lucide-react';", "import x from 'react';"],
        invalid: [
            { code: "import { FaPlay } from 'react-icons/fa';", errors: [{ messageId: 'forbidden' }] },
            { code: "import { IconPlayerPlay } from '@tabler/icons-react';", errors: [{ messageId: 'forbidden' }] },
            { code: "const icons = await import('@heroicons/react/24/solid');", errors: [{ messageId: 'forbidden' }] },
        ],
    });

    tester.run('dedicatus/log-module-prefix', plugin.rules['log-module-prefix'], {
        valid: [
            "console.warn('[Playback] 切歌失败', error);",
            'console.info(`[Omni] ${count} 首`);',
            'console.log(value);',
            'console.table(rows);',
            'console.log(`::error title=D102::${message}`);',
        ],
        invalid: [
            { code: "console.warn('切歌失败', error);", errors: [{ messageId: 'missing' }] },
            { code: 'console.error(`failed: ${x}`);', errors: [{ messageId: 'missing' }] },
            { code: "console.log('[ ] not a module');", errors: [{ messageId: 'missing' }] },
        ],
    });

    tester.run('dedicatus/log-error-object', plugin.rules['log-error-object'], {
        valid: [
            "try { run(); } catch (error) { console.warn('[A] failed', error); }",
            'try { run(); } catch (error) { const message = error.message; show(message); }',
            "console.warn('[A]', result.message);",
        ],
        invalid: [
            { code: "try { run(); } catch (error) { console.warn('[A] failed', error.message); }", errors: [{ messageId: 'messageOnly' }] },
            { code: 'try { run(); } catch (e) { console.error(`[A] failed: ${e.message}`); }', errors: [{ messageId: 'messageOnly' }] },
        ],
    });

    // D604 用真實的登記表跑：#1104 修復前的兩段寫法（處理每個響應的函式直接改寫登入賬號）都要被擋住。
    const credentialOptions = [{
        keys: CREDENTIAL_KEYS,
        calls: CREDENTIAL_WRITE_CALLS,
        objects: CREDENTIAL_OBJECTS,
        objectFactories: CREDENTIAL_OBJECT_FACTORIES,
        storageKeyCalls: CREDENTIAL_STORAGE_KEY_CALLS,
        pageStoreCalls: CREDENTIAL_PAGE_STORE_CALLS,
        writers: CREDENTIAL_WRITERS,
    }];
    const inRepo = (file: string) => path.join(process.cwd(), file);
    const transport = inRepo('sources/kugou/core/kugouTransport.ts');
    const bridge = inRepo('sources/kugou/main/kugouApiBridge.cjs');
    tester.run('dedicatus/credential-write-sites', plugin.rules['credential-write-sites'], {
        valid: [
            {
                filename: transport,
                options: credentialOptions,
                code: [
                    'const rememberConfirmedSignIn = (signIn) => {',
                    "    writeProviderSessionValue('kugou', 'token', signIn.token);",
                    "    writeProviderSessionValue('kugou', 'userid', signIn.userId);",
                    '};',
                    "const rememberSessionCookies = (entries) => writeProviderSessionValue('kugou', 'cookie', entries.join('; '));",
                    "const persistWebSession = (operation, response) => { rememberSessionCookies(entries); writeProviderSessionValue('kugou', 'dfid', dfid); };",
                ].join('\n'),
            },
            {
                filename: bridge,
                options: credentialOptions,
                code: [
                    'const adoptConfirmedSignIn = (sessionCookies, data) => { sessionCookies.token = String(data.token); sessionCookies.userid = String(data.userid); };',
                    'const rememberDeviceCookie = (sessionCookies, name, value) => { sessionCookies[name] = value; };',
                    'const mergeResponseSession = (operation, result) => {',
                    '    result.cookie.forEach(entry => { const parsed = parse(entry); rememberDeviceCookie(sessionCookies, parsed[0], parsed[1]); });',
                    '    if (data?.dfid) sessionCookies.dfid = String(data.dfid);',
                    '};',
                ].join('\n'),
            },
            // 會話物件的名字只在登記的檔案裡認：別處叫 cookies 的變數和登入會話無關
            { filename: inRepo('src/utils/cookieParse.ts'), options: credentialOptions, code: 'const parse = (k, v) => { const cookies = {}; cookies[k] = v; cookies.token = v; return cookies; };' },
            // 音源模組的頁面儲存裡不算憑據的鍵（裝置 id），和別的物件的 set（Map）
            {
                filename: inRepo('sources/demo/client/demoTransport.ts'),
                options: credentialOptions,
                code: "const f = (folium, id) => { folium.sources.pageStore('demo').set('device_id', id); new Map().set('token', 1); };",
            },
            // 不算憑據的鍵（匿名會話、裝置 id）哪裡都能寫
            { filename: inRepo('sources/netease/core/netease.ts'), options: credentialOptions, code: "const f = () => writeProviderSessionValue('netease', 'anonymous_cookie', c);" },
        ],
        invalid: [
            {
                // 整個換掉會話物件，以及先聲明後賦值的別名
                filename: bridge,
                options: credentialOptions,
                code: [
                    'const mergeResponseSession = (data) => {',
                    '    cookies = { ...cookies, token: String(data.token) };',
                    '    sessionCookies = { ...sessionCookies, userid: data.userid };',
                    '    let jar;',
                    '    jar = ensureCookies();',
                    '    jar.token = data.token;',
                    '    cookies = data.cookies;',
                    '};',
                ].join('\n'),
                errors: Array.from({ length: 4 }, () => ({ messageId: 'unregistered' })),
            },
            {
                // #1104 修復前的 kugouTransport：每個響應都把 cookie、token、userid 寫進會話（三處都要報）
                filename: transport,
                options: credentialOptions,
                code: [
                    'const persistWebSession = (response) => {',
                    "    if (cookies) writeProviderSessionValue('kugou', 'cookie', cookies);",
                    '    const payload = response?.data || response;',
                    "    if (payload?.token) writeProviderSessionValue('kugou', 'token', String(payload.token));",
                    "    if (payload?.userid) writeProviderSessionValue('kugou', 'userid', String(payload.userid));",
                    '};',
                ].join('\n'),
                errors: [{ messageId: 'unregistered' }, { messageId: 'unregistered' }, { messageId: 'unregistered' }],
            },
            {
                // #1104 修復前的橋接層：mergeResponseSession 處理每一個響應，也直接改寫賬號
                filename: bridge,
                options: credentialOptions,
                code: [
                    'const mergeResponseSession = (result) => {',
                    '    if (data?.token) sessionCookies.token = String(data.token);',
                    '    if (data?.userid ?? data?.user_id) sessionCookies.userid = String(data.userid ?? data.user_id);',
                    '};',
                ].join('\n'),
                errors: [{ messageId: 'unregistered' }, { messageId: 'unregistered' }],
            },
            {
                // #1104 修復前的橋接層還有一條路：cookie 迴圈把響應裡的 token、userid cookie 原樣寫進會話
                filename: bridge,
                options: credentialOptions,
                code: 'const mergeResponseSession = (result) => { result.cookie.forEach(entry => { const parsed = parse(entry); sessionCookies[parsed[0]] = parsed[1]; }); };',
                errors: [{ messageId: 'unregistered' }],
            },
            {
                // #1104 修復前的桌面版賬號提示：任何響應裡的 userid 都寫進去
                filename: transport,
                options: credentialOptions,
                code: "const persistElectronAccountHint = (operation, response) => { const userId = response?.data?.userid; if (userId) writeProviderSessionValue('kugou', 'userid', String(userId)); };",
                errors: [{ messageId: 'unregistered' }],
            },
            {
                // 登記了 * 的函式照樣不能直接寫 token
                filename: bridge,
                options: credentialOptions,
                code: 'const rememberDeviceCookie = (sessionCookies, name, value) => { sessionCookies[name] = value; sessionCookies.token = value; };',
                errors: [{ messageId: 'unregistered' }],
            },
            {
                // 會話物件的別名、工廠函式的返回值、Object.assign、沒有插值的模板字串鍵
                filename: bridge,
                options: credentialOptions,
                code: [
                    'const mergeResponseSession = (data) => {',
                    '    const jar = ensureCookies();',
                    '    jar.userid = data.userid;',
                    '    ensureCookies().token = data.token;',
                    '    cookies.user_id = data.user_id;',
                    '    Object.assign(sessionCookies, { token: data.token, dfid: data.dfid });',
                    '    sessionCookies[`userid`] = data.userid;',
                    '};',
                ].join('\n'),
                errors: Array.from({ length: 5 }, () => ({ messageId: 'unregistered' })),
            },
            {
                // 改名匯入、直接寫 localStorage、類欄位
                filename: transport,
                options: credentialOptions,
                code: [
                    "import { writeProviderSessionValue as remember } from '../providerStorage';",
                    "const everyAnswer = (r) => remember('kugou', 'token', r.token);",
                    "const direct = (r) => localStorage.setItem(getProviderSessionKey('kugou', 'userid'), r.userid);",
                    "class Session { keep = (r) => writeProviderSessionValue('kugou', 'cookie', r.cookie); }",
                ].join('\n'),
                errors: Array.from({ length: 3 }, () => ({ messageId: 'unregistered' })),
            },
            {
                // 沒登記的檔案、鍵在執行時才知道
                filename: inRepo('src/services/onlineMusic/qq/qqLists.ts'),
                options: credentialOptions,
                code: "const keep = (key, value) => writeProviderSessionValue('qq', key, value);",
                errors: [{ messageId: 'unregistered' }],
            },
            {
                // Folium 2.0 S5：音源模組 client 的同步頁面儲存，直接鏈著寫、存進變數再寫，鍵在執行時才知道
                filename: inRepo('sources/demo/client/demoTransport.ts'),
                options: credentialOptions,
                code: [
                    "const everyAnswer = (folium, r) => folium.sources.pageStore('demo').set('token', r.token);",
                    "const keep = (folium, r) => { const store = folium.sources.pageStore('demo'); store.set('cookie', r.cookie); };",
                    "const anyKey = (folium, key, value) => folium.sources.pageStore('demo').set(key, value);",
                ].join('\n'),
                errors: Array.from({ length: 3 }, () => ({ messageId: 'unregistered' })),
            },
        ],
    });
});
