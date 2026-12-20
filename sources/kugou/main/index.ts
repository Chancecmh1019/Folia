import crypto from 'node:crypto';
import type { FoliumSourceMainApi, FoliumSourceSeal } from '@folia/folium';
import { createKugouApiBridge, type KugouSafeStorage } from './kugouApiBridge.cjs';
import { buildKugouAnonymousSearch, buildKugouLegacyPlayInfo, isKugouHash, type KugouPlainAnswer, type KugouPlainRequest } from '../core/kugouRequests';
import type { KugouBridgeResult } from '../core';

// sources/kugou/main/index.ts
// 酷狗音源模組的 main 入口：遷之前 main.cjs 裡的那幾塊（createKugouApiBridge、kugou-api-request 通道、證書例外、
// 媒體跨域）接到 api.* 上，kugouApiBridge.cjs 原樣搬來，只把它 require 宿主的 osEncryption.cjs 換成自帶的同一個判斷：
//   - KuGouMusicApi：package.json 宣告成 asar，建置把它裝進 deps.<指紋>.asar；第一次請求前設 process.env.platform =
//     'lite'（包在載入時讀它）再從歸檔載入，交給橋。載入失敗時每個請求都答 `api=unloaded`（client 說本地服務沒在跑）；
//   - 會話：api.legacy.store（受信表認領的 KUGOU_API_SESSION_V2、舊的 V1，升級來的登入還在），加密用 api.seal；
//   - 視窗經 folium.rpc 的 `request` 發操作（宿主只放主視窗的呼叫進來；以前 kugou-api-request 還放遙控視窗，遙控視窗不調音源，沒有功能差別）。
//     答覆是 { ok, data } 或 { ok: false, message }：橋的那一行 `KuGouApi[...]` 原樣交回，裡面沒有憑據；
//   - 匿名搜尋（`anonymousSearch`）與舊的手機版播放資訊介面（`legacyPlayInfo`）：以前視窗直接 fetch 或經宿主的歌詞代理，
//     現在 main 按 core/kugouRequests.ts 自己拼地址（只拼這兩種，不是任意地址的中轉），經 api.net.fetch 去問，
//     不帶預設分割槽的 cookie，答 KuGou 的狀態與正文，或問不到；
//   - 媒體跨域：api.media.allow 放行 kugou.com 與 *.kugou.com 的媒體、xhr 與圖片讀取（以前 main.cjs 的 CORS 名單）；
//   - 證書：fs.youthandroid2.kugou.com 的證書名不對，由清單的 certificateExceptions 放寬（只放 ERR_CERT_COMMON_NAME_INVALID）。
// 以前 main.cjs 給 *.kugou.com 的媒體請求出錯時記一行 `[KuGouMedia] request:error`（onErrorOccurred）：模組沒有這個鉤子，
// 不搬；播放失敗時 client 自己的日誌和宿主的失敗報告仍在。

/** api.seal in the shape the bridge reads (Electron's safeStorage): it is what main.cjs handed in before. */
const sealAsSafeStorage = (seal: FoliumSourceSeal): KugouSafeStorage => ({
    isEncryptionAvailable: () => seal.available(),
    encryptString: text => Buffer.from(seal.seal(text), 'base64'),
    decryptString: sealed => seal.open(sealed.toString('base64')),
});

const md5 = (text: string): string => crypto.createHash('md5').update(text).digest('hex');

// What the rpc takes: the page numbers a list asks (the keyword is cut by buildKugouAnonymousSearch).
const isPageNumber = (value: unknown, max: number): value is number => (
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
);

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    // KuGou's own hosts: media, xhr and image reads get CORS headers (main.cjs's list before).
    api.media.allow({ hosts: ['kugou.com', '*.kugou.com'] });

    let loaded: Record<string, unknown> | null = null;
    let loadError: Error | null = null;
    let loading: Promise<void> | null = null;
    // KuGouMusicApi reads process.env.platform when it loads: the lite client's, as the host set it before.
    const ensureLoaded = (): Promise<void> => {
        loading ??= (async () => {
            try {
                process.env.platform = 'lite';
                const module = await import('kugoumusicapi') as Record<string, unknown> & { default?: Record<string, unknown> };
                loaded = { ...(module.default ?? {}), ...module };
            } catch (error) {
                loadError = error instanceof Error ? error : new Error(String(error));
            }
        })();
        return loading;
    };

    const bridge = createKugouApiBridge({
        store: api.legacy.store,
        safeStorage: sealAsSafeStorage(api.seal),
        apiLoader: () => {
            if (loaded) return loaded;
            throw loadError ?? new Error('KuGouMusicApi is not loaded');
        },
    });

    api.rpc.handle('request', async (operation: unknown, params: unknown): Promise<KugouBridgeResult> => {
        await ensureLoaded();
        try {
            const data = await bridge.request(String(operation), params && typeof params === 'object' ? params as Record<string, unknown> : {});
            return { ok: true, data };
        } catch (error) {
            // The bridge's own line (normalizeBridgeError): operation, status, KuGou's error_code and a short detail.
            return { ok: false, message: messageOf(error) };
        }
    });

    const askPlain = async (request: KugouPlainRequest): Promise<KugouPlainAnswer> => {
        try {
            const response = await api.net.fetch(request.url, { method: 'GET', headers: request.headers, credentials: 'omit' });
            return { status: response.status, bodyText: await response.text() };
        } catch (error) {
            return { unreachable: true, message: messageOf(error) };
        }
    };

    api.rpc.handle('anonymousSearch', (keyword: unknown, page: unknown, pagesize: unknown): Promise<KugouPlainAnswer> => {
        if (typeof keyword !== 'string' || !isPageNumber(page, 10000) || !isPageNumber(pagesize, 100)) {
            return Promise.reject(new TypeError('anonymousSearch: a keyword and two page numbers'));
        }
        return askPlain(buildKugouAnonymousSearch(keyword, page, pagesize, md5));
    });

    api.rpc.handle('legacyPlayInfo', (hash: unknown): Promise<KugouPlainAnswer> => {
        if (!isKugouHash(hash)) return Promise.reject(new TypeError('legacyPlayInfo: a track hash'));
        return askPlain(buildKugouLegacyPlayInfo(hash));
    });
}
