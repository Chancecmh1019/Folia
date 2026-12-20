import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateAdapter } from './adapter.mjs';
// packages/coven/src/host.mjs
// 找到宿主儲存庫、它的 Coven 配置和適配層。harness 不知道自己裝在哪個專案裡，專案的東西全部從這裡來：
//   根目錄：當前目錄所在 git 儲存庫的頂層（工作 session 的 worktree 裡就是那個 worktree）
//   配置：環境變數 COVEN_CONFIG > 根目錄 package.json 的 "coven": { "config": "<路徑>" } > 根目錄的 coven.config.json
//   適配層：配置裡的 "adapter"，相對配置檔案所在目錄

/** 當前目錄所在 git 儲存庫的頂層目錄。 */
export function hostRoot(cwd = process.cwd()) {
    const result = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
    if (result.status !== 0) throw new Error('要在一个 git 仓库里运行 coven');
    return path.resolve(result.stdout.trim());
}

/** 配置檔案在哪。找不到就說清楚有哪幾種寫法。 */
export function configPathOf(root, env = process.env) {
    if (env.COVEN_CONFIG) return path.resolve(root, env.COVEN_CONFIG);
    const pkgFile = path.join(root, 'package.json');
    if (fs.existsSync(pkgFile)) {
        const configured = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).coven?.config;
        if (configured) return path.resolve(root, configured);
    }
    const fallback = path.join(root, 'coven.config.json');
    if (fs.existsSync(fallback)) return fallback;
    throw new Error('找不到 Coven 配置：在 package.json 里写 "coven": { "config": "<路径>" }，或者在根目录放 coven.config.json，或者设环境变量 COVEN_CONFIG');
}

const REQUIRED_CONFIG = ['repo', 'adapter', 'leaseHours', 'timeZone', 'timeZoneLabel', 'concurrency', 'maxReviewRounds', 'roles', 'risk'];

/** 配置的形狀檢查：缺欄位直接報錯，不要跑到一半才發現。 */
export function validateConfig(config, file) {
    const missing = REQUIRED_CONFIG.filter(key => config?.[key] === undefined);
    if (missing.length > 0) throw new Error(`${file} 缺这些字段：${missing.join('、')}`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(config.repo)) throw new Error(`${file} 的 repo 要写成 owner/name`);
    for (const role of ['planner', 'generator', 'evaluator']) {
        if (!config.roles[role]?.model) throw new Error(`${file} 的 roles.${role} 要写 model 和 effort`);
    }
    return config;
}

/**
 * 讀入宿主：根目錄、配置、適配層。
 * @returns {Promise<{ root: string, config: any, configFile: string, adapter: any }>}
 */
export async function loadHost({ cwd = process.cwd(), env = process.env } = {}) {
    const root = hostRoot(cwd);
    const configFile = configPathOf(root, env);
    if (!fs.existsSync(configFile)) throw new Error(`找不到 Coven 配置 ${configFile}`);
    const config = validateConfig(JSON.parse(fs.readFileSync(configFile, 'utf8')), path.relative(root, configFile));
    const adapterFile = path.resolve(path.dirname(configFile), config.adapter);
    if (!fs.existsSync(adapterFile)) throw new Error(`找不到适配层 ${path.relative(root, adapterFile)}（配置里的 adapter）`);
    const adapter = validateAdapter((await import(pathToFileURL(adapterFile).href)).default, { config });
    return { root, config, configFile, adapter };
}

/** 給人看的配置檔案路徑（相對根目錄）。 */
export const configLabel = host => path.relative(host.root, host.configFile).replace(/\\/g, '/');
