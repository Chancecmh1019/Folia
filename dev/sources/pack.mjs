#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
// dev/sources/pack.mjs
// 把建置好的內建音源模組（dist-mods/<id>/）打成能用「從 zip 安裝」裝上的包（Folium 2.0 方案 §5.1、§6.2、§11 的合規預案）。
// 用法見 dev/sources/README.md：
//
//   npm run sources:pack                      列出能打的音源
//   npm run sources:pack -- <id> [<id> …]     打這幾個（目錄名或模組 id）
//   npm run sources:pack -- --all             全部打
//
// 包裡是 <模組 id>/ 一個目錄：建置產物原樣（不帶 build.json），mod.json 補上接管要的 sources[].claims（受信表那一行，
// electron/modSystem/builtinSources.cjs）和 folia 範圍。給了私鑰就照宿主的簽名格式（electron/modSystem/modSignature.cjs）
// 在目錄裡寫 folium.sig.json；沒給就是未簽名的包。產物在 dist-mod-packs/（git 忽略）。
// 清單要原生件的（librespot、Apple Music 伴侶程式）按系統出包：帶上那個系統的一份，放在 native/<名字>/<系統>/，
// 接管副本經 api.native 用它（electron/modSystem/nativeFiles.cjs 的 MOD_NATIVE_ENTRIES）。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requireHere = createRequire(import.meta.url);
const { zipSync } = requireHere('fflate');
const { validateManifest, compareVersionStrings } = requireHere('../../electron/modSystem/manifest.cjs');
const { BUILTIN_SOURCE_TABLE } = requireHere('../../electron/modSystem/builtinSources.cjs');
const {
    SIGNATURE_FILE, SIGNATURE_FORMAT, SIGNATURE_VERSION, buildSignedMessage, computeSignedDigestDetailed, verifyModSignature,
} = requireHere('../../electron/modSystem/modSignature.cjs');
const { TRUSTED_SIGNING_KEYS } = requireHere('../../electron/modSystem/trustedKeys.cjs');
const { INSTALL_LIMITS } = requireHere('../../electron/modSystem/zipInstall.cjs');
const { DIGEST_LIMITS } = requireHere('../../electron/modSystem/modDigest.cjs');
const { modNativeRelativePath } = requireHere('../../electron/modSystem/nativeFiles.cjs');
const { WINDOWS_COMPANION_FILES } = requireHere('../../sources/appleMusic/native/windows/prepareBundle.cjs');

/** 這臺機器的 `<platform>-<arch>`：不給 --system 時出這個系統的包。 */
export const DEFAULT_SYSTEM = `${process.platform}-${process.arch}`;
const SYSTEM_PATTERN = /^[a-z0-9]+-[a-z0-9]+$/;

export const DEFAULT_DIST_ROOT = path.join(ROOT, 'dist-mods');
export const DEFAULT_PACK_ROOT = path.join(ROOT, 'dist-mod-packs');
// build.mjs 的 BUILD_STAMP：只給開發版的主程序盯著過載用，不進包（不從 build.mjs 取，免得為打包載入打包器）。
const BUILD_STAMP = 'build.json';
// 包裡每個檔案的修改時間：固定，未簽名的包同一份產物打出來位元組相同。
const ZIP_MTIME = new Date(2000, 0, 1);

/*
 * 「從 zip 安裝」（zipInstall.cjs）和內容摘要、簽名摘要（modDigest.cjs）的上限裡最緊的那份：裝得上的包也要驗得了。
 * 歸檔本身的上限是安裝時讀檔案前查的那一項。
 */
export const PACK_LIMITS = Object.freeze({
    maxArchiveBytes: INSTALL_LIMITS.maxArchiveBytes,
    maxFiles: Math.min(INSTALL_LIMITS.maxEntries, DIGEST_LIMITS.maxFiles),
    maxFileBytes: INSTALL_LIMITS.maxFileBytes,
    maxTotalBytes: Math.min(INSTALL_LIMITS.maxTotalBytes, DIGEST_LIMITS.maxTotalBytes),
});

