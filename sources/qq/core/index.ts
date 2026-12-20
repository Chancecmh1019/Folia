import type { FoliumSourceDef } from '@folia/folium';
import { setQqEnv, type QqSourceEnv } from './qqEnv';
import { createQqSource, resetQqProviderRuntimeCache } from './qqProvider';
import { resetQqTransportRuntimeCache } from './qqTransport';

// sources/qq/core/index.ts
// QQ 音樂音源的 core（方案 §8）：createSource(env) 交回音源定義，三處用它：桌面版模組的 client（client/index.ts，env 由
// folium 拼出）、網頁版（src/services/onlineMusic/web/qq.ts，env 由宿主拼出，另給 `web`）、單測
// （test/unit/helpers/builtinSources.ts 的測試 env）。只 import @folia/folium 的型別和 kit。
// core 的各個檔案照遷之前的樣子把狀態放在模組裡，所以 env 也放在模組裡（qqEnv.ts）：最後一次 createSource 的那個算數，
// 它先丟掉上一個音源留下的東西。

export type { QqSourceEnv, QqWebEnv } from './qqEnv';
export type { QqBackendStatus, QqMusicuAnswer, QqMusicuRequest, QqOperation, QqParams } from './qqTransport';
export { QQ_OPERATIONS, QQ_MUSICU_URL, forgetQqBackendPort } from './qqTransport';
// The picture hosts covers@1 knows, and those the web build fetches through the lyric proxy (no CORS headers). Under
// names without the platform's, so the web build's file (src/services/onlineMusic/web/) names it no more than it must.
export { QQ_COVER_HOSTS as COVER_HOSTS, QQ_PROXIED_COVER_HOSTS as PROXIED_COVER_HOSTS } from './qqCovers';

/** The source (`qq`). */
export const createSource = (env: QqSourceEnv): FoliumSourceDef => {
    setQqEnv(env);
    resetQqTransportRuntimeCache();
    resetQqProviderRuntimeCache();
    return createQqSource();
};

/**
 * What the source leaves when it stops: the hourly session refresh (a timer the module keeps, which would go on asking
 * a closed port, or start the backend of a source only used for matching), the backend's port and the cached answers.
 */
export const disposeSource = (): void => {
    resetQqProviderRuntimeCache();
    resetQqTransportRuntimeCache();
};
