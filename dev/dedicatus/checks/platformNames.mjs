import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../../mcp/ts-code-map/files.mjs';
import { PLACE_KINDS, PLATFORM_NAME_PLACES } from '../platformNamePlaces.mjs';
import { readText } from './sourceText.mjs';
// dev/dedicatus/checks/platformNames.mjs
// D123：平臺自己的目錄之外點名平臺的地方只減不增。一處是一行；每個檔案每個平臺的行數登記在
// dev/dedicatus/platformNamePlaces.mjs。超過登記的行數、或者沒登記的檔案點了名，報 D123；登記的比實際多（拿掉了幾處
// 沒降數字）也報，`npm run dedicatus -- --prune` 會把數字降下來。
//   node dev/dedicatus/checks/platformNames.mjs            按類別的彙總表
//   node dev/dedicatus/checks/platformNames.mjs --files    彙總表，加每個檔案現在的行數（登記表的寫法）
//
// 數的是行，比的只是數，所以一個平臺的規則仍有六種辦法進共用程式碼而不被發現：
//   1. 登記過的檔案裡拿掉一行點名的、又放進另一行：數字沒變；
//   2. 把名字加在已經點名那個平臺的行上：一行只算一次；
//   3. 名字是拼出來的，或者拆在幾行裡；
//   4. 用了 PLATFORM_NAMES 裡沒有的寫法：`xeapi`（網易的金鑰名）、163.com 這樣的主機名；
//   5. 檔案在不讀的目錄裡（ROOTS 之外：mods/、deploy/、dev/），或者是不讀的副檔名（.json、.svg、.mts）；
//   6. 別處新建了一個和平臺 id 同名的目錄：裡面的檔案算那個平臺自己的。

export const LIST_FILE = 'dev/dedicatus/platformNamePlaces.mjs';

export const PLATFORM_NAMES = {
    netease: /netease|网易/i,
    qq: /qq/i,
    kugou: /kugou|酷狗/i,
    bodian: /bodian|波点/i,
    ytm: /ytm|youtube/i,
    spotify: /spotify/i,
    appleMusic: /applemusic|apple music|苹果音乐/i,
    fnmusic: /fnmusic|飞牛/i,
    lxmusic: /lxmusic|洛雪/i,
};

export const COUNTED_PLATFORMS = Object.keys(PLATFORM_NAMES);
/** 任何一個平臺的名字：絕大多數檔案一個都不提，先拿它整個檔案篩一遍，再逐行逐平臺數。 */
const ANY_NAME = new RegExp(Object.values(PLATFORM_NAMES).map(pattern => pattern.source).join('|'), 'i');