const log = (message) => console.log(`[sources:pack] ${message}`);
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** `dir` 下的檔案（相對路徑，`/` 分隔，排好序）；有符號連結或特殊檔案時報錯（簽名摘要不收它們）。 */
const listFiles = (dir) => {
    const found = [];
    const walk = (relative) => {
        for (const entry of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
            const child = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isSymbolicLink()) throw new Error(`${child} is a symbolic link and cannot be packed`);
            if (entry.isDirectory()) walk(child);
            else if (entry.isFile()) found.push(child);
            else throw new Error(`${child} is not a regular file and cannot be packed`);
        }
    };
    walk('');
    return found.sort();
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** `distRoot` 下能打的模組目錄：有 mod.json 和 build.json（sources:build 寫的）。交回目錄名與它的 mod.json。 */
export const listPackable = (distRoot = DEFAULT_DIST_ROOT) => {
    if (!fs.existsSync(distRoot)) return [];
    return fs.readdirSync(distRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => path.join(distRoot, entry.name))
        .filter((dir) => fs.existsSync(path.join(dir, 'mod.json')) && fs.existsSync(path.join(dir, BUILD_STAMP)))
        .map((dir) => ({ name: path.basename(dir), dir, manifest: readJson(path.join(dir, 'mod.json')) }))
        .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
};

/** 按目錄名（就是短音源 id）或模組 id 找 `listPackable` 裡的那一項；找不到報錯並列出有的。 */
export const findPackable = (packable, wanted) => {
    const hit = packable.find((item) => item.name === wanted || item.manifest.id === wanted);
    if (!hit) {
        throw new Error(`No build for ${wanted}. Run npm run sources:build first. Available: ${packable.map((item) => item.name).join(', ') || 'none'}`);
    }
    return hit;
};

/*
 * 接管（方案 §5.1）要的 `sources[].claims`：這個模組在受信表裡那一行認領的短 id，連同那一行的舊 electron-store 鍵、
 * 會話分割槽、userData 目錄、媒體快取目錄下的舊快取目錄（legacyCacheDirs）。宿主核對 claims 不超出那一行（sourceOwnership.cjs 的 claimRefusal），所以照抄整行。
 * 不在受信表裡的模組沒有 claims：裝上後是第三方音源 folium.<模組 id>.<名字>。
 */
/**
 * @param {string} modId
 * @param {string} sourceId
 * @returns {{ id: string, storeKeys?: string[], partitions?: string[], userDataDirs?: string[], legacyCacheDirs?: string[] } | null}
 */
export const claimsFor = (modId, sourceId) => {
    const row = Object.hasOwn(BUILTIN_SOURCE_TABLE, modId) ? BUILTIN_SOURCE_TABLE[modId] : null;
    if (!row || !row.sources.includes(sourceId)) return null;
    /** @type {{ id: string, storeKeys?: string[], partitions?: string[], userDataDirs?: string[], legacyCacheDirs?: string[] }} */
    const claims = { id: sourceId };
    for (const field of ['storeKeys', 'partitions', 'userDataDirs', 'legacyCacheDirs']) {
        if ((row[field] ?? []).length > 0) claims[field] = [...row[field]];
    }
    return claims;
};

/*
 * 包裡的 mod.json：建置出的那份，補上 claims（已經寫了的不動）、換掉版本號（`version`，給覆蓋用：要比安裝包裡那份高）、
 * 寫上宿主範圍（`folia`，null 是不寫）。
 */
/**
 * @param {Record<string, any>} manifest
 * @param {{ version?: string | null, folia?: string | null }} [options]
 * @returns {Record<string, any>}
 */
export const packedManifest = (manifest, { version = null, folia = null } = {}) => {
    const next = { ...manifest };
    if (version !== null) next.version = version;
    if (folia !== null) next.folia = folia;
    if (Array.isArray(manifest.sources)) {
        next.sources = manifest.sources.map((entry) => {
            if (entry.claims) return entry;
            const claims = claimsFor(manifest.id, entry.id);
            return claims ? { ...entry, claims } : entry;
        });
    }
    return next;
};

