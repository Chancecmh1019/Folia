import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageExclusionPattern, upstreamPackageExclusions } from '../dev/sources/packaging.mjs';
import { bundledSourceIds, listSourceIds, selectSourceIds, sourceModId } from '../dev/sources/selection.mjs';
import { lyricFallbackStampMismatch, resolveLyricFallbackPlatforms } from '../dev/build/lyricFallbackPlatforms.mjs';
// build/bundledSources.mjs
// electron-builder 的上層配置（package.json 的 build.extends 指過來，electron-builder 先讀它，再把 package.json 的 build 合上去）：
// 內建音源在安裝包裡的樣子（Folium 2.0 方案 §6.2「打包」、§11「合規預案」）。隨包帶哪些由建置引數 FOLIA_BUNDLED_SOURCES 定
// （dev/sources/selection.mjs：沒設是 sources/ 裡全部，空是一個都不帶，否則是逗號隔開的短 id），它決定：
//   - extraResources：只放帶的那幾個 dist-mods/<id> 到 resources/builtin-mods/<id>（sources:build 要用同一個引數先建置）；
//   - extraMetadata.foliaBundledSources：寫進安裝包裡的 package.json，主程序據此判斷「不帶」的音源（builtinSources.cjs）；
//   - files 的排除規則：各音源自己帶著的上游庫都不進 app.asar（dev/sources/packaging.mjs），不帶的音源的原生件也不進；
//   - Apple Music 的伴侶程式（win / mac 的 extraResources）只在帶 Apple Music 時放。
// 另把匿名歌詞保底帶哪幾家（建置引數 FOLIA_LYRIC_FALLBACK_PLATFORMS，dev/build/lyricFallbackPlatforms.mjs，按桌面版取預設）寫進
// extraMetadata.foliaLyricFallbackPlatforms：主程序的中轉照它放行（electron/lyricFallbackRelay.cjs）。真打包時核對它和 dist/ 裡
// vite build 留的戳（窗口注入的那份）一致，不一致就停。
// 受信表（electron/modSystem/builtinSources.cjs）裡每一行都留著，徹底移除的內建音源也一樣（汽水，標成 retired，只有官方簽名的
// 存檔版能接管；網易雲，標成 external，由第三方音源模組經確認接管）：外部模組接管一個不帶的音源時，它宣告的舊登入（sources[].claims）要拿那一行核對（sourceOwnership.cjs 的
// claimRefusal），刪了那一行接管就拿不到舊登入。
// electron-builder 合併陣列時取並集，所以這裡給的 extraResources 接在 package.json 的那些後面。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD_STAMP = 'build.json';
const APPLE_MUSIC = 'appleMusic';

// The Apple Music companion's files (sources/appleMusic/native/windows/prepareBundle.cjs WINDOWS_COMPANION_FILES).
const WINDOWS_COMPANION = {
    from: 'build/apple-music-native/windows',
    to: 'apple-music/windows',
    filter: [
        'FoliaAppleMusicCompanion.exe',
        'FoliaAppleMusicCompanion.exe.config',
        'Microsoft.Web.WebView2.Core.dll',
        'Microsoft.Web.WebView2.WinForms.dll',
        'WebView2Loader.dll',
    ],
};
const MAC_COMPANION = {
    from: 'build/apple-music-native/darwin-${arch}/FoliaAppleMusicCompanion.app',
    to: 'apple-music/FoliaAppleMusicCompanion.app',
};

/** 這次帶的音源目錄名（`bundled` 預設讀 FOLIA_BUNDLED_SOURCES）。 */
export const bundledSourceDirs = ({ root = ROOT, bundled = process.env.FOLIA_BUNDLED_SOURCES } = {}) => (
    selectSourceIds(listSourceIds(path.join(root, 'sources')), bundled)
);

/**
 * dist-mods/ 和這次的選擇對不上時的說明，對得上時是 null：帶的每個都要建置過（有 build.json），建置過的不能多出來
 * （沒跑 sources:build、或用了另一個 FOLIA_BUNDLED_SOURCES 建置，打出的包會和它的宣告不一致）。
 */
