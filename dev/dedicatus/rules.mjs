import { edgeKey } from '../mcp/ts-code-map/graph/modules.mjs';
import { LIBRARY_CORE, libraryLayerOf } from '../mcp/ts-code-map/libraryLayers.mjs';
// dev/dedicatus/rules.mjs
// 分層邊界規則的唯一來源：左邊不該在執行時依賴右邊，每條帶一個 Dedicatus 程式碼。
// 程式碼地圖（dev/mcp/ts-code-map/codemap.mjs）和 Dedicatus 的邊界檢查都從這裡讀。
// 只看值匯入——`import type` 在執行時不存在，把它算成違規會產生大量假警報
// （比如 stores 只是 `import type { PanelTab }` 就會被誤判成依賴了元件）。帶 `types: true` 的規則例外：
// 它管的是編譯邊界（音源模組只對著公開型別編譯），或者兩層之間連型別也不該互相認識（wall 引擎、library 的分層、
// 介面與平臺內部），`import type` 也算。
// 一條邊只按第一條命中的規則報，所以管得窄的規則（點名檔案的）排在管得寬的前面。

export const BOUNDARY_RULES = [
    { code: 'D101', from: /^src\/stores\//, to: /^src\/(components|library\/(suites|app))\//, why: 'store 不應依賴元件' },
    {
        code: 'D102',
        from: /^src\/utils\//,
        to: /^src\/(components|hooks|stores|library\/(suites|app|core\/(state|bindings)))\//,
        why: '純變換不應依賴 UI 或狀態',
    },
    {
        code: 'D103',
        from: /^src\/types/,
        to: /^src\/(components|hooks|stores|services|library\/(suites|app|core\/(services|state|bindings)))\//,
        why: '契約層不應依賴實現',
    },
    { code: 'D104', from: /^src\/services\//, to: /^src\/(components|library\/(suites|app))\//, why: 'service 不應依賴元件' },
    // 共享 wall 引擎與內容無關：Lattice 與資料庫 suite 都用它。型別依賴同樣會把兩邊綁死，所以連 `import type` 一起查。
    {
        code: 'D105',
        from: /^src\/components\/wall\//,
        to: /^src\/(components\/app|library)\//,
        types: true,
        why: 'wall 引擎不應依賴 Lattice（components/app）或資料庫',
    },
    // 歌詞兩條，一個程式碼：解析只經 parserCore，lrcParser / yrcParser 是留給舊呼叫方式的兩個包裝，src 裡的程式碼不再 import 它們；
    // 多個歌詞來源的編排（autoMatchBestLyric、lyricMatchSources）不問“當前平臺”，來源由呼叫方傳進來，自己不碰 omni。
    {
        code: 'D113',
        from: /^src\//,
        to: /^src\/(utils\/(lrcParser|yrcParser)|services\/onlineMusic\/omni)\.ts$/,
        types: true,
        when: (from, to) => (LEGACY_LYRIC_PARSERS.test(to) ? !LEGACY_LYRIC_PARSERS.test(from) : LYRIC_ORCHESTRATION.test(from)),
        why: '歌詞解析經 parserCore（不 import 舊的 lrcParser / yrcParser 包裝）；歌詞多來源編排不依賴當前平臺的 omni',
    },
    // 失敗分類（failure/）是各平臺共用的：它只認 src/types、utils 和 onlineMusic 根上的共用檔案（omni 等），
    // 不認別的 service，也不認任何一個平臺（平臺的目錄、sources/）。平臺名字由 D123 管（這個目錄沒有登記額度）。
    {
        code: 'D115',
        from: /^src\/services\/onlineMusic\/failure\//,
        to: /^(sources\/|src\/services\/(?!onlineMusic\/(failure\/|[^/]+$)))/,
        types: true,
        why: '失敗分類不依賴別的 service，也不依賴任何平臺',
    },
    {
        code: 'D110',
        from: /^src\/(components|hooks|stores|library\/(core|suites|app))\//,
        // Folium 2.0：平臺的程式碼從 src/services/onlineMusic/<id>/ 逐家搬進 sources/<id>/（S5），搬的過程中兩邊都查。
        // providerRegistry 是平臺的登記表：介面要平臺列表時問 omni。連 `import type` 也算：平臺內部的型別進了介面，
        // 介面就跟著那個平臺的資料形狀走了。
        to: /^(src\/services\/onlineMusic\/(.*(Provider|Transport)|providerRegistry)\.ts|sources\/.*)$/,
        types: true,
        when: from => !from.startsWith(LIBRARY_CORE) || ['state', 'binding'].includes(libraryLayerOf(from)),
        why: '普通呼叫應經過 omni，不應直連 provider adapter/transport',
    },
    // Folium 2.0 方案 §6.1：儲存庫裡的音源模組（sources/<id>/）只用公開介面。`types: true`：連 `import type` 也算，
    // 它們只對著 mods/folium.d.ts 和 kit 編譯（sources/tsconfig.json 沒有 @/ 別名，相對路徑的 import type 在這裡攔）。
    {
        code: 'D130',
        from: /^sources\//,
        to: /^(src|electron|shared)\//,
        types: true,
        why: '音源模組只用公開介面（mods/folium.d.ts、@folia/folium-source-kit），不 import 宿主',
    },
    {
        code: 'D131',
        from: /^(src|electron|shared)\//,
        to: /^sources\//,
        when: (from, to) => !(from.startsWith('src/services/onlineMusic/web/') && /^sources\/[^/]+\/core\//.test(to)),
        why: '宿主只經 src/services/onlineMusic/web/* 用 sources/*/core（網頁版的 adapter），別處經模組執行時和 omni',
    },
    {
        code: 'D132',
        from: /^sources\/[^/]+\//,
        to: /^sources\/[^/]+\//,
        types: true,
        when: (from, to) => sourceOf(from) !== sourceOf(to),
        why: '音源模組之間不互相 import：各自打成自己的 bundle，共用的放 packages/folium-source-kit',
    },
    // 宿主的匿名歌詞保底（packages/lyric-fallback）只經它的功能目錄接進來：那裡決定什麼時候能問一個平臺（開關、建置、
    // 熔斷）、請求怎麼發出去（中轉），別處直接用包就繞過了這些。包自己的檔案和測試不算。連 `import type` 也算：
    // 保底的形狀是這個功能的內部細節，別處要的是宿主自己的歌和歌詞。
    {
        code: 'D133',
        from: /^(?!(src\/services\/lyricFallback|packages\/lyric-fallback|test)\/)/,
        to: /^packages\/lyric-fallback\//,
        types: true,
        why: '匿名歌詞保底包只經 src/services/lyricFallback/ 取用：開關、熔斷和中轉都在那裡',
    },
    // src/library：headless core 與 UI suites 分開。core 按功能分資料夾，層由檔名說（libraryLayers.mjs），
    // 與老目錄一一對應——contract≈types、model≈utils、service≈services、state≈stores、binding≈hooks；
    // suites/*、app 與 registry 是 UI，地位等同 components（見 UI_DIRS）。這幾條連 `import type` 也算：
    // 換一套 suite 不該牽動 core，型別上認識了也一樣會牽動。
    {
        code: 'D201',
        from: /^src\/library\/core\//,
        to: /^src\/(components\/|library\/(suites\/|app\/|registry\.))/,
        types: true,
        why: 'library core 不應依賴 UI（suites、app、registry、components）',
    },
    {
        code: 'D202',
        from: /^src\/library\/core\//,
        to: /^src\/(?!types)/,
        when: (from, to) => libraryLayerOf(from) === 'contract' && libraryLayerOf(to) !== 'contract',
        types: true,
        why: 'core 的契約（*.contract）只引用別的契約與 src/types 的資料型別',
    },
    {
        code: 'D203',
        from: /^src\/library\/core\//,
        to: /^src\/(components|hooks|stores|services|library\/core)\//,
        when: (from, to) => libraryLayerOf(from) === 'model'
            && (!to.startsWith(LIBRARY_CORE) || ['service', 'state', 'binding'].includes(libraryLayerOf(to))),
        types: true,
        why: 'core 的純變換（model）是叶子：不讀狀態、不調 service、不碰繫結',
    },
    {
        code: 'D204',
        from: /^src\/library\/core\//,
        to: /^src\/(hooks|library\/core)\//,
        when: (from, to) => ['service', 'state'].includes(libraryLayerOf(from)) && (to.startsWith('src/hooks/') || libraryLayerOf(to) === 'binding'),
        types: true,
        why: 'core 的 service 與 state 不應依賴 React 繫結',
    },
    {
        code: 'D205',
        from: /^src\/library\/suites\//,
        to: /^src\/library\/suites\//,
        when: (from, to) => suiteOf(from) !== suiteOf(to),
        types: true,
        why: 'suite 之間互不依賴',
    },
    {
        code: 'D206',
        from: /^src\/library\/suites\//,
        to: /^src\/library\/core\//,
        when: (_from, to) => libraryLayerOf(to) === 'service',
        types: true,
        why: 'suite 不直接用 core 的 service：資源與控制器由宿主（app）建立後傳入',
    },
    {
        code: 'D207',
        from: /^src\/(?!library\/(suites\/|registry\.))/,
        to: /^src\/library\/suites\//,
        types: true,
        why: 'suite 只經 registry 使用：宿主與外殼按 surface 解析，不直接 import 某套 suite',
    },
];

/** 舊的歌詞解析包裝自己：它們互相和自己不算 D113。 */
const LEGACY_LYRIC_PARSERS = /^src\/utils\/(lrcParser|yrcParser)\.ts$/;
/** 歌詞多來源的編排：它們不 import omni（D113）。 */
const LYRIC_ORCHESTRATION = /^src\/utils\/lyrics\/(autoMatchBestLyric|lyricMatchSources)\.ts$/;

/** `sources/<id>/...` 的音源目錄名。 */
const sourceOf = file => /^sources\/([^/]+)\//.exec(file)?.[1] ?? null;

/** `src/library/suites/<id>/...` 的 suite id。 */
const suiteOf = file => /^src\/library\/suites\/([^/]+)\//.exec(file)?.[1] ?? null;

/**
 * 按目錄算作 UI 的地方。命中規則、目標卻不含 UI 的邊記為「目錄歸屬存疑」（D190）：依賴方向沒問題，
 * 是純模組住進了 UI 目錄（修法是把它挪進 core 對應的功能資料夾或 utils，不是改依賴）。
 */
export const UI_DIRS = /^src\/(components\/|library\/(suites\/|app\/|registry\.))/;

/**
 * D190 的例外：用相對路徑的 `import.meta.glob` 收集同目錄檔案的登入檔。它必須和被收集的檔案住在一起，
 * 挪出 UI 目錄 glob 就找不到它們（被找的檔案按 file-modularization 也不能挪），所以 D190 的修法（挪目錄）對它不成立。
 * 指向這裡登記的檔案、目標又不含 UI 的邊不報 D190；目標含 UI 時照常按規則報。
 * 2026-11-17 維護者在 Coven Op. 2 的升級 e1 裡定下；新加一條要寫明 glob 收集的是什麼。
 */
export const GLOB_PINNED_REGISTRIES = [
    { file: 'src/components/visualizer/tuningRegistry.ts', why: "eager glob 收集 './*/tuning.ts' 和 './backgrounds/*/{tuning,settings}.ts'" },
];

export const ruleMatches = (rule, from, to) => rule.from.test(from) && rule.to.test(to) && (!rule.when || rule.when(from, to));

/**
 * 哪些模組在執行時真的會把 React 拉進來。
 *
 * 規則只能看路徑，而路徑會撒謊：`components/visualizer/colorMix.ts` 是零依賴的純色彩數學，
 * 只是住在 components 目錄下。反過來 `components/visualizer/registry.tsx` 看著人畜無害，
 * 實際用 eager glob 拉進 13 個 renderer。所以「是不是 UI」要從依賴圖推，不能從目錄猜。
 *
 * 種子是值匯入 react 的檔案，沿值匯入邊向依賴方傳染（`import type` 不傳染，執行時不存在）。
 */
export function computeUiModules(graph) {
    const tainted = new Set(graph.uiSeeds);
    const queue = [...graph.uiSeeds];
    while (queue.length > 0) {
        const current = queue.pop();
        for (const dependent of graph.reverse.get(current) ?? []) {
            if (tainted.has(dependent)) continue;
            if (graph.typeOnly.has(edgeKey(dependent, current))) continue;
            tainted.add(dependent);
            queue.push(dependent);
        }
    }
    return tainted;
}
