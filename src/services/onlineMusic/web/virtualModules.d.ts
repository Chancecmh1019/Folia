// src/services/onlineMusic/web/virtualModules.d.ts
// 網頁版用的音源模組「包」：dev/sources/webSourcePlugin.mjs 在建置期把 sources/<id>/ 的 mod.json 與語言表（zh-TW 由 zh-CN
// 生成）以 Vite 虛擬模組提供，沒有真實檔案可供 TS 解析，所以要這份宣告。

declare module 'virtual:folia-source/*' {
    import type { WebSourcePackage } from '@/services/onlineMusic/web/foliumWebSource';
    const source: WebSourcePackage;
    export default source;
}

// The platforms this build carries (FOLIA_BUNDLED_SOURCES), each registered by its web/<id>.ts: web/index.ts's WEB_SOURCES.
declare module 'virtual:folia-web-sources' {
    import type { WebSource } from '@/services/onlineMusic/web';
    const sources: readonly WebSource[];
    export default sources;
}
