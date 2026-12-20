#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// dev/sources/typecheck.mjs
// `npm run typecheck` 的後半段：音源模組和它們的共用包各按自己的 tsconfig 編譯，不用根 tsconfig 的 `@/` 別名，
// 所以它們 import 宿主（src/、electron/）在這裡就過不了型別檢查（方案 §6.1：sources/ 只對著 mods/folium.d.ts 和 kit 編譯）。
//   packages/folium-source-kit       只有 ES2022 與 DOM 的型別
//   packages/lyric-fallback          同上，另認 kit 的別名（宿主的匿名歌詞保底，只用 kit）
//   sources/                         每個音源目錄的 core/、client/、main/（還沒有音源時跳過：tsc 沒有輸入會報錯）
//   test/fixtures/folium-sources/    建置與測試夾具，規則同 sources/

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// typescript 的 exports 不開放 bin/，按它自己 package.json 的 bin 找。
const TYPESCRIPT = path.join(ROOT, 'node_modules', 'typescript');
const tsc = path.join(TYPESCRIPT, JSON.parse(fs.readFileSync(path.join(TYPESCRIPT, 'package.json'), 'utf8')).bin.tsc);

/** 一個目錄下有沒有音源目錄（帶 mod.json 的子目錄）。 */
const hasSourceDirs = (dir) => fs.existsSync(dir) && fs.readdirSync(dir, { withFileTypes: true })
    .some((entry) => entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, 'mod.json')));

const projects = [
    'packages/folium-source-kit/tsconfig.json',
    'packages/lyric-fallback/tsconfig.json',
    ...(hasSourceDirs(path.join(ROOT, 'sources')) ? ['sources/tsconfig.json'] : []),
    'test/fixtures/folium-sources/tsconfig.json',
];

let failed = false;
for (const project of projects) {
    const result = spawnSync(process.execPath, [tsc, '-p', project], { cwd: ROOT, stdio: 'inherit' });
    if (result.status !== 0) {
        console.error(`[typecheck] ${project} 没有通过`);
        failed = true;
    }
}
if (failed) process.exitCode = 1;
