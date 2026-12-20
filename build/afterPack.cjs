const fs = require('node:fs/promises');
const path = require('node:path');

// build/afterPack.cjs

// electron-builder 的 Arch 列舉，按序號展開。刻意不 require('builder-util')：那只是
// electron-builder 的傳遞依賴，能解析到純屬 npm 扁平提升的副作用，依賴樹一變就會在打包
// 末期才炸。這五個值是 electron-builder 的公開契約，比提升可靠。
const ARCH_NAMES = ['ia32', 'x64', 'armv7l', 'arm64', 'universal'];

const MNN_LIBRARY_FILES = { darwin: 'libfolia_mnn.dylib', linux: 'libfolia_mnn.so', win32: 'folia_mnn.dll' };

/**
 * 包裡必須有分析模型的執行庫（resources/mnn，build/buildMnnRuntime.mjs 在 beforePack 裡編出來）。
 * 缺了它 worker.cjs 每個請求都只會回 null、渲染層退回估算器——功能整塊失效卻沒有任何報錯，
 * 所以在打包時就失敗，而不是發出去再靠人發現。
 */
async function verifyBundledMnn(context) {
  const library = MNN_LIBRARY_FILES[context.electronPlatformName];
  if (!library) return;
  const file = path.join(context.packager.getResourcesDir(context.appOutDir), 'mnn', library);
  try {
    await fs.access(file);
  } catch {
    throw new Error(`[afterPack] ${file} is missing - the analysis models would not run in this package`);
  }
}

async function pathExists(candidate) {
  try {
    await fs.access(candidate);
    return true;
  } catch {
    return false;
  }
}

// Electron's bundle uses zh_TW.lproj on macOS and zh-TW.pak on Windows/Linux.
const BUNDLED_LOCALES = {
  darwin: ['en', 'zh_TW', 'ja', 'ko'],
  win32: ['en-US', 'zh-TW', 'ja', 'ko'],
  linux: ['en-US', 'zh-TW', 'ja', 'ko'],
};

async function verifyBundledLocales(context) {
  const locales = BUNDLED_LOCALES[context.electronPlatformName];
  if (!locales) return;
  const files = context.electronPlatformName === 'darwin'
    ? locales.flatMap(locale => [
      path.join(context.packager.getResourcesDir(context.appOutDir), `${locale}.lproj`),
      path.join(context.packager.getMacOsElectronFrameworkResourcesDir(context.appOutDir), `${locale}.lproj`, 'locale.pak'),
    ])
    : locales.map(locale => path.join(context.appOutDir, 'locales', `${locale}.pak`));
  const missing = [];
  for (const file of files) {
    if (!(await pathExists(file))) missing.push(file);
  }
  if (missing.length > 0) {
    throw new Error(`[afterPack] locales were pruned: ${missing.join(', ')} - "follow system" would fall back to English; check electronLanguages`);
  }
}

exports.verifyBundledLocales = verifyBundledLocales;

const LIBRESPOT_PREBUILDS_RELATIVE_PATH = path.join(
  'app.asar.unpacked',
  'node_modules',
  '@lox-audioserver',
  'node-librespot',
  'prebuilds',
);

// The Spotify playback component ships one native build per system, each in a folder named
// `<platform>-<arch>` with an optional suffix (`win32-x64-msvc`). Only the target's is kept.
// It has none for some targets (darwin-x64 in 0.5.1): Spotify cannot be played in that package,
// and the app says so when a track is asked for.
async function pruneLibrespotBinaries(context) {
  const prebuildsDir = path.join(context.packager.getResourcesDir(context.appOutDir), LIBRESPOT_PREBUILDS_RELATIVE_PATH);
  if (!(await pathExists(prebuildsDir))) return;
  const targetArch = ARCH_NAMES[context.arch];
  if (!targetArch) {
    console.warn(`[afterPack] unknown Arch ordinal ${context.arch}, keeping every node-librespot build`);
    return;
  }
  const kept = (targetArch === 'universal' ? ['x64', 'arm64'] : [targetArch]).map(arch => `${context.electronPlatformName}-${arch}`);
  let left = 0;
  for (const entry of await fs.readdir(prebuildsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (kept.some(name => entry.name === name || entry.name.startsWith(`${name}-`))) left += 1;
    else await fs.rm(path.join(prebuildsDir, entry.name), { recursive: true, force: true });
  }
  if (left < kept.length) {
    console.warn(`[afterPack] node-librespot ships no build for ${kept.join(', ')} - Spotify cannot be played in this package`);
  }
}

exports.default = async (context) => {
  await verifyBundledLocales(context);
  await verifyBundledMnn(context);
  await pruneLibrespotBinaries(context);
  // The Apple Music companion is in the package only when it carries that source (build/bundledSources.mjs).
  const { bundlesSource } = await import('./bundledSources.mjs');
  const withAppleMusic = bundlesSource('appleMusic');
  if (context.electronPlatformName === 'win32' && withAppleMusic) {
    const { verifyWindowsCompanion } = require('../sources/appleMusic/native/windows/prepareBundle.cjs');
    await verifyWindowsCompanion(context.packager.getResourcesDir(context.appOutDir));
  }
  if (context.electronPlatformName === 'darwin') {
    if (withAppleMusic) {
      const { verifyMacCompanion } = require('../sources/appleMusic/native/macos/prepareBundle.cjs');
      await verifyMacCompanion(context.packager.getResourcesDir(context.appOutDir));
    }
    const { verifyBundledKoffi } = await import('../packaging/macos/prepare-koffi.mjs');
    await verifyBundledKoffi({
      resourcesDir: context.packager.getResourcesDir(context.appOutDir),
      arch: ARCH_NAMES[context.arch],
      version: JSON.parse(await fs.readFile(
        path.join(path.dirname(require.resolve('koffi')), 'package.json'), 'utf8',
      )).version,
    });
  }
};