/*
 * 簽名用的私鑰：PEM（PKCS#8）或 JWK 的文字。按 keyId 在受信公鑰表（trustedKeys.cjs，測試可換）裡找到那把公鑰，
 * 私鑰要和它是一對；表裡沒有、已吊銷、對不上都報錯（簽出來宿主也只會標「簽名不匹配」）。
 */
/**
 * @param {string} keyText
 * @param {string | null} keyId
 * @param {readonly { keyId: string, publicKey: { x?: string }, revoked?: boolean, channel?: string }[]} [trustedKeys]
 */
export const loadSigningKey = (keyText, keyId, trustedKeys = TRUSTED_SIGNING_KEYS) => {
    let privateKey;
    let jwkKeyId = null;
    const trimmed = String(keyText ?? '').trim();
    try {
        if (trimmed.startsWith('{')) {
            let jwk;
            // JSON.parse 的報錯會引出錯處附近的原文，那是私鑰的一段：不往外帶。
            try { jwk = JSON.parse(trimmed); } catch { throw new Error('JWK is not valid JSON'); }
            jwkKeyId = typeof jwk.kid === 'string' ? jwk.kid : null;
            privateKey = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
        } else {
            privateKey = crypto.createPrivateKey(trimmed);
        }
    } catch (error) {
        throw new Error(`Cannot read private key (expected Ed25519 PEM or JWK): ${error.message}`, { cause: error });
    }
    if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error(`Expected an Ed25519 private key, received ${privateKey.asymmetricKeyType}`);
    const id = keyId || jwkKeyId;
    if (!id) throw new Error('A private key requires a keyId (--key-id or FOLIUM_SIGNING_KEY_ID)');
    const trusted = trustedKeys.find((key) => key.keyId === id);
    if (!trusted) throw new Error(`No trusted key for ${id}. Packages signed with it will report unknown-key`);
    if (trusted.revoked) throw new Error(`${id} has been revoked`);
    const publicX = crypto.createPublicKey(privateKey).export({ format: 'jwk' }).x;
    if (publicX !== trusted.publicKey.x) throw new Error(`The private key does not match the trusted public key for ${id}`);
    return { privateKey, keyId: id, channel: trusted.channel === undefined ? 'release' : trusted.channel };
};

/** 私鑰從哪來：引數 `--key <檔案>`，或環境變數 FOLIUM_SIGNING_KEY（文字）、FOLIUM_SIGNING_KEY_FILE（檔案）。沒有是 null。 */
/**
 * @param {{ keyFile?: string | null, env?: Record<string, string | undefined> }} [options]
 * @returns {string | null}
 */
export const signingKeyText = ({ keyFile = null, env = process.env } = {}) => {
    if (keyFile) return fs.readFileSync(keyFile, 'utf8');
    if (env.FOLIUM_SIGNING_KEY) return env.FOLIUM_SIGNING_KEY;
    if (env.FOLIUM_SIGNING_KEY_FILE) return fs.readFileSync(env.FOLIUM_SIGNING_KEY_FILE, 'utf8');
    return null;
};

/*
 * 原生件從哪來。名字 → (system, root) 交回 { files: [{ from, to }] }（to 是 native/<名字>/<系統>/ 下的相對路徑），
 * 或 { none: 為什麼這個系統不帶 }。本機缺建置產物時報錯並說怎麼補（不悄悄出一個缺原生件的包；不要原生件用 --no-native）。
 */
