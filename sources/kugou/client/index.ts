import type { FoliumClientApi } from '@folia/folium';
import { createSource } from '../core';

// sources/kugou/client/index.ts
// 酷狗音源模組的 client 入口：core 的 createSource 拿 folium 拼出的 env，請求經 folium.rpc 交給 main 入口
// （main/index.ts），名字、登入視窗、雲盤和聽歌排行的文字來自模組自己的語言表；在第一個 await 之前註冊（方案 §5.4）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    folium.sources.register(createSource({
        modId: folium.modId,
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        text: (key, params) => folium.i18n.key(key, params),
        translate: (key, params) => folium.i18n.text(key, params),
        error: (code, message, details) => folium.sources.error(code, message, details),
        isPureMusicText: text => folium.lyrics.isPureMusicText(text),
        pageStore: sourceId => folium.sources.pageStore(sourceId),
    }));
}
