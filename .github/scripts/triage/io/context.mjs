// .github/scripts/triage/io/context.mjs
// 讀取儲存庫內的 triage 配置、issue 模板和 prompt，並組裝成各入口共用的執行上下文。

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMode, validateConfig } from '../lib/config.mjs';
import { validatePlaybook } from '../lib/login-diagnosis.mjs';
import { templateLinesFrom } from '../lib/parse-issue.mjs';

const GITHUB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// 讀取 config.json，並把掃碼登入的已知原因表掛在 config.loginPlaybook 上。
export function loadConfig() {
    const config = validateConfig(JSON.parse(readFileSync(join(GITHUB_DIR, 'triage/config.json'), 'utf8')));
    config.loginPlaybook = validatePlaybook(JSON.parse(readFileSync(join(GITHUB_DIR, 'triage/login-playbook.json'), 'utf8')));
    return config;
}

export function loadTemplateLines() {
    const dir = join(GITHUB_DIR, 'ISSUE_TEMPLATE');
    return templateLinesFrom(readdirSync(dir).filter(name => name.endsWith('.md')).map(name => readFileSync(join(dir, name), 'utf8')));
}

// 讀取 prompt 模板並填入模組列表、超範圍主題和已支援的平臺（config.supportedPlatforms，單測核對它和 sources/ 下的音源一致）。
export function loadPrompts(config) {
    const read = name => readFileSync(join(GITHUB_DIR, 'triage/prompts', name), 'utf8');
    const modules = Object.entries(config.modules).map(([id, description]) => `  - \`${id}\`：${description}`).join('\n');
    const outOfScope = config.outOfScope.map(item => `    - \`${item.id}\`：${item.description}`).join('\n');
    const playbook = (config.loginPlaybook?.causes ?? [])
        .map(cause => `- \`${cause.id}\`（${cause.providers.join(' / ') || '所有平台'}）：${cause.title}。特征：${cause.symptoms}`)
        .join('\n');
    return {
        classify: read('issue-classify.md').replace('{{modules}}', modules).replace('{{outOfScope}}', outOfScope).replaceAll('{{supportedPlatforms}}', config.supportedPlatforms.join('、')),
        duplicateConfirm: read('duplicate-confirm.md'),
        loginDiagnose: read('login-diagnose.md').replace('{{playbook}}', playbook),
    };
}

export function modeFromEnv(config, env = process.env) {
    return resolveMode({
        dispatchDryRun: env.TRIAGE_DISPATCH_DRY_RUN === 'true',
        varMode: env.TRIAGE_MODE || undefined,
        configMode: config.mode,
    });
}

export function readEvent(env = process.env) {
    return env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
}