// librespot 的現成建置目錄（包裡 prebuilds/ 下的名字）：只有這四個系統有；Linux 只帶 glibc 的。
const LIBRESPOT_PREBUILDS = Object.freeze({
    'win32-x64': 'win32-x64-msvc',
    'darwin-arm64': 'darwin-arm64',
    'linux-x64': 'linux-x64-gnu',
    'linux-arm64': 'linux-arm64-gnu',
});
const LIBRESPOT_PACKAGE = '@lox-audioserver/node-librespot';
const NATIVE_SOURCES = Object.freeze({
    librespot: (system, root) => {
        const prebuild = Object.hasOwn(LIBRESPOT_PREBUILDS, system) ? LIBRESPOT_PREBUILDS[system] : null;
        if (!prebuild) return { none: `${LIBRESPOT_PACKAGE} has no prebuild for ${system}` };
        let packageDir;
        try {
            packageDir = path.dirname(path.dirname(createRequire(path.join(root, 'package.json')).resolve(LIBRESPOT_PACKAGE)));
        } catch {
            throw new Error(`Missing optional dependency ${LIBRESPOT_PACKAGE}. Run npm ci or specify --no-native`);
        }
        // 包自己的載入器（dist/index.js 再 require ./types）、package.json（版本與許可）、這個系統的 .node。
        const wanted = ['package.json', 'dist/index.js', 'dist/types.js', `prebuilds/${prebuild}/librespot_addon.node`];
        const absent = wanted.filter((file) => !fs.existsSync(path.join(packageDir, ...file.split('/'))));
        if (absent.length > 0) throw new Error(`${packageDir} is missing ${absent.join(', ')}. Run npm ci or specify --no-native`);
        return { files: wanted.map((file) => ({ from: path.join(packageDir, ...file.split('/')), to: file })) };
    },
    'apple-music-companion': (system, root) => {
        if (system.startsWith('darwin-')) {
            return { none: 'macOS companion omitted because ZIP extraction has not been verified to preserve its signature and executable permissions' };
        }
        if (system !== 'win32-x64') return { none: `No companion for ${system}` };
        const folder = path.join(root, 'build', 'apple-music-native', 'windows');
        const absent = WINDOWS_COMPANION_FILES.filter((file) => !fs.existsSync(path.join(folder, file)));
        if (absent.length > 0) {
            throw new Error(`build/apple-music-native/windows is missing ${absent.join(', ')}. Build the Windows companion first`
                + ' (powershell -NoProfile -ExecutionPolicy Bypass -File sources/appleMusic/native/windows/buildCompanion.ps1 with the .NET SDK), or specify --no-native');
        }
        return { files: WINDOWS_COMPANION_FILES.map((file) => ({ from: path.join(folder, file), to: file })) };
    },
});

/**
 * 一個模組在 `system` 上要帶的原生件：清單 native 與受信表那一行 native 都寫了的名字（接管副本只能用這些，
 * sourceOwnership.cjs ownNative）。交回 { files: Map<包里路徑, 來源>, carried: [名字], skipped: [{ name, reason }] }。
 * @param {Record<string, any>} manifest
 * @param {string} system
 * @param {string} [root]
 */
export const nativeFilesFor = (manifest, system, root = ROOT) => {
    const row = Object.hasOwn(BUILTIN_SOURCE_TABLE, manifest.id) ? BUILTIN_SOURCE_TABLE[manifest.id] : null;
    const names = (manifest.native ?? []).filter((name) => row?.native.includes(name));
    const files = new Map();
    const carried = [];
    const skipped = [];
    for (const name of names) {
        const source = Object.hasOwn(NATIVE_SOURCES, name) ? NATIVE_SOURCES[name](system, root) : { none: 'Unknown native component' };
        if (source.none) {
            skipped.push({ name, reason: source.none });
            continue;
        }
        // 入口要和宿主找的那個對上（nativeFiles.cjs MOD_NATIVE_ENTRIES），不然裝上也找不到。
        const entry = modNativeRelativePath(name, system);
        const prefix = `native/${name}/${system}/`;
        if (!entry || !source.files.some((file) => `${prefix}${file.to}` === entry)) {
            throw new Error(`The ${name} entry for ${system} does not match MOD_NATIVE_ENTRIES`);
        }
        source.files.forEach((file) => files.set(`${prefix}${file.to}`, file.from));
        carried.push(name);
    }
    return { files, carried, skipped };
};

