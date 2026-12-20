// dev/dedicatus/checks/foliumApi.mjs
// D513：同一個 Folium 大版本里，非實驗性介面只加不改（#440、#429、#567）。拿 diff 看生成的 mods/folium.d.ts：
// 穩定部分有刪除或改寫的行、而大版本（electron/modSystem/foliumShared.json 的 version.major）沒變，報 error；
// 穩定部分有新增的行、而小版本沒變，也報 error（新增穩定介面要升 minor）。註釋的改動不算；實驗部分
// （“---- Experimental”一節，以及文件註釋帶實驗標記的宣告或成員，見 experimentalLines）不受限。
// Folium 2.0（方案 §10「交付」）：音源介面（Sources、Source main API 兩節）標「預覽」期間曾整節算實驗部分；
// 預覽標記在 edge 合進 main 之前去掉了，這兩節和別處一樣只加不改（維護者 2026-11-20 定）。
// 寫著版本號的那一行（FOLIUM_VERSION）不算介面：升 minor 就是改它，它該怎麼變由上面兩條管。

export const FOLIUM_TYPES = 'mods/folium.d.ts';
export const FOLIUM_VERSION_FILE = 'electron/modSystem/foliumShared.json';

const isComment = text => /^\s*(\/\/|\/\*|\*)/.test(text) || text.trim() === '';

/** 生成的型別裡寫著契約版本號的那一行。 */
const isVersionLine = text => /^export declare const FOLIUM_VERSION\b/.test(text);

/** 文件註釋裡的實驗標記：EXPERIMENTAL，或者 “(experimental, `omni.hooks`)” 這樣的括注；只是提到 experimental 這個詞的不算。 */
const EXPERIMENTAL_MARK = /EXPERIMENTAL|\(experimental\b/;

/**
 * 每一行是不是實驗部分：在 Experimental 一節裡；或者屬於一條文件註釋帶實驗標記的宣告或成員，
 * 從那段註釋一直到它結束（同一層的 `;`、`,`、`}` 結尾）；或者在這樣一條宣告的花括號裡面（裡面的成員各有自己的
 * 文件註釋也一樣）。
 * @param {string} text
 * @returns {boolean[]} 下標從 1 起（第 0 項不用）
 */
export function experimentalLines(text) {
    const flags = [false];
    /** 每一層花括號是不是實驗的；第 0 層是檔案頂層。 */
    const scopes = [false];
    let section = false;
    let inDoc = false;
    let docIsExperimental = false;
    let pending = false;
    let member = false;
    let memberDepth = 1;
    for (const line of text.split('\n')) {
        if (/^\/\/ -{8,} /.test(line)) {
            section = /Experimental/i.test(line);
            pending = false;
            member = false;
        }
        if (/^\s*\/\*\*/.test(line)) {
            inDoc = true;
            docIsExperimental = false;
        }
        if (inDoc) {
            if (EXPERIMENTAL_MARK.test(line)) docIsExperimental = true;
            flags.push(section || scopes.at(-1) || docIsExperimental);
            if (/\*\//.test(line)) {
                inDoc = false;
                pending = docIsExperimental;
                member = false;
            }
            continue;
        }
        const code = line.replace(/\/\/.*$/, '').replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "''");
        if (code.trim() === '') {
            flags.push(section || scopes.at(-1));
            if (line.trim() === '') {
                pending = false;
                member = false;
            }
            continue;
        }
        if (pending) {
            member = true;
            memberDepth = scopes.length;
            pending = false;
        }
        const experimental = section || scopes.at(-1) || member;
        flags.push(experimental);
        for (const char of code) {
            if (char === '{') scopes.push(experimental);
            else if (char === '}' && scopes.length > 1) scopes.pop();
        }
        if (member && scopes.length <= memberDepth && /[;,}]\s*$/.test(code)) member = false;
    }
    return flags;
}

/**
 * @param {import('../diff.mjs').FileDiff[]} files
 * @param {{ readBase: (file: string) => string | null, readCurrent: (file: string) => string | null }} read
 */
export function checkFoliumApi(files, { readBase, readCurrent }) {
    const diff = files.find(file => file.newPath === FOLIUM_TYPES || file.oldPath === FOLIUM_TYPES);
    if (!diff) return [];
    const before = readBase(FOLIUM_TYPES);
    const after = readCurrent(FOLIUM_TYPES);
    if (before === null || after === null) return [];
    const oldFlags = experimentalLines(before);
    const newFlags = experimentalLines(after);
    const counts = text => !isComment(text) && !isVersionLine(text);
    const removed = diff.removed.filter(entry => counts(entry.text) && !oldFlags[entry.oldLine]);
    const added = diff.added.filter(entry => counts(entry.text) && !newFlags[entry.newLine]);
    // 改一行在 diff 裡是一刪一加：成對的算“改動”，只報一次（按刪除行）
    const removedTexts = new Set(removed.map(entry => entry.text.trim()));
    const addedOnly = added.filter(entry => !removedTexts.has(entry.text.trim()));

    const versionsOf = text => {
        try {
            const shared = JSON.parse(text ?? '');
            return { host: shared.version ?? null, one: shared.foliumOneVersion ?? null };
        } catch {
            return { host: null, one: null };
        }
    };
    const { host: oldVersion, one: oldOne } = versionsOf(readBase(FOLIUM_VERSION_FILE));
    const { host: newVersion, one: newOne } = versionsOf(readCurrent(FOLIUM_VERSION_FILE));
    if (!oldVersion || !newVersion) return [];
    const majorBumped = newVersion.major > oldVersion.major;
    // Folium 2.0（方案 §9）：`folium: 1` 讀到的版本單獨記在 foliumOneVersion。main 上新加的 1.x 介面同步進來時
    // 宿主版本不動，升的是這一個，也算升了小版本。
    const oneBumped = Boolean(oldOne && newOne && newOne.major === oldOne.major && newOne.minor > oldOne.minor);
    const minorBumped = majorBumped || newVersion.minor > oldVersion.minor || oneBumped;

    const findings = [];
    if (removed.length > 0 && !majorBumped) {
        findings.push(...removed.slice(0, 10).map(entry => ({
            code: 'D513',
            file: FOLIUM_TYPES,
            line: entry.newLine || undefined,
            message: `Folium ${oldVersion.major}.x 的稳定接口被删改：${entry.text.trim().slice(0, 80)}（只加不改；确要改，先改成实验接口，或升大版本）`,
            key: `D513:removed:${entry.text.trim()}`,
        })));
    }
    if (addedOnly.length > 0 && !minorBumped) {
        findings.push({
            code: 'D513',
            file: FOLIUM_TYPES,
            line: addedOnly[0].newLine,
            message: `新增了 ${addedOnly.length} 行稳定接口，但 Folium 小版本没升（${FOLIUM_VERSION_FILE} 的 version.minor；只加 1.x 接口时是 foliumOneVersion.minor）`,
            key: 'D513:added',
        });
    }
    return findings;
}