// 跑應用的程式碼所在的目錄。測試和開發腳本里是夾具，不數。音源模組（sources/<id>/，目錄名就是平臺自己的目錄）和它們
// 共用的包（packages/）也跑應用。
const ROOTS = /^(src|electron|api|api-ts|worker|sources|packages)\//;
const SOURCE_FILE = /\.(ts|tsx|cjs|mjs|js|css|md)$/;
// 語言檔案是寫平臺文案的地方，文件是講平臺的地方：都可以點名，單獨數、不登記。
const LANGUAGE_FILE = /^src\/i18n\/locales\//;
const DOCUMENT = /\.md$/;
// 不讀：裡面沒有我們的平臺規則，也不該開啟。
const SKIPPED_FILE = /^sources\/ytm\/main\/poToken\.cjs$/;
// 碰巧拼出平臺名字的別的東西。
const NOT_A_NAME = /MmLlHhVvCcSsQqTtAaZz|'quanqiu', 'qq'/g;
const COMMENT_LINE = /^\s*(\/\/|\/?\*|\{\/\*)/;

/** 以平臺命名的目錄是那個平臺自己的：sources/qq/、electron/qq/。 */
const isOwnFile = (file, platform) => file.split('/').slice(0, -1).includes(platform);

export const totalOf = count => (count ? count.code + count.note : 0);

/** 一個檔案裡每個平臺被點名的行數（code：程式碼行，note：註釋行）；一個都沒提是 null。 */
export function countFile(file, text) {
    if (!ANY_NAME.test(text)) return null;
    const counts = {};
    for (const line of text.split('\n')) {
        if (!ANY_NAME.test(line)) continue;
        const stripped = line.replace(NOT_A_NAME, '');
        for (const platform of COUNTED_PLATFORMS) {
            if (isOwnFile(file, platform) || !PLATFORM_NAMES[platform].test(stripped)) continue;
            const count = counts[platform] ??= { code: 0, note: 0 };
            if (COMMENT_LINE.test(line)) count.note += 1;
            else count.code += 1;
        }
    }
    return Object.keys(counts).length > 0 ? counts : null;
}

/**
 * 數一遍。files 是儲存庫裡的檔案清單（預設取 git 認得的檔案：跟蹤的，加上沒被忽略的新檔案）。
 * @returns {{ places: Map<string, object>, language: Map<string, object>, documents: Map<string, object> }}
 */
export function countPlatformNames(root, files = listFiles(root), read = file => readText(root, file)) {
    const places = new Map();
    const language = new Map();
    const documents = new Map();
    for (const file of files) {
        if (!ROOTS.test(file) || !SOURCE_FILE.test(file) || SKIPPED_FILE.test(file) || file.includes('/node_modules/')) continue;
        const text = read(file);
        if (text === null) continue;
        const counts = countFile(file, text);
        if (!counts) continue;
        if (LANGUAGE_FILE.test(file)) language.set(file, counts);
        else if (DOCUMENT.test(file)) documents.set(file, counts);
        else places.set(file, counts);
    }
    return { places, language, documents };
}

/** 數出來的和登記的不一樣的地方。gained：超過登記的（或沒登記）；lowered：登記的比實際多。 */
export function comparePlatformNames(places, registry = PLATFORM_NAME_PLACES) {
    const gained = [];
    const lowered = [];
    for (const file of [...new Set([...places.keys(), ...Object.keys(registry)])].sort()) {
        for (const platform of COUNTED_PLATFORMS) {
            const counted = totalOf(places.get(file)?.[platform]);
            const listed = registry[file]?.n[platform] ?? 0;
            if (counted > listed) gained.push({ file, platform, counted, listed });
            if (counted < listed) lowered.push({ file, platform, counted, listed });
        }
    }
    return { gained, lowered };
}

/**
 * 把登記表的文本改成現在的數字：只降不升，一個平臺都不提了的檔案整行刪掉，沒登記的檔案不加。
 * 登記表每個檔案一行：`    '<路徑>': { n: { … }, kind: …`。
 */
export function lowerListText(text, places, registry = PLATFORM_NAME_PLACES) {
    return text.split('\n').flatMap((line) => {
        const entry = /^ {4}'([^']+)': \{ n: \{ [^}]* \}(.*)$/.exec(line);
        const listed = entry && registry[entry[1]]?.n;
        if (!listed) return [line];
        const [, file, rest] = entry;
        const numbers = COUNTED_PLATFORMS.flatMap((platform) => {
            const kept = Math.min(totalOf(places.get(file)?.[platform]), listed[platform] ?? 0);
            return kept > 0 ? [`${platform}: ${kept}`] : [];
        });
        return numbers.length > 0 ? [`    '${file}': { n: { ${numbers.join(', ')} }${rest}`] : [];
    }).join('\n');
}

/**
 * D123。prune 為 true 時先把登記表裡偏高的數字降下來（寫檔案），降下來的就不再報。
 * @param {string} root
 * @param {{ prune?: boolean, registry?: typeof PLATFORM_NAME_PLACES, files?: string[], read?: (file: string) => string | null }} [options]
 */