/*
 * 裝上之後要知道的事，只按產物和受信表那一行判斷（這裡不寫平臺名）：帶著的 deps 歸檔、清單要的原生件、claims 寫不進的
 * 舊資料、舊媒體協議、簽名與版本對覆蓋的影響。
 */
const runtimeNotes = ({ manifest, files, sizes, signature, sourceVersion, native, system }) => {
    const notes = [];
    const row = Object.hasOwn(BUILTIN_SOURCE_TABLE, manifest.id) ? BUILTIN_SOURCE_TABLE[manifest.id] : null;
    files.filter((file) => /^deps\.[0-9a-f]+\.asar$/.test(file)).forEach((file) => {
        notes.push(`Includes deps archive ${file} (${megabytes(sizes.get(file))}). The installed module reads dependencies under userData/mods/${manifest.id}/`);
    });
    (native?.carried ?? []).forEach((name) => {
        const bytes = [...native.files.keys()].filter((file) => file.startsWith(`native/${name}/`)).reduce((sum, file) => sum + sizes.get(file), 0);
        notes.push(`Includes native component ${name} (${system}, ${megabytes(bytes)}, native/${name}/${system}/). Takeovers use this package. `
            + 'A bundled installation still uses its own copy. Install only on this platform');
    });
    (native?.skipped ?? []).forEach(({ name, reason }) => {
        notes.push(`Excludes native component ${name}: ${reason}. Takeovers report native-not-in-mod for dependent features`);
    });
    if (!native && (manifest.native ?? []).length > 0) {
        notes.push(`Native components excluded (--no-native). ${manifest.native.join(', ')} report native-not-in-mod on takeover`);
    }
    if (!row) {
        notes.push('Not in trust registry. No claims. Installs as folium.<module id>.<name>');
        return notes;
    }
    (row.legacyMediaSchemes ?? []).forEach((scheme) => {
        notes.push(`Legacy media scheme ${scheme}:// is reserved for the built-in copy. Stored links return 404 after takeover`);
    });
    if (row.external) {
        notes.push('External source. Confirm takeover to reuse its short ID and previous sign-in with or without a signature');
    }
    if (row.retired && signature?.status !== 'verified') {
        notes.push('Retired source. Without an official signature it runs under folium.<module id>.<name> without previous sign-in access');
    }
    if (!signature) {
        notes.push('Unsigned package. Confirm takeover if not bundled. Replacing a built-in copy requires an official signature');
    } else if (signature.status !== 'verified') {
        notes.push(`Signature status: ${signature.status}. Only verified packages can replace built-ins. This package supports takeover only`);
    } else if (compareVersionStrings(manifest.version, sourceVersion) <= 0) {
        notes.push(`Version ${manifest.version} does not exceed ${sourceVersion}. Replacing the built-in copy requires a newer version (--version)`);
    }
    return notes;
};

/** 寫包之前查上限：每個檔案、檔案數、合計，和安裝、驗籤時一樣。 */
const checkLimits = (files, sizes, limits, { reserveFiles = 0 } = {}) => {
    // reserveFiles：之後還要加進包的檔案（簽名檔案），先給它留出位置。
    if (files.length + reserveFiles > limits.maxFiles) {
        throw new Error(`${files.length + reserveFiles} files${reserveFiles ? ' (including signature file)' : ''} exceed the ZIP installation limit of ${limits.maxFiles}`);
    }
    let total = 0;
    for (const file of files) {
        const size = sizes.get(file);
        if (size > limits.maxFileBytes) throw new Error(`${file} (${megabytes(size)}) exceeds the per-file limit of ${megabytes(limits.maxFileBytes)}`);
        total += size;
    }
    if (total > limits.maxTotalBytes) throw new Error(`Total size ${megabytes(total)} exceeds the limit of ${megabytes(limits.maxTotalBytes)}`);
    return total;
};

