import {
    CREDENTIAL_KEYS,
    CREDENTIAL_OBJECT_FACTORIES,
    CREDENTIAL_OBJECTS,
    CREDENTIAL_PAGE_STORE_CALLS,
    CREDENTIAL_STORAGE_KEY_CALLS,
    CREDENTIAL_WRITE_CALLS,
    CREDENTIAL_WRITERS,
} from './dev/dedicatus/credentialWriters.mjs';
import dedicatus from './dev/dedicatus/eslint/plugin.mjs';
import { REGISTERED_SITES } from './dev/dedicatus/registeredSites.mjs';
import { PLAYBACK_TOKENS } from './dev/dedicatus/playbackTokens.mjs';
import { RESTRICTED_APIS } from './dev/dedicatus/restrictedApis.mjs';
import { WINDOW_REBUILD } from './dev/dedicatus/windowRebuild.mjs';
import { comments, globals, js, reactHooks, stylistic, tseslint } from './dev/dedicatus/lint/plugins.mjs';
// eslint.config.mjs
// Dedicatus 的 ESLint 配置。ESLint 和外掛裝在 dev/dedicatus/lint/ 的隔離環境裡（釘 TypeScript 6.0：
// typescript-eslint 要用編譯器 API，專案用的 TypeScript 7 沒有），根目錄不裝。跑法：npm run lint（先 npm run lint:install）。
// 現有違規記在 eslint-suppressions.json，只減不增；輸出由 dev/dedicatus 換成 D 程式碼（規則到程式碼的對應在 dev/dedicatus/codes.mjs）。

/** 帶型別資訊檢查的 TypeScript：用根 tsconfig（api-ts 用它自己的）。 */
/** 音源模組（sources/）、它們的共用包和測試夾具各有自己的 tsconfig（只對著 mods/folium.d.ts 與 kit），projectService 按最近的那份取。 */
const TYPED = [
    'src/**/*.{ts,tsx}', 'test/**/*.{ts,tsx,mts}', 'dev/**/*.{ts,tsx}', 'api-ts/**/*.ts', 'worker/**/*.ts', '*.ts',
    'sources/**/*.{ts,tsx}', 'packages/folium-source-kit/**/*.ts',
];
/** 測試檔案：型別感知的嚴格規則不管（見下面測試那一段）。 */
const TESTS = ['test/**/*.{ts,tsx,mts}', '**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'];
/** 測試裡也留著的型別感知規則：漏寫 await、await 了不是 Promise 的東西、對陣列用 delete / for-in，都是真 bug。 */
const TEST_KEEP = new Set([
    '@typescript-eslint/no-floating-promises', '@typescript-eslint/no-misused-promises', '@typescript-eslint/await-thenable',
    '@typescript-eslint/no-array-delete', '@typescript-eslint/no-for-in-array',
]);
const rulesOf = configs => Object.assign({}, ...configs.map(config => config.rules ?? {}));
/** strictTypeChecked 比 strict 多出來的規則：要型別資訊的那些（以及被它們替下來的基礎規則）。 */
const TYPE_AWARE_RULES = Object.keys(rulesOf(tseslint.configs.strictTypeChecked)).filter(rule => !(rule in rulesOf(tseslint.configs.strict)));
/** 應用自己的程式碼：日誌規則（docs/repository-layout.md 的“日誌”一節）只管這裡，測試、開發指令碼和 CLI 的輸出不算日誌。 */
const APP_CODE = ['src/**/*.{ts,tsx,js,mjs,cjs}', 'electron/**/*.{ts,js,mjs,cjs}', 'sources/**/*.{ts,tsx,js,mjs,cjs}', 'packages/folium-source-kit/**/*.ts'];
const SCRIPTS = ['**/*.{js,cjs,mjs}'];

