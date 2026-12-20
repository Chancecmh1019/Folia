import path from 'node:path';
import type { FoliumSourceMainApi, FoliumSourceSeal } from '@folia/folium';
import { startQqApi } from './qqApiStartup.cjs';
import { createQqAuthSessionRepository, type QqSafeStorage } from './qqAuthSessionRepository.cjs';
import { createQqBackend, type QqBackend } from './qqBackend.cjs';
import { packageRootOf, qqApiExportsOf } from './qqApiExports';

// sources/qq/main/index.ts
// QQ 音樂音源模組的 main 入口：遷之前 main.cjs 裡的那幾塊（createQqBackend、createQqAuthSessionRepository、get-qq-port /
// get-qq-api-status 通道與狀態推送、媒體跨域與歌詞中轉的 QQ 主機、診斷與自檢）接到 api.* 上，三個 .cjs 搬來，
// 只把它們 require 宿主的 backendLifecycle.cjs、osEncryption.cjs 換成自帶的複製：
//   - qq-music-api：package.json 宣告成 asar，建置把它裝進 deps.<指紋>.asar。包在載入時就監聽 PORT，所以 client 第一次問
//     `status` 時才拉起（qqBackend.start：找空埠、設好環境變數再從歸檔載入、裝診斷鉤子），以後照答；只用於匹配歌詞時
//     宿主同樣一啟動就載入這個入口，後端也同樣等第一次 `status`：歌詞與匿名搜歌（`musicu`）不用後端。
//     模組停下時（onBeforeUnload / onBeforeQuit）關掉 server；再啟用時宿主清掉模組目錄的模組快取（含歸檔裡的包），重新載入
//     這個入口，`status` 拉起的是新的一個；
//   - 環境變數：PORT、AUTO_OPEN_EXPLORER、QQ_DISABLE_UPDATE_CHECK、QQ_AUTH_STATE_PATH 只在載入包的那一刻設上，載入完還原
//     （qqApiStartup.cjs）。包的裝置標識檔案照舊在 <userData>/qq-auth-state/qq-device.json（受信表認領的資料夾）；
//   - 會話：api.legacy.store 的 QQ_API_AUTH_SESSION_V1（受信表認領，升級來的登入還在），加密用 api.seal；
//   - 狀態：每次變化經 api.rpc.send('status') 告訴 client（以前推給所有視窗的 qq-api-status-changed）；
//   - musicu（歌詞、匿名搜歌、單曲詳情）：以前頁面經宿主的歌詞中轉發，現在 main 只發這一個固定地址（不是任意地址的中轉），
//     經 api.net.fetch、不帶預設分割槽的 cookie，答 QQ 的狀態與正文，或問不到；
//   - 診斷與自檢：後端登記在 api.diagnostics，client 經 `diagnostics`、`selfCheck` 取報告的那一段（上游連線由宿主補）；
//   - 媒體跨域：api.media.allow 放行 qq.com、*.qq.com 與 y.gtimg.cn（以前 main.cjs 的 CORS 名單），封面取色與音訊讀得到。

const QQ_MUSICU_URL = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
// musicu 一次請求最多等多久：client 交來它自己的時限（歌詞與匿名搜歌 20 s），這裡只取不超過 30 s 的那部分。
const MUSICU_LIMIT_MS = 30_000;
const MUSICU_MIN_LIMIT_MS = 1_000;
// 一份 musicu 正文的上限：歌詞與詳情的請求都是幾 KB。
const MUSICU_MAX_BODY = 256 * 1024;

/** api.seal in the shape the repository reads (Electron's safeStorage): it is what main.cjs handed in before. */
const sealAsSafeStorage = (seal: FoliumSourceSeal): QqSafeStorage => ({
    isEncryptionAvailable: () => seal.available(),
    encryptString: text => Buffer.from(seal.seal(text), 'base64'),
    decryptString: sealed => seal.open(sealed.toString('base64')),
});

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    // QQ's own hosts: media, xhr and image reads get CORS headers (main.cjs's list before).
    api.media.allow({ hosts: ['qq.com', '*.qq.com', 'y.gtimg.cn'] });

    const authSessionRepository = createQqAuthSessionRepository({ store: api.legacy.store, safeStorage: sealAsSafeStorage(api.seal) });
    let loaded: unknown;
    const backend: QqBackend = createQqBackend({
        broadcast: (_channel, status) => {
            api.rpc.send('status', status);
        },
        getStateFilePath: () => path.join(api.paths.legacy('qq-auth-state'), 'qq-device.json'),
        authSessionRepository,
        startServer: options => startQqApi({
            ...options as { port: number },
            // A literal import: the build loads it from the deps archive.
            loadModule: async () => {
                loaded = qqApiExportsOf(await import('@yakult-green-tea/qq-music-api'));
                return loaded;
            },
        }),
        resolvePackageRoot: () => packageRootOf(loaded),
    });
    api.diagnostics.register('qq', backend);

    // Started the first time the client asks (a request to the backend); every later ask waits for that start.
    let started: Promise<void> | null = null;
    let stopping = false;
    api.rpc.handle('status', async () => {
        if (!stopping) started ??= backend.start();
        await started;
        return backend.getStatus();
    });

    api.rpc.handle('musicu', async (payload: unknown, limitMs?: unknown) => {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new TypeError('musicu: a request body (an object)');
        }
        const body = JSON.stringify(payload);
        if (body.length > MUSICU_MAX_BODY) throw new TypeError('musicu: the request body is too large');
        const limit = typeof limitMs === 'number' && Number.isFinite(limitMs)
            ? Math.min(MUSICU_LIMIT_MS, Math.max(MUSICU_MIN_LIMIT_MS, limitMs))
            : MUSICU_LIMIT_MS;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), limit);
        try {
            const response = await api.net.fetch(QQ_MUSICU_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
                credentials: 'omit',
                signal: controller.signal,
            });
            return {
                status: response.status,
                text: response.ok ? await response.text() : '',
                retryAfter: response.headers.get('Retry-After'),
            };
        } catch (error) {
            return { unreachable: true, message: controller.signal.aborted ? `not answered in ${limit / 1000} s` : messageOf(error) };
        } finally {
            clearTimeout(timer);
        }
    });

    api.rpc.handle('diagnostics', () => api.diagnostics.snapshot('qq'));
    api.rpc.handle('selfCheck', () => api.diagnostics.selfCheck('qq'));

    // The mod stops, or the app quits: the server goes with it (a start under way is waited for first).
    const stop = async () => {
        stopping = true;
        await started?.catch(() => undefined);
        await backend.stop();
    };
    api.onBeforeUnload(stop);
    api.onBeforeQuit(stop);
}