/*
 * 打一個包。`distDir` 是 sources:build 產出的模組目錄。options：
 *   outRoot    產物目錄（預設 dist-mod-packs/）
 *   version    換掉的版本號（null 是用建置出的）
 *   folia      宿主範圍（undefined 是 >=<儲存庫 package.json 的版本>，null 是不寫）
 *   signingKey loadSigningKey 交回的私鑰（null 是不籤）
 *   trustedKeys 驗籤用的公鑰表（測試用）
 *   limits     上限（測試用）
 *   now        簽名時間（測試用）
 *   system     原生件的系統 <platform>-<arch>（預設本機）
 *   native     帶不帶原生件（預設帶；false 是 --no-native）
 *   nativeRoot 找原生件的儲存庫根（測試用）
 * 交回 { modId, version, zipPath, archiveBytes, files, totalBytes, digest, signature, notes, manifest, system }（system：帶了原生件時是那個系統，否則 null）。
 *
 * @param {string} distDir
 * @param {{
 *   outRoot?: string, version?: string | null, folia?: string | null, signingKey?: ReturnType<typeof loadSigningKey> | null,
 *   trustedKeys?: Parameters<typeof loadSigningKey>[2], limits?: typeof PACK_LIMITS, now?: () => Date,
 *   system?: string, native?: boolean, nativeRoot?: string,
 * }} [options]
 */