export function checkPlatformNames(root, { prune = false, registry = PLATFORM_NAME_PLACES, files, read } = {}) {
    const { places } = countPlatformNames(root, files, read);
    const { gained, lowered } = comparePlatformNames(places, registry);
    let stale = lowered;
    if (prune && lowered.length > 0) {
        const listPath = path.join(root, LIST_FILE);
        const before = fs.readFileSync(listPath, 'utf8');
        const after = lowerListText(before, places, registry);
        if (after !== before) {
            fs.writeFileSync(listPath, after);
            console.error(`[Dedicatus] 已把 ${LIST_FILE} 里 ${lowered.length} 个偏高的数字降到现在的行数。`);
            stale = [];
        }
    }
    return [
        ...gained.map(({ file, platform, counted, listed }) => ({
            code: 'D123',
            file,
            message: listed === 0 && !registry[file]
                ? `平台目录之外的这个文件点名了 ${platform}（${counted} 行），它不在 ${LIST_FILE} 里：一个平台的规则留在那个平台的目录里`
                : `点名 ${platform} 的有 ${counted} 行，登记的是 ${listed} 行：一个平台的规则留在那个平台的目录里（${LIST_FILE} 的数字只减不增）`,
            key: `D123:${file}:${platform}`,
        })),
        ...stale.map(({ file, platform, counted, listed }) => ({
            code: 'D123',
            file: LIST_FILE,
            message: `${file} 点名 ${platform} 的只剩 ${counted} 行，登记的还是 ${listed} 行：把数字降下来（npm run dedicatus -- --prune）`,
            key: `D123:${file}:${platform}:stale`,
        })),
    ];
}

/** 彙總表：每個平臺的程式碼行按檔案的類別分、註釋行單列；語言檔案和文件另數。showFiles 時再按登記表的寫法列每個檔案。 */
function printTable(root, showFiles) {
    const { places, language, documents } = countPlatformNames(root);
    const kinds = [...Object.keys(PLACE_KINDS), 'unlisted'];
    const zeros = () => Object.fromEntries(COUNTED_PLATFORMS.map(platform => [platform, 0]));
    const rows = kinds.map(kind => ({ kind, code: zeros() }));
    const notes = zeros();
    for (const [file, counts] of places) {
        const kind = PLATFORM_NAME_PLACES[file]?.kind ?? 'unlisted';
        for (const platform of COUNTED_PLATFORMS) {
            rows.find(row => row.kind === kind).code[platform] += counts[platform]?.code ?? 0;
            notes[platform] += counts[platform]?.note ?? 0;
        }
    }
    const cells = values => COUNTED_PLATFORMS.map(platform => String(values[platform]).padStart(11)).join('');
    const sum = of => Object.fromEntries(COUNTED_PLATFORMS.map(platform => [platform, of(platform)]));
    console.log(`${'kind'.padEnd(10)}${COUNTED_PLATFORMS.map(platform => platform.padStart(11)).join('')}`);
    for (const row of rows) console.log(`${row.kind.padEnd(10)}${cells(row.code)}`);
    console.log(`${'comment'.padEnd(10)}${cells(notes)}`);
    console.log(`${'TOTAL'.padEnd(10)}${cells(sum(platform => rows.reduce((total, row) => total + row.code[platform], notes[platform])))}`);
    console.log(`${'files'.padEnd(10)}${cells(sum(platform => [...places.values()].filter(counts => counts[platform]).length))}`);
    for (const [name, counted] of [['language', language], ['documents', documents]]) {
        console.log(`${name.padEnd(10)}${cells(sum(platform => [...counted.values()].reduce((total, counts) => total + totalOf(counts[platform]), 0)))}   (not pinned)`);
    }
    if (!showFiles) return;
    for (const [file, counts] of [...places].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const named = COUNTED_PLATFORMS.filter(platform => counts[platform]);
        const numbers = named.map(platform => `${platform}: ${totalOf(counts[platform])}`).join(', ');
        const listed = PLATFORM_NAME_PLACES[file];
        const why = listed?.why ? `, why: '${listed.why.replace(/'/g, "\\'")}'` : '';
        const commentsOnly = named.every(platform => counts[platform].code === 0) ? '   // comments only' : '';
        console.log(`    '${file}': { n: { ${numbers} }, kind: '${listed?.kind ?? '?'}'${why} },${commentsOnly}`);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    printTable(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), process.argv.includes('--files'));
}
