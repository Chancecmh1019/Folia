import type { FoliumClientApi } from '@folia/folium';
import { connectFnMusicTransport } from './fnmusicTransport';
import { createFnMusicSource } from './fnmusicProvider';

// sources/fnmusic/client/index.ts
// 飛牛音源模組的 client 入口：請求經 folium.rpc 交給 main 入口，名字、登入視窗與登入表單的文字來自模組自己的
// 語言表，在第一個 await 之前註冊（方案 §5.4 末尾的約定）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    connectFnMusicTransport({
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
    });
    folium.sources.register(createFnMusicSource({ text: key => folium.i18n.key(key) }));
}
