import type { FoliumClientApi } from '@folia/folium';
import { connectBodianTransport } from './bodianTransport';
import { createBodianSource } from './bodianProvider';

// sources/bodian/client/index.ts
// 波點音源模組的 client 入口：請求經 folium.rpc 交給 main 入口，名字和登入視窗的文字來自模組自己的語言表，
// 在第一個 await 之前註冊（方案 §5.4 末尾的約定）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    connectBodianTransport({
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
    });
    folium.sources.register(createBodianSource({
        text: key => folium.i18n.key(key),
        isPureMusicText: text => folium.lyrics.isPureMusicText(text),
    }));
}
