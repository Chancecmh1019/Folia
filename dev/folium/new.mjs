#!/usr/bin/env node
// dev/folium/new.mjs
// `npm run folium:new <folder>`: writes a starting mod. `mod.json` is the
// smallest one the app accepts; `client.mjs` registers one lyric style, uses the
// context's helpers (so it has nothing to undo by hand) and points at
// mods/folium.d.ts for editor hints. With `--main` it also writes `index.cjs`, a
// main entry that answers an rpc call, and `client.mjs` gets a command that
// makes that call. What it writes passes `npm run folium:check`, and the command
// says so by running that check.
//
//   node dev/folium/new.mjs <folder> [--main]     a path, or a name: the mod then goes to mods/<name>
//   The folder's name becomes the mod's id (lower-case letters, digits and "-").
//   An existing folder is never written into.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFoliumMod, resolveModFolder } from './check.mjs';
import { readFoliumShared } from './api-docs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES_FILE = path.join(ROOT, 'mods', 'folium.d.ts');
const CHECK_FILE = path.join(ROOT, 'dev', 'folium', 'check.mjs');

const USAGE = `usage: npm run folium:new <folder>          (add -- --main for a main entry too)
       node dev/folium/new.mjs <folder> [--main]
  <folder>  a path, or a name: the mod then goes to mods/<name>. The folder's name becomes the mod's id.
  --main    also write index.cjs, a main entry that runs in Node, and a command in client.mjs that calls it.
  --help    show this.`;

const manifestOf = (id, main) => `${JSON.stringify({
    folium: readFoliumShared().version.major,
    id,
    name: id,
    version: '0.1.0',
    description: '',
    ...(main ? { main: 'index.cjs' } : {}),
    client: 'client.mjs',
}, null, 2)}\n`;

/* What `--main` adds to activate(): a command that hands its work to the main entry. */
const commandOf = (id) => `

  // 一條命令，出現在模組面板和命令面板裡。run 把活交給 main 入口（index.cjs），
  // 它的答覆顯示在命令的結果裡。
  folium.registries.commands.register({
    id: 'hello',
    label: { 'zh-TW': '${id}：詢問主程序', en: '${id}: ask the main entry' },
    run: () => folium.rpc.call('hello'),
  });`;

/* `types` is how the client entry reaches the type file from where it is, e.g. "../folium". */
const clientOf = (id, types, main) => `// ${id}/client.mjs
// 由 \`npm run folium:new\` 生成的起點：登記一個歌詞動畫，居中顯示當前這一行。
// 它用的是宿主給的現成函式（ctx.onChange），所以沒有要自己取消的東西：
// 這個歌詞動畫被換掉、模組被停掉時，宿主替它停掉監聽、拿走容器。
// 下面的 @typedef 只給編輯器看（補全和每個成員的說明），執行時不起作用。

/** @typedef {import('${types}').FoliumClientApi} Folium */
/** @typedef {import('${types}').FoliumStageContext} StageContext */

/** @param {Folium} folium */
export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'main',
    label: { 'zh-TW': '${id}', en: '${id}' },
    mount: (container, ctx) => mount(folium, container, ctx),
  });${main ? commandOf(id) : ''}
}

/**
 * 掛載一次。之後換行、暫停、換主題、改顯示設定，宿主都會呼叫 draw，不會重新掛載。
 * @param {Folium} folium
 * @param {HTMLElement} container
 * @param {StageContext} ctx
 */
function mount(folium, container, ctx) {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;padding:0 8%;text-align:center;line-height:1.3;';
  container.appendChild(box);

  const draw = () => {
    const theme = ctx.getTheme();
    const index = ctx.staticMode ? ctx.staticLineIndex : ctx.getLineIndex();
    const line = index !== null && index >= 0 ? ctx.lines[index] : null;
    box.textContent = line ? line.fullText : '';
    box.style.color = theme.primaryColor;
    box.style.fontFamily = folium.theme.resolveFontStack(theme);
    box.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 600));
    box.style.fontSize = \`\${48 * ctx.getDisplay().lyricsFontScale}px\`;
  };

  draw();
  ctx.onChange(draw);
}
`;

