// packages/coven/src/index.mjs
// 給適配層和測試用的公開介面。命令列入口在 bin/coven.mjs。

export { defineAdapter, deterministicKinds, manualKinds, validateAdapter } from './adapter.mjs';
export { catalogueLabel, GENRES, runLabel, scopeLabel, taskLabel, TEMPOS, tempoLabel } from './catalogue.mjs';
export { resolveClaims } from './claim.mjs';
export { BLOCKED_CODE, COVEN_CODES } from './codes.mjs';
export { isRelativePath } from './contract.mjs';
export { loadHost } from './host.mjs';
export { maxRisk, RISKS, riskRank, sensitiveRiskOf } from './risk.mjs';
