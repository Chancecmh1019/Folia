import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LYRIC_FALLBACK_PLATFORMS, lyricFallbackDefaultsFor } from '../../shared/lyricRelay.mjs';

// dev/build/lyricFallbackPlatforms.mjs
// 建置引數 FOLIA_LYRIC_FALLBACK_PLATFORMS：這份建置的匿名歌詞保底能頂替哪幾家（src/services/lyricFallback/）。vite.config.ts
// 把結果注入成 __LYRIC_FALLBACK_PLATFORMS__；桌面安裝包另把它寫進包裡的 package.json（foliaLyricFallbackPlatforms，
// build/bundledSources.mjs），主程序的中轉照它放行（electron/lyricFallbackRelay.cjs）。設了就按它（逗號隔開的短 id，空是一家都
// 不帶，拼錯的報錯）；沒設時按建置的去處取 shared/lyricFallbackHosts.mjs 的 defaults（shared/lyricRelay.mjs 的
// lyricFallbackDefaultsFor）：桌面版（ELECTRON / ELECTRON_DEV）與 Docker 映象（APP_RELEASE_CHANNEL=docker，
// deploy/docker/images/gateway.Dockerfile）是自託管的那幾家，其餘網頁建置（Cloudflare 的公共站點）是公共站點的那幾家。
// 網頁中轉放行哪幾家是服務端自己的執行時環境（同一個變數，沒設時同樣按 APP_RELEASE_CHANNEL），見 shared/lyricRelay.mjs。

/**
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export const resolveLyricFallbackPlatforms = (env) => {
    const given = env.FOLIA_LYRIC_FALLBACK_PLATFORMS;
    if (given !== undefined) {
        const wanted = given.split(',').map(id => id.trim()).filter(Boolean);
        const unknown = wanted.filter(id => !LYRIC_FALLBACK_PLATFORMS.includes(id));
        if (unknown.length > 0) {
            throw new Error(`FOLIA_LYRIC_FALLBACK_PLATFORMS 里的 ${unknown.join('、')} 不是保底认识的平台（有的是：${LYRIC_FALLBACK_PLATFORMS.join('、')}）`);
        }
        return LYRIC_FALLBACK_PLATFORMS.filter(id => wanted.includes(id));
    }
    return [...lyricFallbackDefaultsFor(env)];
};

/**
 * 桌面版建置在 dist/ 裡留的戳：視窗建置時注入的那份列表。打包時 build/bundledSources.mjs 拿它和寫進安裝包 package.json 的那份
 * 比對（lyricFallbackStampMismatch），對不上就停：頁面的 __LYRIC_FALLBACK_PLATFORMS__ 和主程序中轉放行的不會悄悄不一致。
 */
export const LYRIC_FALLBACK_STAMP = 'lyric-fallback-platforms.json';

/**
 * vite 外掛：`vite build` 時把 `platforms` 寫成 dist/ 裡的戳。
 * @param {readonly string[]} platforms
 */
export const lyricFallbackStampPlugin = (platforms) => ({
    name: 'folia-lyric-fallback-stamp',
    apply: 'build',
    generateBundle() {
        this.emitFile({ type: 'asset', fileName: LYRIC_FALLBACK_STAMP, source: `${JSON.stringify(platforms)}\n` });
    },
});

/**
 * dist/ 的戳和打包要寫的列表對不上時的說明，對得上時是 null。
 * @param {readonly string[]} platforms
 * @param {string} distDir
 * @returns {string | null}
 */
export const lyricFallbackStampMismatch = (platforms, distDir) => {
    const file = path.join(distDir, LYRIC_FALLBACK_STAMP);
    let stamped;
    try {
        stamped = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return `dist/${LYRIC_FALLBACK_STAMP} 读不到：先用同一个 FOLIA_LYRIC_FALLBACK_PLATFORMS 跑 ELECTRON=true vite build`;
    }
    if (Array.isArray(stamped) && JSON.stringify(stamped) === JSON.stringify(platforms)) return null;
    return `页面构建时带的保底平台是 ${JSON.stringify(stamped)}，打包要写的是 ${JSON.stringify(platforms)}：两步要用同一个 FOLIA_LYRIC_FALLBACK_PLATFORMS`;
};

// 虛擬模組 `virtual:folia-lyric-fallback-platforms`：這份建置帶的保底平臺的工廠（src/services/lyricFallback/register.ts 取）。
// 只 import 建置帶著、包裡也有目錄的那幾家的 packages/lyric-fallback/src/<id>/index.ts（各自匯出 createFallback），建置沒帶的
// 那一家連同它的目錄都不進包（規格 §5）。仿網頁版音源的 `virtual:folia-web-sources`（dev/sources/webSourcePlugin.mjs）。
// 包的入口不列平臺：平臺清單是建置的事，包裡不 import 宿主。清單裡有、包裡還沒有目錄的平臺（還沒寫的那幾家）不進模組。
export const LYRIC_FALLBACK_PLATFORMS_MODULE = 'virtual:folia-lyric-fallback-platforms';
const RESOLVED_PLATFORMS_MODULE = `\0${LYRIC_FALLBACK_PLATFORMS_MODULE}`;
export const LYRIC_FALLBACK_PACKAGE_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages/lyric-fallback/src');

/**
 * 包裡的平臺目錄（`src/<id>/`，有 index.ts 的），按名字排。
 * @param {string} [root]
 * @returns {string[]}
 */
export const lyricFallbackPlatformDirs = (root = LYRIC_FALLBACK_PACKAGE_SRC) => fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'index.ts')))
    .map(entry => entry.name)
    .sort();

/**
 * `virtual:folia-lyric-fallback-platforms` 的程式碼：`platforms` 裡包裡有目錄的每一家一行，按 `platforms` 的順序。
 * @param {readonly string[]} platforms
 * @param {string} [root]
 * @returns {string}
 */
export const lyricFallbackPlatformsModuleCode = (platforms, root = LYRIC_FALLBACK_PACKAGE_SRC) => {
    const dirs = lyricFallbackPlatformDirs(root);
    const carried = platforms.filter(id => dirs.includes(id));
    const imports = carried.map((id, index) => (
        `import { createFallback as create${index} } from ${JSON.stringify(path.join(root, id, 'index.ts').replace(/\\/g, '/'))};`
    ));
    const entries = carried.map((id, index) => `    { id: ${JSON.stringify(id)}, create: create${index} },`);
    return [...imports, 'export default [', ...entries, '];', ''].join('\n');
};

/**
 * 提供 `virtual:folia-lyric-fallback-platforms` 的外掛：vite.config.ts 傳這份建置的列表，vitest.config.ts 不傳（單測帶全部）。
 * @param {{ platforms?: readonly string[], root?: string }} [options]
 */
export const lyricFallbackPlatformsPlugin = ({ platforms = LYRIC_FALLBACK_PLATFORMS, root = LYRIC_FALLBACK_PACKAGE_SRC } = {}) => ({
    name: 'folia-lyric-fallback-platforms',
    enforce: 'pre',
    resolveId(id) {
        return id === LYRIC_FALLBACK_PLATFORMS_MODULE ? RESOLVED_PLATFORMS_MODULE : null;
    },
    load(id) {
        return id === RESOLVED_PLATFORMS_MODULE ? lyricFallbackPlatformsModuleCode(platforms, root) : null;
    },
});
