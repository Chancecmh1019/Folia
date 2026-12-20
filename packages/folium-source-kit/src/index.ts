// packages/folium-source-kit/src/index.ts
// 音源模組共用的純函式（Folium 2.0 方案 §6.1）。音源（sources/<id>/）和宿主都從這裡取：
// `import { … } from '@folia/folium-source-kit'`（別名在 tsconfig、vite、vitest 與 dev/sources/build.mjs 裡各配一處）。
// 只放純 TypeScript：不 import 包外的任何東西（D308），不碰 DOM 以外的平臺介面，不認識任何平臺。

export { codeText, errorFields, errorMessage } from './errorText';
export { MAX_KEPT, createHandedOut, cursorWords, stampCursor } from './exploreReads';
export { PERSONAL_FM_MODE_INFO, personalFmModes, type PersonalFmModeId, type PersonalFmModeInfo } from './fmModes';
export { krcDecrypt } from './krcDecrypt';
export { qrcDecrypt } from './qrcDecrypt';
export { LOGIN_REQUEST_LIMIT_MS, LoginRequestTimeout, dropLoginRequestLimits, isLoginRequestTimeout, withLoginRequestLimit } from './loginRequestLimit';