export default tseslint.config(
    {
        ignores: [
            '**/node_modules/**', 'dist/**', 'release/**', 'coverage/**', 'test-results/**', 'playwright-report/**',
            // 生成的檔案改源頭不改它（docs/repository-layout.md）
            'mods/**', 'docs/**',
            // 已簽名的模組和測試夾具：簽名覆蓋原始位元組，不能被 --fix 改動
            'test/fixtures/folium-signature/**',
            'sync-server/dist/**', 'build/*/**',
        ],
    },
    {
        linterOptions: { reportUnusedDisableDirectives: 'error' },
    },

    // 所有檔案：風格、抑制註釋、@note 水印
    {
        plugins: { '@stylistic': stylistic, '@eslint-community/eslint-comments': comments, dedicatus },
        rules: {
            '@stylistic/indent': ['error', 4, { SwitchCase: 1 }],
            '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
            '@stylistic/eol-last': ['error', 'always'],
            '@stylistic/linebreak-style': ['error', 'unix'],
            '@eslint-community/eslint-comments/require-description': ['error', { ignore: [] }],
            // `@note Version Control` 水印上方的 eslint-disable 按 docs/repository-layout.md 保留不動：
            // 讓這條規則只認這一個詞條，水印行觸發、被上一行的指令抑制，指令就一直“有效”，不會被判為失效（D420）。
            'no-warning-comments': ['error', { terms: ['@note version control'], location: 'start' }],
            // 專案約定規則在 ESLint 裡都是 error，舊違規才進得了批次抑制；是否阻斷由 Dedicatus 的程式碼級別決定（D413、D414 是 warning）。
            'dedicatus/no-icon-libraries': 'error',
            // 某些 API 只在登記過的地方用（D112、D124、D445、D508、D607、D608、D609…），每條的範圍和例外在登記表裡
            'dedicatus/restricted-apis': ['error', { entries: RESTRICTED_APIS }],
            // 某種寫法只能出現在登記過的檔案或函數里（D121、D120、D310、D442、D514…）
            'dedicatus/registered-sites': ['error', { entries: REGISTERED_SITES }],
            // D610：重建主視窗要帶播放交接快照（只看 electron/main.cjs）
            'dedicatus/window-rebuild-handoff': ['error', WINDOW_REBUILD],
            // D311：播放路徑等待之後要先複核起播令牌再寫狀態（只看登記的播放路徑檔案）
            'dedicatus/stale-after-await': ['error', PLAYBACK_TOKENS],
        },
    },
    {
        files: APP_CODE,
        rules: {
            'dedicatus/log-module-prefix': 'error',
            'dedicatus/log-error-object': 'error',
            // D444：錯誤原文不直接交給介面的提示函式
            'dedicatus/error-text-in-ui': ['error', { notifiers: ['setStatusMessage', 'showStatusMessage', 'showToast', 'pushToast', 'toast', 'setError'] }],
            // D604：賬號憑據只在 dev/dedicatus/credentialWriters.mjs 登記過的函數里寫（#1104 那類問題）
            'dedicatus/credential-write-sites': ['error', {
                keys: CREDENTIAL_KEYS,
                calls: CREDENTIAL_WRITE_CALLS,
                objects: CREDENTIAL_OBJECTS,
                objectFactories: CREDENTIAL_OBJECT_FACTORIES,
                storageKeyCalls: CREDENTIAL_STORAGE_KEY_CALLS,
                pageStoreCalls: CREDENTIAL_PAGE_STORE_CALLS,
                writers: CREDENTIAL_WRITERS,
            }],
        },
    },

    // D605：主程序裡帶 preload 的視窗建好後要過 isolateFirstPartyWindow
    {
        files: ['electron/**/*.{js,cjs,mjs,ts}'],
        rules: { 'dedicatus/preload-window-isolation': 'error' },
    },

    // 指令碼（Node 與瀏覽器兩邊的 JS）
    {
        files: SCRIPTS,
        extends: [js.configs.recommended],
        languageOptions: { ecmaVersion: 'latest', globals: { ...globals.browser, ...globals.node } },
        // 解構時去掉一個欄位（const { a: _a, ...rest } = obj）是常見寫法，不算沒用的變數
        rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
    },
    {
        files: ['**/*.cjs'],
        languageOptions: { sourceType: 'commonjs' },
    },

    // sync-server：有自己的 tsconfig 和依賴，v1 只做不需要型別資訊的檢查
    {
        files: ['sync-server/**/*.ts'],
        extends: [tseslint.configs.strict],
    },

    // 帶型別資訊的 TypeScript：strictTypeChecked 全套，調松兩條（和 React 的寫法衝突、誤報多）
    {
        files: TYPED,
        extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
        languageOptions: {
            parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
            globals: { ...globals.browser, ...globals.node },
        },
        plugins: { 'react-hooks': reactHooks },
        rules: {
            '@typescript-eslint/no-confusing-void-expression': 'off',
            '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true, allowBoolean: true }],
            '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
            '@typescript-eslint/switch-exhaustiveness-check': 'error',
            // 解構時去掉一個欄位（const { render: _render, ...rest } = tuning）是常見寫法（#1146 演習）
            '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'error',
            'no-restricted-syntax': ['error', {
                selector: "JSXOpeningElement[name.name='select']",
                message: 'D410：不用系统 <select>，设置页用 settings/kit 的 Select，别处用 shared/CustomSelect。',
            }],
        },
    },
    // 測試檔案：型別感知的嚴格規則（no-unsafe-*、require-await、多餘的斷言……）和非空斷言、any 都不管。
    // 2026-11-08 拿 open PR 演習：PR 裡的 D490 九成在測試檔案，舊賬裡測試檔案佔 2.5 萬條；留下 TEST_KEEP 裡抓真 bug 的幾條。
    {
        files: TESTS,
        rules: {
            ...Object.fromEntries(TYPE_AWARE_RULES.filter(rule => !TEST_KEEP.has(rule)).map(rule => [rule, 'off'])),
            '@typescript-eslint/switch-exhaustiveness-check': 'off',
            '@typescript-eslint/no-non-null-assertion': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-invalid-void-type': 'off',
            '@typescript-eslint/no-dynamic-delete': 'off',
        },
    },
    // 熱路徑與介面文案（D440、D441、D443）：只管應用的渲染程序程式碼
    {
        files: ['src/**/*.{ts,tsx}'],
        ignores: ['src/dev/**'],
        rules: {
            'dedicatus/hot-callback-state': 'error',
            'dedicatus/effect-cleanup': 'error',
        },
    },
    {
        files: ['src/**/*.tsx'],
        ignores: ['src/dev/**'],
        rules: {
            // 品牌名、產品名、協議名、單位不翻譯（D443 是 warning，不阻斷）
            'dedicatus/ui-literal-text': ['error', { allow: [
                'Folia', 'Folium', 'Bravais', 'Lattice', 'Navidrome', 'OpenSubsonic', 'Subsonic', 'GitHub', 'OBS', 'Stage', 'Discord',
                'Now Playing', 'Spotify', 'Apple Music', 'YouTube Music', 'DLNA', 'UPnP', 'Dux',
                'dB', 'Hz', 'kHz', 'ms', 'fps', 'px', 'kbps',
            ] }],
        },
    },
    {
        files: ['src/components/**/*.{ts,tsx}'],
        rules: {
            'no-restricted-globals': ['error',
                { name: 'localStorage', message: 'D411：组件不直接读写 localStorage，放进 src/stores 的 use*SettingsStore（storagePrimitives）。' },
                { name: 'sessionStorage', message: 'D411：组件不直接读写 sessionStorage，放进 src/stores。' },
            ],
            'no-restricted-properties': ['error',
                { object: 'window', property: 'localStorage', message: 'D411：组件不直接读写 localStorage，放进 src/stores。' },
                { object: 'window', property: 'sessionStorage', message: 'D411：组件不直接读写 sessionStorage，放进 src/stores。' },
            ],
        },
    },
    // 控制字元的正則在這裡都是故意的：清洗歌詞和標題裡的控制字元（#1048 演習）
    {
        rules: { 'no-control-regex': 'off' },
    },
);
