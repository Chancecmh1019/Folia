import type { FoliumClientApi } from '@folia/folium';
import { createSource, disposeSource, forgetQqBackendPort } from '../core';

// sources/qq/client/index.ts
// QQ 音樂音源模組的 client 入口：core 的 createSource 拿 folium 拼出的 env，後端請求直接發到 main 入口裡內嵌
// qq-music-api 的埠（rpc `status` 給埠，第一次問時才拉起它），musicu、診斷快照與自檢經 folium.rpc 交給 main 入口
// （main/index.ts）；名字、登入視窗、探索頁、偏好與雲盤的文字來自模組自己的語言表；在第一個 await 之前註冊（方案 §5.4）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): () => void {
    folium.sources.register(createSource({
        modId: folium.modId,
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        text: (key, params) => folium.i18n.key(key, params),
        translate: (key, params) => folium.i18n.text(key, params),
        error: (code, message, details) => folium.sources.error(code, message, details),
        isPureMusicText: text => folium.lyrics.isPureMusicText(text),
        pageStore: sourceId => folium.sources.pageStore(sourceId),
    }));
    // The embedded backend's status changed (started, stopped, restarted on another port): the next request asks the
    // main entry for the port again.
    folium.rpc.on('status', () => {
        forgetQqBackendPort();
    });
    // Switched off and unloaded: the module's timer and port go with it.
    return disposeSource;
}