export const packSource = (distDir, options = {}) => {
    const {
        outRoot = DEFAULT_PACK_ROOT, version = null, signingKey = null, trustedKeys = TRUSTED_SIGNING_KEYS,
        limits = PACK_LIMITS, now = () => new Date(), system = DEFAULT_SYSTEM, nativeRoot = ROOT,
    } = options;
    // 預設下限只是佔位：儲存庫版本號以下的宿主本來就不收 Folium 2 的模組，這一條不額外擋什麼。預釋出號（-alpha.x）去掉，
    // 宿主的範圍寫法只認 x.y.z。
    const folia = options.folia === undefined
        ? `>=${String(readJson(path.join(ROOT, 'package.json')).version).split(/[-+]/)[0]}`
        : options.folia;
    if (!SYSTEM_PATTERN.test(system)) throw new Error(`Expected system <platform>-<arch> such as win32-x64, received ${system}`);
    const built = readJson(path.join(distDir, 'mod.json'));
    const stamp = readJson(path.join(distDir, BUILD_STAMP));
    const files = listFiles(distDir).filter((file) => file !== BUILD_STAMP);
    if (files.includes(SIGNATURE_FILE)) throw new Error(`${distDir} already contains ${SIGNATURE_FILE}. Build outputs must be unsigned`);
    // build.json 的檔案表是這次建置寫下的全部：對不上說明目錄被手動改過或建置沒寫完，重新建置再打。
    const expected = [...(stamp.files ?? [])].sort();
    const extra = files.filter((file) => !expected.includes(file));
    const missing = expected.filter((file) => !files.includes(file));
    if (extra.length > 0 || missing.length > 0) {
        const sample = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? ` (${list.length} total)` : '');
        throw new Error([
            `${distDir} differs from ${BUILD_STAMP}`,
            extra.length > 0 ? `unexpected ${sample(extra)}` : null,
            missing.length > 0 ? `missing ${sample(missing)}` : null,
            'Run npm run sources:build again. If stale files are locked, close the app before rebuilding',
        ].filter(Boolean).join('; '));
    }

    const manifest = packedManifest(built, { version, folia });
    const validation = validateManifest(manifest);
    if (!validation.ok) throw new Error(`Invalid mod.json: ${validation.errors.join('; ')}`);
    if (manifest.folium !== 2 || !Array.isArray(manifest.sources)) throw new Error(`${built.id} must declare Folium 2 and sources`);

    // 包裡每個檔案從哪拷：建置產物，加上這個系統的原生件（native/<名字>/<系統>/，建置產物裡沒有 native/）。
    const from = new Map(files.map((file) => [file, path.join(distDir, ...file.split('/'))]));
    const native = options.native === false ? null : nativeFilesFor(manifest, system, nativeRoot);
    if (native) {
        for (const [file, source] of native.files) {
            if (from.has(file)) throw new Error(`Build output already contains ${file}`);
            from.set(file, source);
        }
    }
    const contentFiles = [...from.keys()].sort();
    const sizes = new Map(contentFiles.map((file) => [file, fs.statSync(from.get(file)).size]));
    const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
    sizes.set('mod.json', Buffer.byteLength(manifestText));
    checkLimits(contentFiles, sizes, limits, { reserveFiles: signingKey ? 1 : 0 });
    // 聲明瞭原生件的包按系統出（內容隨系統變）；沒宣告的、--no-native 的和以前一樣。
    const systemTag = native && native.carried.length > 0 ? system : null;

    // 在臨時目錄裡擺出裝上後的樣子：簽名摘要就按這個目錄算，和裝上後宿主驗的是同一份位元組。
    const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-sources-pack-'));
    try {
        const stageDir = path.join(stageRoot, manifest.id);
        for (const file of contentFiles) {
            const destination = path.join(stageDir, ...file.split('/'));
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.copyFileSync(from.get(file), destination);
        }
        fs.writeFileSync(path.join(stageDir, 'mod.json'), manifestText);

        const { digest } = computeSignedDigestDetailed(stageDir);
        let signature = null;
        const packedFiles = [...contentFiles];
        if (signingKey) {
            const record = {
                format: SIGNATURE_FORMAT,
                version: SIGNATURE_VERSION,
                modId: manifest.id,
                modVersion: manifest.version,
                digest,
                keyId: signingKey.keyId,
                signedAt: now().toISOString(),
            };
            record.signature = crypto.sign(null, buildSignedMessage(record), signingKey.privateKey).toString('base64');
            fs.writeFileSync(path.join(stageDir, SIGNATURE_FILE), `${JSON.stringify(record, null, 2)}\n`);
            packedFiles.push(SIGNATURE_FILE);
            // 用宿主自己的驗籤走一遍：籤壞了在這裡就知道，不等裝上。
            signature = verifyModSignature(stageDir, manifest, { keys: trustedKeys, revokedDigests: [] });
            if (signature.status !== 'verified' && signature.status !== 'beta') {
                throw new Error(`Signature verification failed: ${signature.reason ?? signature.status}`);
            }
        }

        const entries = {};
        for (const file of packedFiles.sort()) {
            const bytes = fs.readFileSync(path.join(stageDir, ...file.split('/')));
            entries[`${manifest.id}/${file}`] = [new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), { mtime: ZIP_MTIME }];
        }
        const archive = zipSync(entries, { level: 6 });
        if (archive.byteLength > limits.maxArchiveBytes) {
            throw new Error(`Archive size ${megabytes(archive.byteLength)} exceeds the ZIP installation limit of ${megabytes(limits.maxArchiveBytes)}`);
        }
        fs.mkdirSync(outRoot, { recursive: true });
        const zipPath = path.join(outRoot, `${manifest.id}-${manifest.version}${systemTag ? `-${systemTag}` : ''}${signingKey ? '' : '-unsigned'}.zip`);
        fs.writeFileSync(zipPath, archive);
        const totalBytes = [...sizes.values()].reduce((sum, size) => sum + size, 0);
        return {
            modId: manifest.id,
            version: manifest.version,
            zipPath,
            archiveBytes: archive.byteLength,
            files: packedFiles,
            totalBytes,
            digest,
            signature,
            manifest,
            system: systemTag,
            notes: runtimeNotes({ manifest, files: contentFiles, sizes, signature, sourceVersion: built.version, native, system }),
        };
    } finally {
        // 只刪自己在系統臨時目錄裡建的這一個目錄。
        fs.rmSync(stageRoot, { recursive: true, force: true });
    }
};