export const builtModsMismatch = (selected, outRoot) => {
    const built = fs.existsSync(outRoot)
        ? fs.readdirSync(outRoot, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && fs.existsSync(path.join(outRoot, entry.name, BUILD_STAMP)))
            .map((entry) => entry.name)
        : [];
    const missing = selected.filter((id) => !built.includes(id));
    const extra = built.filter((id) => !selected.includes(id));
    if (missing.length === 0 && extra.length === 0) return null;
    return [
        missing.length > 0 ? `dist-mods 里没有构建好的 ${missing.join('、')}` : '',
        extra.length > 0 ? `dist-mods 里多出 ${extra.join('、')}` : '',
    ].filter(Boolean).join('；') + '：先用同一个 FOLIA_BUNDLED_SOURCES 跑 npm run sources:build';
};

/**
 * 交給 electron-builder 的配置。`checkBuilt` 時核對 dist-mods/ 與選擇一致（真打包時；單測不核對）。
 * @param {{ root?: string, bundled?: string, lyricFallback?: string, checkBuilt?: boolean }} [options]
 */
export const bundledSourcesConfig = ({
    root = ROOT,
    bundled = process.env.FOLIA_BUNDLED_SOURCES,
    lyricFallback = process.env.FOLIA_LYRIC_FALLBACK_PLATFORMS,
    checkBuilt = false,
} = {}) => {
    const selected = bundledSourceDirs({ root, bundled });
    if (checkBuilt) {
        const mismatch = builtModsMismatch(selected, path.join(root, 'dist-mods'));
        if (mismatch) throw new Error(`[bundledSources] ${mismatch}`);
        // electron-builder merges extraMetadata into the app's package.json by union: a list already written there
        // (sources:build --stamp) would outlast this one.
        const stamped = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).foliaBundledSources;
        if (stamped !== undefined) throw new Error('[bundledSources] package.json 里已经写着 foliaBundledSources：打包时由这里写，先去掉它');
    }
    const foliaBundledSources = bundledSourceIds(selected.map((id) => sourceModId(path.join(root, 'sources', id))));
    const keepNative = (_name, owners) => owners.some((owner) => selected.includes(owner.sourceId));
    const withAppleMusic = selected.includes(APPLE_MUSIC);
    const foliaLyricFallbackPlatforms = resolveLyricFallbackPlatforms({ ELECTRON: 'true', FOLIA_LYRIC_FALLBACK_PLATFORMS: lyricFallback });
    if (checkBuilt) {
        // The window's list (dist/'s stamp, written by vite build) must be the one the main process lets through.
        const mismatch = lyricFallbackStampMismatch(foliaLyricFallbackPlatforms, path.join(root, 'dist'));
        if (mismatch) throw new Error(`[bundledSources] ${mismatch}`);
    }
    return {
        extraMetadata: { foliaBundledSources, foliaLyricFallbackPlatforms },
        files: upstreamPackageExclusions({ root, keepNative }).map(packageExclusionPattern),
        extraResources: selected.map((id) => ({ from: `dist-mods/${id}`, to: `builtin-mods/${id}`, filter: ['**/*', '!**/*.tmp'] })),
        win: { extraResources: withAppleMusic ? [WINDOWS_COMPANION] : [] },
        mac: { extraResources: withAppleMusic ? [MAC_COMPANION] : [] },
    };
};

/** beforePack / afterPack 用：這次帶不帶 `sourceId` 這個音源目錄。 */
export const bundlesSource = (sourceId, options) => bundledSourceDirs(options).includes(sourceId);

export default () => {
    const config = bundledSourcesConfig({ checkBuilt: true });
    console.log(`[bundledSources] foliaBundledSources = ${JSON.stringify(config.extraMetadata.foliaBundledSources)}`);
    console.log(`[bundledSources] foliaLyricFallbackPlatforms = ${JSON.stringify(config.extraMetadata.foliaLyricFallbackPlatforms)}`);
    return config;
};
