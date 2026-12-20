import type { FoliumSourceMainApi, FoliumSourceSeal } from '@folia/folium';
import { createFnmusicApiBridge } from './fnmusicApiBridge.cjs';
import type { FnMusicSafeStorage } from './fnmusicApiBridge.cjs';

// sources/fnmusic/main/index.ts
// 飛牛音源模組的 main 入口：遷之前 main.cjs 裡的那一塊（createFnmusicApiBridge、folia-fnmusic:// 協議、
// fnmusic-api-request 通道）接到 api.* 上：
//   - 伺服器地址、token 與裝置 id：api.legacy.store（受信表認領的 fnmusic-config、fnmusic-device-id，升級來的
//     登入還在），加密用 api.seal（Linux 的 basic_text 讀作不可用，和以前橋自己的判斷一致）；
//   - 請求：橋自己用 Node 的 http / https 連使用者的 NAS（私網地址的自簽名證書放行、公網中繼嚴格校驗），和遷之前
//     一樣；api.net.fetch 是 Chromium 的網路棧，放不過區域網 NAS 的自簽名證書；
//   - 播放與封面：兩條 _media 路由 stream、cover（api.media.serve），橋轉發到 NAS 並帶上認證 cookie，回答帶
//     Access-Control-Allow-Origin，<audio crossorigin> 和封面取色都讀得到；舊的 folia-fnmusic:// 地址由宿主交到
//     同樣的路由；
//   - 視窗經 folium.rpc 發操作（宿主只放主視窗的呼叫進來，和以前 fnmusic-api-request 的來源校驗一樣）。

/** api.seal in the shape the bridge reads (Electron's safeStorage): it is what main.cjs handed in before. */
const sealAsSafeStorage = (seal: FoliumSourceSeal): FnMusicSafeStorage => ({
    isEncryptionAvailable: () => seal.available(),
    encryptString: text => Buffer.from(seal.seal(text), 'base64'),
    decryptString: sealed => seal.open(sealed.toString('base64')),
});

const record = (value: unknown): Record<string, unknown> => (
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

/** A value the window handed in, as text: strings as they are, numbers too; anything else is empty. */
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    const bridge = createFnmusicApiBridge({
        store: api.legacy.store,
        safeStorage: sealAsSafeStorage(api.seal),
        mediaUrl: name => api.media.url(name),
    });
    api.media.serve('stream', request => bridge.serveStream(request));
    api.media.serve('cover', request => bridge.serveCover(request));
    api.rpc.handle('request', (operation: unknown, params: unknown) => {
        const values = record(params);
        switch (operation) {
            // deviceId is not handed in: the bridge keeps one (fnmusic-device-id) so a sign-in again is the same device.
            case 'login': return bridge.login({ base: text(values.base), username: text(values.username), password: text(values.password) });
            case 'logout': return bridge.logout();
            case 'request': return bridge.request({
                path: text(values.path),
                method: values.method === 'POST' ? 'POST' : 'GET',
                params: record(values.params),
                body: values.body ?? undefined,
            });
            case 'stream': return bridge.stream({ trackId: text(values.trackId) });
            case 'coverUrl': return bridge.coverUrl({ coverId: text(values.coverId), size: Number(values.size) || undefined });
            case 'getStatus': return { ok: true, data: bridge.getStatus() };
            default: return { ok: false, error: { code: 'unsupported', message: `Unknown FnMusic operation: ${String(operation)}` } };
        }
    });
}