/** 命令列引數。沒給 id 也沒給 --all 是列出能打的。 */
export const parseArgs = (argv) => {
    const options = {
        ids: [], all: false, distRoot: DEFAULT_DIST_ROOT, outRoot: DEFAULT_PACK_ROOT, version: null, folia: undefined, keyFile: null, keyId: null,
        system: DEFAULT_SYSTEM, native: true,
    };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        const value = () => {
            const next = argv[index + 1];
            if (next === undefined) throw new Error(`${arg} requires a value`);
            index += 1;
            return next;
        };
        if (arg === '--all') options.all = true;
        else if (arg === '--dist') options.distRoot = path.resolve(value());
        else if (arg === '--out') options.outRoot = path.resolve(value());
        else if (arg === '--version') options.version = value();
        else if (arg === '--folia') {
            const range = value();
            options.folia = range === 'none' ? null : range;
        } else if (arg === '--key') options.keyFile = value();
        else if (arg === '--key-id') options.keyId = value();
        else if (arg === '--system') {
            options.system = value();
            if (!SYSTEM_PATTERN.test(options.system)) throw new Error('Expected --system <platform>-<arch>, for example win32-x64, darwin-arm64 or linux-x64');
        } else if (arg === '--no-native') options.native = false;
        else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}`);
        else options.ids.push(arg);
    }
    if (options.all && options.ids.length > 0) throw new Error('Choose either --all or explicit IDs');
    return options;
};

const printList = (packable) => {
    if (packable.length === 0) {
        log('No built sources in dist-mods/. Run npm run sources:build first');
        return;
    }
    log('Available sources (npm run sources:pack -- <id> or --all):');
    for (const item of packable) {
        const files = listFiles(item.dir).filter((file) => file !== BUILD_STAMP);
        const bytes = files.reduce((sum, file) => sum + fs.statSync(path.join(item.dir, file)).size, 0);
        const extras = [
            files.some((file) => /^deps\.[0-9a-f]+\.asar$/.test(file)) ? 'deps archive' : '',
            (item.manifest.native ?? []).length > 0 ? `native ${item.manifest.native.join(', ')} (platform-specific, --system)` : '',
        ].filter(Boolean);
        log(`  ${item.name.padEnd(12)} module ${item.manifest.id} ${item.manifest.version}  ${megabytes(bytes)}${extras.length > 0 ? '  ' + extras.join(', ') : ''}`);
    }
};

const main = () => {
    const options = parseArgs(process.argv.slice(2));
    const packable = listPackable(options.distRoot);
    if (!options.all && options.ids.length === 0) {
        printList(packable);
        return;
    }
    const targets = options.all ? packable : options.ids.map((id) => findPackable(packable, id));
    if (targets.length === 0) throw new Error('No built sources in dist-mods/. Run npm run sources:build first');
    const keyText = signingKeyText({ keyFile: options.keyFile });
    const signingKey = keyText ? loadSigningKey(keyText, options.keyId ?? process.env.FOLIUM_SIGNING_KEY_ID ?? null) : null;
    if (!signingKey) {
        log('No private key (--key <file>, FOLIUM_SIGNING_KEY or FOLIUM_SIGNING_KEY_FILE). Unsigned packages may take over unbundled sources only');
    }
    for (const target of targets) {
        const result = packSource(target.dir, {
            outRoot: options.outRoot, version: options.version, folia: options.folia, signingKey, system: options.system, native: options.native,
        });
        const signed = result.signature ? `signed (${result.signature.status}, ${signingKey.keyId})` : 'unsigned';
        log(`${target.name}: ${path.relative(ROOT, result.zipPath)}  ${megabytes(result.archiveBytes)} (unpacked ${megabytes(result.totalBytes)}, ${result.files.length} files), ${signed}`);
        log(`  Signature digest ${result.digest}`);
        result.notes.forEach((note) => log(`  - ${note}`));
    }
};

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    try {
        main();
    } catch (error) {
        console.error(`[sources:pack] ${error.message}`);
        process.exitCode = 1;
    }
}
