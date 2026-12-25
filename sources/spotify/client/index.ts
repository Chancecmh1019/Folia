import type { FoliumClientApi, FoliumSourceHandle } from '@folia/folium';
import { connectSpotifyTransport } from './spotifyTransport';
import { connectSpotifyPlaybackMode } from './spotifySoloistPlayback';
import { createSpotifySource } from './spotifyProvider';
import { startSpotifyConnect } from './spotifyConnect';

// sources/spotify/client/index.ts
// Spotify 音源模組的 client 入口：請求經 folium.rpc 交給 main 入口；短名、登入視窗的字、兩種播放方式與 Soloist
// 配置清單的字、「已點讚的歌曲」、探索頁的字來自模組自己的語言表。播放方式（標準 / Soloist）一變就
// handle.changed()，宿主重讀這個音源（routeOf 隨之改走音訊或外部播放器）。在第一個 await 之前註冊（方案 §5.4
// 末尾的約定）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    connectSpotifyTransport({
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
    });
    let handle: FoliumSourceHandle | null = null;
    connectSpotifyPlaybackMode(() => handle?.changed());
    handle = folium.sources.register(createSpotifySource({
        text: (key, params) => folium.i18n.key(key, params),
        translate: key => folium.i18n.text(key),
    }));
    folium.onDispose(startSpotifyConnect(folium));
}
