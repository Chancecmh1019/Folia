#!/usr/bin/env node
// dev/folium/api-docs.mjs
// Generates docs/folium/api.md, the Folium API reference, from the public
// contract: src/mods/folium/contract.ts (the client entry),
// src/mods/folium/sources/contract.ts (Folium 2.0: `folium.sources` and its
// capabilities) and src/mods/folium/mainContract.ts (the main entry), the
// single sources of the API. They are written in a regular style (JSDoc, `// ----` section markers,
// one member per `;`), so a small scanner is enough; TypeScript's JS compiler
// API is not available with the native TypeScript 7 package.
//
//   node dev/folium/api-docs.mjs           write docs/folium/api.md
//   node dev/folium/api-docs.mjs --check   exit 1 when the file is out of date
//
// test/unit/mod-system/foliumApiDocs.test.ts runs the check, so a contract
// change without regenerating the reference fails the unit tests.
//
// Three tables in the reference come from tables of facts, imported or read as
// they are: the registries from the kinds table (src/mods/folium/kinds.ts), the
// events from the event types table (src/mods/folium/eventTypes.ts), and the
// permissions, with the members each unlocks, from
// electron/modSystem/foliumShared.json. Folium 1.6 only: the section of old
// names that still work comes from the two deprecation tables
// (src/mods/folium/deprecated/oldNames.ts, electron/modSystem/deprecated.cjs).

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FOLIUM_KINDS } from '../../src/mods/folium/kinds.ts';
import { FOLIUM_EVENT_TYPES } from '../../src/mods/folium/eventTypes.ts';
import { FOLIUM_OLD_CLIENT_NAMES, foliumOldNameAdvice } from '../../src/mods/folium/deprecated/oldNames.ts';

const require = createRequire(import.meta.url);
const { OLD_MAIN_NAMES, OLD_PERMISSIONS } = require('../../electron/modSystem/deprecated.cjs');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CONTRACT_PATH = path.join(ROOT, 'src', 'mods', 'folium', 'contract.ts');
export const MAIN_CONTRACT_PATH = path.join(ROOT, 'src', 'mods', 'folium', 'mainContract.ts');
export const SOURCES_CONTRACT_PATH = path.join(ROOT, 'src', 'mods', 'folium', 'sources', 'contract.ts');

/** The sources contract as it is on disk: what the generators read when they are not handed it. */
export const readSourcesContract = () => fs.readFileSync(SOURCES_CONTRACT_PATH, 'utf8');
export const OUTPUT_PATH = path.join(ROOT, 'docs', 'folium', 'api.md');
export const SHARED_PATH = path.join(ROOT, 'electron', 'modSystem', 'foliumShared.json');

/** What both sides of the mod system agree on: version, permission names, experimental names, channels. */
export const readFoliumShared = () => JSON.parse(fs.readFileSync(SHARED_PATH, 'utf8'));

// ---------------------------------------------------------------- scanning

/* Index just past the comment or string starting at `i`, or -1 when none starts there. */
const skipCommentOrString = (text, i) => {
    if (text.startsWith('//', i)) {
        const end = text.indexOf('\n', i);
        return end === -1 ? text.length : end;
    }
    if (text.startsWith('/*', i)) return text.indexOf('*/', i + 2) + 2;
    const quote = text[i];
    if (quote === '\'' || quote === '"' || quote === '`') {
        let j = i + 1;
        while (j < text.length && text[j] !== quote) j += text[j] === '\\' ? 2 : 1;
        return j + 1;
    }
    return -1;
};

/* Index of the first `stop` character at bracket depth 0 from `start` (strings and comments skipped). */
const findAtDepthZero = (text, start, stops) => {
    let depth = 0;
    for (let i = start; i < text.length; i += 1) {
        const skipped = skipCommentOrString(text, i);
        if (skipped !== -1) {
            i = skipped - 1;
            continue;
        }
        const char = text[i];
        if (depth === 0 && stops.includes(char)) return i;
        if ('({['.includes(char)) depth += 1;
        else if (')}]'.includes(char)) depth -= 1;
    }
    return -1;
};

/* JSDoc or line-comment text without comment markers, one paragraph per blank line. */
const cleanComment = (raw) => raw
    .replace(/^\/\*\*?/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map((line) => line.replace(/^\s*(\*|\/\/)\s?/, '').trimEnd())
    .join('\n')
    .trim();

const squash = (value) => value.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/,\s*\)/g, ')').replace(/\s+\)/g, ')').trim();

