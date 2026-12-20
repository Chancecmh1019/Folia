// .github/scripts/triage/lib/config.mjs
// triage 配置的校驗與查詢。結構不對就直接 throw：workflow 變紅比帶著錯配置去改 issue 安全。

const REQUIRED_SECTIONS = ['labels', 'modules', 'supportedPlatforms', 'aggregates', 'outOfScope', 'providerRequest', 'pausedAreas', 'thresholds', 'llm', 'breaker', 'pr', 'wishlist', 'stale'];

export const MODES = ['off', 'dry-run', 'live'];

// 校驗並返回配置物件；只做結構檢查，不補預設值，配置檔案就是唯一真相。
export function validateConfig(config) {
    if (!config || typeof config !== 'object') throw new Error('triage config: 不是对象');
    if (config.version !== 1) throw new Error(`triage config: 不支持的 version ${config.version}`);
    if (!MODES.includes(config.mode)) throw new Error(`triage config: mode 必须是 ${MODES.join('/')}`);
    for (const key of REQUIRED_SECTIONS) {
        if (config[key] === undefined) throw new Error(`triage config: 缺少 ${key}`);
    }
    if (!config.modules.general) throw new Error('triage config: modules 必须包含兜底的 general');
    for (const id of Object.keys(config.modules)) {
        if (!config.labels.managed[moduleLabel(id)]) throw new Error(`triage config: 模块 ${id} 没有对应的受管标签`);
    }
    for (const aggregate of config.aggregates) {
        if (!Number.isInteger(aggregate.issue) || !aggregate.provider) throw new Error(`triage config: 汇总 issue ${aggregate.id} 配置不完整`);
    }
    return config;
}

export const moduleLabel = id => `module: ${id}`;

// 標籤白名單支援末尾 `*` 通配，例如 `module: *`。
export function matchesLabelPattern(name, patterns) {
    return patterns.some(pattern => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern));
}

export const canBotAdd = (config, name) => matchesLabelPattern(name, config.labels.botMayAdd);
export const canBotRemove = (config, name) => matchesLabelPattern(name, config.labels.botMayRemove);

export const isMaintainerAssociation = (config, association) => config.maintainerAssociations.includes(association);

// 生效模式：dispatch 勾選 dry_run 時強制 dry-run；否則儲存庫變數優先於配置。
// dispatch 不能把模式抬得比儲存庫變數更高，live 只能由儲存庫變數顯式開啟。
export function resolveMode({ dispatchDryRun, varMode, configMode }) {
    const base = MODES.includes(varMode) ? varMode : configMode;
    if (base === 'off') return 'off';
    if (dispatchDryRun) return 'dry-run';
    return base;
}
