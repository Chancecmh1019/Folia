import type { FoliumSourceMainApi, FoliumSourceSeal } from '@folia/folium';
import type { BodianRequestFactory } from 'bodian-music-api';
import { createBodianApiBridge } from './bodianApiBridge.cjs';
import { createBodianMediaPolicy } from './mediaCors.cjs';
import type { BodianSafeStorage } from './session.cjs';

// sources/bodian/main/index.ts
// 波點音源模組的 main 入口：遷之前 main.cjs 裡的那一塊（createBodianApiBridge、createBodianMediaPolicy、
// bodian-api-request 通道）接到 api.* 上，三個 .cjs 原樣搬來不改：
//   - 會話和裝置 id：api.legacy.store（受信表認領的 BODIAN_SESSION_V2、BODIAN_DEVICE_ID，升級來的登入還在），
//     加密用 api.seal（Linux 的 basic_text 讀作不可用，和以前 session.cjs 自己的判斷一致）；
//   - 請求：api.net.request（Electron 的 ClientRequest，預設分割槽；桌面介面要 GET 帶 JSON 正文，web fetch 發不了）；
//   - 媒體跨域：兩條 api.media.allow。簽發過的音訊地址（不管在哪家 CDN）是一條地址規則；酷我的主機是另一條，它的
//     test 就是原來的策略（音訊路徑與 content-type、封面主機），宿主只在酷我的主機上問它。重定向的去處由宿主按
//     規則的時限記下（和策略自己登記的兩小時相同）；
//   - 視窗經 folium.rpc 的 `request` 發操作（宿主只放主視窗的呼叫進來，和以前 bodian-api-request 的來源校驗一樣）。

// How long an address the policy let through, or the CDN hop of one, stays allowed (mediaCors.cjs's own ttl).
const ISSUED_URL_TTL_MS = 2 * 60 * 60 * 1000;

/** api.seal in the shape session.cjs reads (Electron's safeStorage): it is what main.cjs handed in before. */
const sealAsSafeStorage = (seal: FoliumSourceSeal): BodianSafeStorage => ({
    isEncryptionAvailable: () => seal.available(),
    encryptString: text => Buffer.from(seal.seal(text), 'base64'),
    decryptString: sealed => seal.open(sealed.toString('base64')),
});

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    const mediaPolicy = createBodianMediaPolicy();
    // The addresses the package issued, wherever their CDN is (the policy's own issued list, as a rule of URLs).
    const issued = api.media.allow({ followRedirects: true, ttlMs: ISSUED_URL_TTL_MS });
    // Kuwo's hosts, read as the policy reads them (audio paths and content types, the image hosts): the host asks the
    // test only for reads on them.
    api.media.allow({
        hosts: ['kuwo.cn', '*.kuwo.cn'],
        test: request => mediaPolicy.allows(request),
        followRedirects: true,
        ttlMs: ISSUED_URL_TTL_MS,
    });
    const requestFactory: BodianRequestFactory = (options, onResponse) => {
        const request = api.net.request(options);
        request.on('response', onResponse as never);
        return request as never;
    };
    const bridge = createBodianApiBridge({
        store: api.legacy.store,
        safeStorage: sealAsSafeStorage(api.seal),
        onAudioSource: (url) => {
            mediaPolicy.register(url);
            issued.add(url);
        },
        requestFactory,
    });
    api.rpc.handle('request', (operation: unknown, params: unknown) => (
        bridge.request(String(operation), params && typeof params === 'object' ? params as Record<string, never> : {})
    ));
}