const mainOf = (id, types) => `// ${id}/index.cjs
// 由 \`npm run folium:new -- --main\` 生成：模組的 main 入口，在 Folia 的主程序裡執行（Node）。
// 它答 client.mjs 裡那條命令的 folium.rpc.call('hello')。要在模組停掉時收拾的東西
// （定時器、子程序、監聽），交給 api.onDispose。
// 下面的 @typedef 只給編輯器看，執行時不起作用。

'use strict';

/** @typedef {import('${types}').FoliumMainApi} MainApi */

/** @param {MainApi} api */
module.exports = function activate(api) {
  api.rpc.handle('hello', () => \`\${api.manifest.name} 的 main 入口在 Node \${process.version} 里运行\`);
};
`;

const isInside = (parent, child) => {
    const relative = path.relative(parent, child);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

/**
 * How an entry in `directory` reaches the type file: an import path without the extension. Inside
 * this repository that is a path to mods/folium.d.ts. Outside it, the entry expects a copy next to
 * the mod's folder (`copyTo`), so that the path stays right wherever the repository is.
 */
export const typesImportFor = (directory) => {
    if (!isInside(ROOT, directory)) {
        return { path: '../folium', copyTo: path.join(path.dirname(directory), 'folium.d.ts') };
    }
    const asImport = path.relative(directory, TYPES_FILE).replace(/\\/g, '/').replace(/\.d\.ts$/, '');
    return { path: asImport.startsWith('.') ? asImport : `./${asImport}`, copyTo: null };
};

/** The command that checks the mod again: the npm script for a folder under mods/, node elsewhere. */
export const checkCommandFor = (directory) => {
    if (path.dirname(directory) === path.join(ROOT, 'mods')) {
        return `npm run folium:check ${path.basename(directory)}`;
    }
    const quote = (value) => (/\s/.test(value) ? `"${value}"` : value);
    const script = isInside(process.cwd(), CHECK_FILE) ? path.relative(process.cwd(), CHECK_FILE) : CHECK_FILE;
    return `node ${quote(script.replace(/\\/g, '/'))} ${quote(directory)}`;
};

/**
 * Writes the starting mod into `directory`, which must not exist yet; with `main`, a main entry
 * too. Outside this repository it also copies the type file next to the mod's folder, when none is
 * there. Returns what the check says about the mod, and the files written. Throws when the
 * folder's name cannot be a mod id or the folder is there.
 */
export const createFoliumMod = (directory, { main = false } = {}) => {
    const id = path.basename(directory);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
        throw new Error(`"${id}" cannot be a mod id: use lower-case letters, digits and "-", starting with a letter or a digit`);
    }
    if (fs.existsSync(directory)) {
        throw new Error(`${directory} is already there: nothing was written`);
    }
    const types = typesImportFor(directory);
    const files = [
        ['mod.json', manifestOf(id, main)],
        ['client.mjs', clientOf(id, types.path, main)],
        ...(main ? [['index.cjs', mainOf(id, types.path)]] : []),
    ];
    fs.mkdirSync(directory, { recursive: true });
    const written = files.map(([name, text]) => {
        fs.writeFileSync(path.join(directory, name), text);
        return path.join(directory, name);
    });
    if (types.copyTo && !fs.existsSync(types.copyTo)) {
        fs.copyFileSync(TYPES_FILE, types.copyTo);
        written.push(types.copyTo);
    }
    return { ...checkFoliumMod(directory), written };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
        console.log(USAGE);
        process.exit(0);
    }
    const unknown = args.filter((arg) => arg.startsWith('-') && arg !== '--main');
    const given = args.filter((arg) => !arg.startsWith('-'));
    if (unknown.length > 0 || given.length !== 1) {
        console.error(unknown.length > 0 ? `unknown option ${unknown.join(', ')}` : 'name one folder');
        console.error(USAGE);
        process.exit(2);
    }
    const directory = resolveModFolder(given[0]);
    try {
        const { ok, problems, written } = createFoliumMod(directory, { main: args.includes('--main') });
        written.forEach((file) => console.log(`wrote ${file}`));
        if (!ok) {
            problems.forEach((problem) => console.error(`  problem: ${problem}`));
            process.exit(1);
        }
        const copy = typesImportFor(directory).copyTo;
        if (copy && !written.includes(copy)) {
            console.log(`${copy} was already there and is kept: copy ${TYPES_FILE} over it when Folia's types change.`);
        }
        console.log(`The check finds no problem in it. To check it again after a change: ${checkCommandFor(directory)}`);
        console.log('Next: start the app (npm run dev:electron), open Settings > Mods, press Reload, enable the mod,');
        console.log('then choose it under the lyric styles. docs/folium/quickstart.md has the steps.');
        if (args.includes('--main')) {
            console.log('Its command is in the mod\'s row in Settings > Mods and in the command palette.');
        }
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}