/* `text` without its comments (strings kept as they are). */
const stripComments = (text) => {
    let out = '';
    for (let i = 0; i < text.length;) {
        const skipped = skipCommentOrString(text, i);
        if (skipped === -1) {
            out += text[i];
            i += 1;
            continue;
        }
        if (text.startsWith('//', i) || text.startsWith('/*', i)) out += ' ';
        else out += text.slice(i, skipped);
        i = skipped;
    }
    return out;
};

/* The body of an inline object type (`{ … }` and nothing around it), or null for any other type. */
const inlineObjectBody = (type) => {
    const trimmed = type.trim();
    if (!trimmed.startsWith('{')) return null;
    const close = findAtDepthZero(trimmed, 1, ['}']);
    return close === trimmed.length - 1 ? trimmed.slice(1, close) : null;
};

/*
 * Splits an interface body into members. Comments directly above a member
 * (no blank line between) become its description. A member whose type is an
 * inline object type with described members of its own (FoliumOmniProviderInfo's
 * `supports`) carries them as `children`, and its type is shown without their
 * comments.
 */
const parseMembers = (body) => {
    const members = [];
    let i = 0;
    let doc = [];
    while (i < body.length) {
        const char = body[i];
        if (char === '\n' && /^\n[ \t]*\n/.test(body.slice(i))) doc = [];
        if (/\s/.test(char)) {
            i += 1;
            continue;
        }
        if (body.startsWith('/*', i) || body.startsWith('//', i)) {
            const end = skipCommentOrString(body, i);
            doc.push(cleanComment(body.slice(i, end)));
            i = end;
            continue;
        }
        const end = findAtDepthZero(body, i, [';']);
        const raw = body.slice(i, end === -1 ? body.length : end).trim();
        i = end === -1 ? body.length : end + 1;
        const match = /^(readonly\s+)?('[^']+'|"[^"]+"|[A-Za-z_$][\w$]*)(\?)?\s*([\s\S]*)$/.exec(raw);
        if (!match) continue;
        const [, readonly, name, optional, rest] = match;
        const isMethod = rest.startsWith('(') || rest.startsWith('<');
        const type = isMethod ? rest : rest.replace(/^:\s*/, '');
        const objectBody = isMethod ? null : inlineObjectBody(type);
        const children = objectBody !== null && /\/\*|\/\//.test(objectBody) ? parseMembers(objectBody) : [];
        members.push({
            name: name.replace(/^['"]|['"]$/g, ''),
            readonly: Boolean(readonly),
            optional: Boolean(optional),
            method: isMethod,
            type: squash(stripComments(type)),
            doc: doc.join('\n\n'),
            ...(children.length > 0 ? { children } : {}),
        });
        doc = [];
    }
    return members;
};

/*
 * Reads the contract into sections of declarations. Declarations before the
 * first `// ----` marker land in a 'Basics' section.
 */
export const parseContract = (text) => {
    const sections = [{ title: 'Basics', items: [] }];
    let i = 0;
    let doc = [];
    while (i < text.length) {
        if (text[i] === '\n' && /^\n[ \t]*\n/.test(text.slice(i))) doc = [];
        if (/\s/.test(text[i])) {
            i += 1;
            continue;
        }
        const marker = /^\/\/ -{8,} (.+)$/m.exec(text.slice(i, text.indexOf('\n', i) === -1 ? undefined : text.indexOf('\n', i)));
        if (marker && text.startsWith('// --', i)) {
            sections.push({ title: marker[1].trim(), items: [] });
            i = text.indexOf('\n', i);
            doc = [];
            continue;
        }
        if (text.startsWith('/*', i) || text.startsWith('//', i)) {
            const end = skipCommentOrString(text, i);
            doc.push(cleanComment(text.slice(i, end)));
            i = end;
            continue;
        }
        const head = /^export (interface|type|const) ([A-Za-z_$][\w$]*)/.exec(text.slice(i, i + 200));
        if (!head) {
            const lineEnd = text.indexOf('\n', i);
            i = lineEnd === -1 ? text.length : lineEnd;
            doc = [];
            continue;
        }
        const [, kind, name] = head;
        const section = sections[sections.length - 1];
        const description = doc.join('\n\n');
        doc = [];
        if (kind === 'interface') {
            const open = text.indexOf('{', i);
            const header = squash(text.slice(i + 'export interface '.length, open));
            const close = findAtDepthZero(text, open + 1, ['}']);
            section.items.push({ kind, name, header, doc: description, members: parseMembers(text.slice(open + 1, close)) });
            i = close + 1;
        } else {
            const end = findAtDepthZero(text, i, [';']);
            const source = text.slice(i + 'export '.length, end).trim();
            section.items.push({ kind, name, source: kind === 'type' ? squash(source) : source, doc: description });
            i = end + 1;
        }
    }
    return sections.filter((section) => section.items.length > 0);
};

// ---------------------------------------------------------------- rendering

// Contract section → reference heading, lookup order, and a short orientation.
const SECTION_INFO = {
    'Client API': {
        order: 1,
        title: '客戶端入口',
        intro: '模組的 `client` 入口預設匯出 `activate(folium)`，引數就是 [FoliumClientApi](#foliumclientapi)，所有能力都從這裡取。資料檔案 `folium.storage`、金鑰欄位的值 `folium.secrets`（Folium 1.7）和通往 main 入口的 `folium.rpc` 也在這一節。',
    },
    'Registry definitions': {
        order: 2,
        title: '註冊表與項目',
        intro: '`folium.registries.<名稱>.register(def)` 返回 [FoliumRegistryHandle](#foliumregistryhandle)。條目 id 由宿主加上名稱空間成為 `<modid>:<id>`；模組停用時宿主自動撤下它註冊的一切。',
    },
    'Host containers': {
        order: 3,
        title: '宿主容器與上下文',
        intro: '介面類條目都是 `mount(container, ctx) => dispose?`：宿主建立並回收容器，通過 `ctx` 提供時鐘、主題、設定、音訊等只讀資訊與訂閱。',
    },
    Events: {
        order: 4,
        title: '事件',
        intro: '`folium.events.on(type, handler, { priority })`。通知只讀、事後發出；鉤子讓處理器依次修改同一個事件物件。',
    },
    Services: {
        order: 5,
        title: '服务',
        intro: '`folium.playback` / `folium.ui` / `folium.net`，以及 Folium 1.7 的登录状态 `folium.account` 和经 Omni 只读在线音源的 `folium.omni`（两者都不需要权限；`folium.omni` 以用户在 Folia 登录的平台账号发请求），以及宿主均衡器 `folium.equalizer`（读不需要权限，写需 `equalizer.control`）；Folium 1.8 加了歌词显示设置 `folium.visualizer`：歌词画布渲染质量、歌词动画模式、内置模式的样式参数与智能动感效果（读不需要权限，写分别需 `visualizer.renderQuality`、`visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects`）；Folium 1.9 加了返回一层的 `folium.ui.back()`，以及 `folium.visualizer` 的背景类型与动画强度（写分别需 `visualizer.background`、`visualizer.animationIntensity`）；Folium 1.10 给 `folium.theme` 加了屏幕上的主题：读当前主题、按颜色做主题、把模组自己的主题盖在歌曲主题上（`apply`、`release` 需 `theme.write`）；Folium 2.5 给 `folium.visualizer` 加了场景（`listScenes` / `getScene` / `setScene`，写需 `visualizer.scene`），并加了只读的 `folium.analysis`（已存下的拍点、鼓点、人声包络）和根上的 `folium.audio`（实时频段与频谱）。需要权限的方法见[权限一览](#权限一览)；导出窗口里调用会抛 `*-unavailable-in-export-context`（`ui.icon` 除外）。',
    },
    'Shared helpers': {
        order: 6,
        title: '共享工具',
        intro: '`folium.lyrics` 與 `folium.theme`：內建歌詞動畫使用的同一批函式，主視窗與匯出視窗都可用。`folium.lyrics.parse` 是唯一的非同步方法，走本地歌詞檔案的解析流程。',
    },
    Parameters: {
        order: 7,
        title: '設定 schema',
        intro: '設定分割槽、visualizer / background 設定、tunings 與命令引數共用 [FoliumSetting](#foliumsetting)。讀到的值已合併預設值，寫入按 schema 校驗。',
    },
    DTOs: {
        order: 8,
        title: '資料結構',
        intro: '歌詞行與主題與內建 visualizer 收到的 `Line` / `Theme` 同名同義，是宿主投影出的凍結副本。',
    },
    Sources: {
        order: 9,
        title: '音源（Folium 2）',
        intro: '`folium: 2` 的音源類模組（`mod.json` 裡聲明瞭 `sources`）在 client 入口里用 `folium.sources.register` 註冊音源：註冊欄位加上一組帶版本的能力（`search@1`、`songs@1`、`playback.audio@1` …），宿主按實現了哪些能力、其中哪些成員在推導介面上的開關。`folium.sources.supports(id, version)` 說這個宿主實現了哪些能力；`folium.omni.capability` 取別的音源的自定義能力。這一節來自 [`src/mods/folium/sources/contract.ts`](../../src/mods/folium/sources/contract.ts)。`folium: 1` 的模組沒有這些成員。',
    },
    Experimental: {
        order: 10,
        title: '實驗介面',
        intro: '需要在 `mod.json` 的 `experimental` 裡選用，經 `folium.experimental[name]` 訪問；任何 minor 版本都可能變化。',
    },
    'Main API': {
        order: 11,
        title: 'main 入口（Node）',
        intro: '`mod.json` 的 `main` 指向一個 `.cjs` / `.js` 檔案，它匯出的 `activate(api)`（[FoliumMainModule](#foliummainmodule)）在 Folia 的主程序裡執行，引數是 [FoliumMainApi](#foliummainapi)。這一節來自 [`src/mods/folium/mainContract.ts`](../../src/mods/folium/mainContract.ts)。',
    },
    'Source main API': {
        order: 12,
        title: '音源類模組的 main 入口',
        intro: '音源類模組的 main 入口拿到的 `api` 比普通模組多下面這些成員（[FoliumSourceMainApi](#foliumsourcemainapi)，方案 §5.5），也不受普通模組的網路、儲存限額約束；普通模組的 `api` 沒有它們。怎麼用這些成員、要守的約定見 [寫一個音源模組](sources.md)。',
    },
    Basics: {
        order: 13,
        title: '基礎型別',
        intro: '',
    },
};

// The section of mainContract.ts: the types of the main entry's `api` and what it hands out. They render
// under the main entry heading, never under the client entry.
export const MAIN_ENTRY_SECTION = 'Main API';

const anchorOf = (name) => name.toLowerCase();

const escapeCell = (value) => value.replace(/\|/g, '\\|').replace(/\n+/g, ' ');

/* Folium type names mentioned in `text`, excluding `self`, that the reference documents. */
const referencedTypes = (text, known, self) => [...new Set(text.match(/\bFolium[A-Z]\w*/g) ?? [])]
    .filter((name) => name !== self && known.has(name));

const renderReferences = (names) => (names.length > 0
    ? `\n相關：${names.map((name) => `[${name}](#${anchorOf(name)})`).join(' · ')}\n`
    : '');

/* The interfaces an interface's header extends, by name: `A<T> extends B, C<D>` gives B and C. */
const parentsOf = (item) => {
    let rest = item.header.slice(item.name.length).trimStart();
    if (rest.startsWith('<')) {
        // Skip the type parameters: an `extends` inside them is a constraint, not a parent.
        let depth = 0;
        let end = 0;
        for (; end < rest.length; end += 1) {
            if (rest[end] === '<') depth += 1;
            else if (rest[end] === '>' && (depth -= 1) === 0) break;
        }
        rest = rest.slice(end + 1).trimStart();
    }
    const match = /^extends\s+(.+)$/.exec(rest);
    return match ? match[1].split(',').map((parent) => parent.trim().replace(/<.*$/, '')) : [];
};

/*
 * The members an interface takes from the interfaces it extends, nearest first, each with the
 * interface it is written in. A member the interface itself has (or a nearer one) is left out.
 */
const inheritedMembers = (item, interfaces) => {
    const seen = new Set(item.members.map((member) => member.name));
    const inherited = [];
    const visit = (current) => {
        for (const name of parentsOf(current)) {
            const parent = interfaces.get(name);
            if (!parent) continue;
            for (const member of parent.members) {
                if (seen.has(member.name)) continue;
                seen.add(member.name);
                inherited.push({ member, from: parent.name });
            }
            visit(parent);
        }
    };
    visit(item);
    return inherited;
};

const renderMemberRow = (member, note = '') => {
    const name = `${member.readonly ? 'readonly ' : ''}${member.name}${member.optional ? '?' : ''}${member.method ? '()' : ''}`;
    return `| \`${escapeCell(name)}\` | \`${escapeCell(member.type)}\` | ${escapeCell(`${note}${member.doc}`)} |`;
};

const renderItem = (item, known, interfaces) => {
    const lines = [`### ${item.name}`, ''];
    if (item.doc) lines.push(item.doc, '');
    if (item.kind === 'interface') {
        const signature = `interface ${item.header}`;
        if (signature !== `interface ${item.name}`) lines.push('```ts', signature, '```', '');
        const inherited = inheritedMembers(item, interfaces);
        if (item.members.length > 0 || inherited.length > 0) {
            lines.push('| 成員 | 型別 | 說明 |', '| --- | --- | --- |');
            for (const member of item.members) {
                lines.push(renderMemberRow(member));
                // The members of an inline object type, each on a row of its own under the member's name.
                for (const child of member.children ?? []) lines.push(renderMemberRow({ ...child, name: `${member.name}.${child.name}` }));
            }
            for (const { member, from } of inherited) {
                lines.push(renderMemberRow(member, `繼承自 [${from}](#${anchorOf(from)})。`));
            }
        }
        const text = [item.header, ...item.members.map((member) => member.type)].join(' ');
        lines.push(renderReferences(referencedTypes(text, known, item.name)));
    } else {
        lines.push('```ts', item.source, '```');
        lines.push(renderReferences(referencedTypes(item.source, known, item.name)));
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
};

const KINDS_HEADING = '註冊表一覽';
const PERMISSIONS_HEADING = '許可權一覽';
const EVENTS_HEADING = '事件一覽';

/*
 * The table of registries: one row per kind, from the kinds table. The definition type of each
 * comes from the contract's FoliumRegistries (`visualizers: FoliumRegistry<FoliumVisualizerDef>`).
 */
const renderKinds = (items) => {
    const registries = items.find((item) => item.name === 'FoliumRegistries');
    const defOf = (name) => /FoliumRegistry<(\w+)/.exec(registries?.members.find((member) => member.name === name)?.type ?? '')?.[1];
    const lines = [
        `### ${KINDS_HEADING}`,
        '',
        '本表由宿主裡那張條目種類表（`src/mods/folium/kinds.ts`）生成。',
        '',
        '| 登入檔 | 用途 | 條目定義 | 需要的許可權 | 匯出窗口裡 | 容器的 `data-folium-kind` |',
        '| --- | --- | --- | --- | --- | --- |',
    ];
    for (const [name, kind] of Object.entries(FOLIUM_KINDS)) {
        const def = defOf(name);
        const marks = Object.keys(kind.mounts);
        lines.push(`| ${[
            `\`${name}\``,
            escapeCell(kind.use),
            def ? `[${def}](#${anchorOf(def)})` : '—',
            kind.permission === null ? '—' : `\`${kind.permission}\``,
            kind.uiOnly ? '不生效' : '生效',
            marks.length > 0 ? marks.map((mark) => `\`${mark}\``).join('、') : '—',
        ].join(' | ')} |`);
    }
    lines.push(
        '',
        '「匯出窗口裡不生效」的登入檔在匯出窗口裡照常呼叫、照常返回控制代碼，但什麼都不登記，所以同一份程式碼兩邊都能跑。',
        '需要許可權的登入檔，模組沒有在 `mod.json` 裡宣告這個許可權時，`register` 拋 `permission-denied:<許可權>`。',
        '最後一列是這種條目的容器外層 `data-folium-kind` 屬性的取值（沒有容器的寫 —）。',
    );
    return lines.join('\n');
};

/* The table of permissions: one row per permission in foliumShared.json, with the members it guards. */
const renderPermissions = () => {
    const lines = [
        `### ${PERMISSIONS_HEADING}`,
        '',
        '本表由 `electron/modSystem/foliumShared.json` 裡每個許可權的 `guards` 生成，`npm run folium:check` 用同一張表查模組用到的成員。'
            + "`platform.*` 兩行例外：模組只能寫成 `folium.experimental['platform.raw']`，表裡的成員名只是說明；"
            + "`folium:check` 改為按程式碼裡 `request('<平台>', …)` 寫出的平臺 id 查 `platform.<平台>.read`，`.write` 要看調的是哪個介面，查不到。",
        '',
        '| 許可權 | 解鎖的成員 |',
        '| --- | --- |',
    ];
    for (const [id, permission] of Object.entries(readFoliumShared().permissions)) {
        lines.push(`| \`${id}\` | ${permission.guards.map((member) => `\`${member}\``).join('、')} |`);
    }
    lines.push(
        '',
        '`folium.*` 是 client 入口的成員，`api.*` 是 main 入口的成員；寫到哪一級就管到哪一級，`folium.storage` 管它下面的全部方法。',
        '模組沒有在 `mod.json` 的 `permissions` 裡宣告這個許可權就呼叫時，同步的成員拋 `permission-denied:<許可權>`，非同步的成員返回的 promise 以同一個錯誤拒絕。',
        '`platform.<平台>.read` / `.write` 管的是實驗介面 `platform.raw` 的 `request` 能調這個平臺的哪一類介面：讀介面要 read，改動賬號的介面還要 write（表里的 `request.write` 指這一類介面，不是一個成員）；兩者都要在 `experimental` 裡選用 `platform.raw`，宣告 write 也要同時宣告 read。',
    );
    return lines.join('\n');
};

/* The table of events: one row per event type, from the event types table. */
const renderEvents = () => {
    const lines = [
        `### ${EVENTS_HEADING}`,
        '',
        '本表由宿主裡那張事件型別表（`src/mods/folium/eventTypes.ts`）生成。',
        '',
        '| 事件 | 方式 | 需要選用的實驗介面 |',
        '| --- | --- | --- |',
    ];
    for (const [name, type] of Object.entries(FOLIUM_EVENT_TYPES)) {
        lines.push(`| \`${name}\` | ${type.dispatch === 'hook' ? '鉤子' : '通知'} | ${type.experimental === null ? '—' : `\`${type.experimental}\``} |`);
    }
    lines.push(
        '',
        '每個事件帶的內容見 [FoliumNotificationEvents](#foliumnotificationevents) 與 [FoliumHookEvents](#foliumhookevents)。',
        '不在表里的名字，`folium.events.on` 拋 `unknown-event:<名字>`；需要選用實驗介面的事件，沒有在 `mod.json` 的 `experimental` 裡選用就監聽時拋 `experimental-not-declared:<接口>`。',
    );
    return lines.join('\n');
};

const OLD_NAMES_HEADING = '仍可用的舊名字';

/*
 * Folium 1.6 only: the names Folium 2 removes, which still work and warn, from the two deprecation tables.
 * Step 2 deletes this and its two uses in renderApiDocs.
 */
const oldNamesSection = () => {
    // A name as code; a description (it has spaces) as text.
    const code = (text) => (/\s/.test(text) ? escapeCell(text) : `\`${escapeCell(text)}\``);
    const now = (row) => (row.now === null ? escapeCell(foliumOldNameAdvice(row)) : code(row.now));
    const lines = [
        `## ${OLD_NAMES_HEADING}`,
        '',
        '為 Folium 1.5 寫的模組在 Folium 1.x 裡照舊能用下面這些名字；模組用到哪一個，設定裡這個模組那一行就提醒一次。Folium 2 起它們不再有效。本表由 `src/mods/folium/deprecated/oldNames.ts` 和 `electron/modSystem/deprecated.cjs` 生成，`npm run folium:check` 用同樣的表把它們列為提醒。',
        '',
        '| 舊名字 | 現在寫 | 在哪里 |',
        '| --- | --- | --- |',
        ...Object.values(FOLIUM_OLD_CLIENT_NAMES).map((row) => `| ${code(row.old)} | ${now(row)} | client 入口 |`),
        ...Object.values(OLD_MAIN_NAMES).map((row) => `| ${code(row.old)} | ${now(row)} | main 入口 |`),
        ...Object.entries(OLD_PERMISSIONS).map(([old, id]) => `| 許可權 ${code(old)} | ${code(id)} | mod.json |`),
        '| mod.json 不認識的欄位 | 只提醒；Folium 2 起是錯誤，模組不載入 | mod.json |',
    ];
    return lines.join('\n');
};

// The generated tables, by the contract section they go under, each with its heading for the contents.
const TABLES = {
    'Client API': { heading: PERMISSIONS_HEADING, render: renderPermissions },
    'Registry definitions': { heading: KINDS_HEADING, render: renderKinds },
    Events: { heading: EVENTS_HEADING, render: renderEvents },
};

/* The whole reference as markdown, from the texts of the contract, the main contract and the sources contract. */
export const renderApiDocs = (contractText, mainContractText, sourcesContractText = readSourcesContract()) => {
    const sections = [...parseContract(contractText), ...parseContract(sourcesContractText), ...parseContract(mainContractText)]
        .map((section) => ({ ...section, info: SECTION_INFO[section.title] ?? { order: 99, title: section.title, intro: '' } }))
        .sort((left, right) => left.info.order - right.info.order);
    const items = sections.flatMap((section) => section.items);
    const known = new Set(items.map((item) => item.name));
    const interfaces = new Map(items.filter((item) => item.kind === 'interface').map((item) => [item.name, item]));
    const version = /FOLIUM_VERSION = Object\.freeze\(\{ major: (\d+), minor: (\d+) \}\)/.exec(contractText);
    if (!version) throw new Error('contract.ts has no FOLIUM_VERSION = Object.freeze({ major, minor })');

    const out = [
        '<!-- 本文件由 `npm run folium:api` 從 src/mods/folium/contract.ts、sources/contract.ts 和 mainContract.ts 生成，請勿手動修改。 -->',
        '',
        '# Folium API 參考',
        '',
        `當前契約版本：**Folium ${version[1]}.${version[2]}**。`,
        '',
        '本文列出模組能用到的全部公開型別，內容直接來自契約檔案 [`src/mods/folium/contract.ts`](../../src/mods/folium/contract.ts)',
        '（client 入口）、[`src/mods/folium/sources/contract.ts`](../../src/mods/folium/sources/contract.ts)（音源）與 [`src/mods/folium/mainContract.ts`](../../src/mods/folium/mainContract.ts)（main 入口），',
        '`mod.json` 寫 `"folium": 1` 的模組看到的介面凍結在 Folium 1.10（`folium.host.folium` 讀到 1.10，沒有標著 Folium 2 的成員）。',
        '成員說明保留契約裡的原文註釋。平臺規則（清單、許可權、生命週期、安全模型）見 [Folium 規範](../../mods/README.md)，',
        '從零開始寫模組、除錯與釋出到模組市場見 [模組開發與貢獻指南](contributing.md)，寫一個音源模組見 [寫一個音源模組](sources.md)。',
        '',
        '## 目錄',
        '',
        ...sections.map((section) => `- **${section.info.title}**：${[
            ...(TABLES[section.title] ? [`[${TABLES[section.title].heading}](#${TABLES[section.title].heading})`] : []),
            ...section.items.map((item) => `[${item.name}](#${anchorOf(item.name)})`),
        ].join(' · ')}`),
        `- **[${OLD_NAMES_HEADING}](#${OLD_NAMES_HEADING})**`,
        '',
    ];
    for (const section of sections) {
        out.push(`## ${section.info.title}`, '');
        if (section.info.intro) out.push(section.info.intro, '');
        if (TABLES[section.title]) out.push(TABLES[section.title].render(items), '');
        for (const item of section.items) out.push(renderItem(item, known, interfaces), '');
    }
    out.push(oldNamesSection(), '');
    return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const next = renderApiDocs(fs.readFileSync(CONTRACT_PATH, 'utf8'), fs.readFileSync(MAIN_CONTRACT_PATH, 'utf8'));
    if (process.argv.includes('--check')) {
        const current = fs.existsSync(OUTPUT_PATH) ? fs.readFileSync(OUTPUT_PATH, 'utf8') : '';
        if (current !== next) {
            console.error('docs/folium/api.md is out of date: run `npm run folium:api`');
            process.exit(1);
        }
        console.log('docs/folium/api.md is up to date');
    } else {
        fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
        fs.writeFileSync(OUTPUT_PATH, next);
        console.log(`wrote ${path.relative(ROOT, OUTPUT_PATH)}`);
    }
}
