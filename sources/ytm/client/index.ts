import type { FoliumClientApi, FoliumSourceHandle, FoliumSourcePageStore } from '@folia/folium';
import { connectYtmTransport, requestYtm } from './ytmTransport';
import { connectYtmMetadataLanguage, registerYtmMetadataLanguage } from './ytmMetadataLanguage';
import { connectYtmAccount } from './ytmAccount';
import { createYtmSource } from './ytmProvider';

// sources/ytm/client/index.ts
// YouTube Music 音源模組的 client 入口：請求經 folium.rpc 交給 main 入口；短名、登入視窗的字和「與某首歌相似」
// 來自模組自己的語言表；Premium 與否和賬號自己的歌單記在音源的頁面儲存裡。在第一個 await 之前註冊（方案 §5.4
// 末尾的約定）。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    folium.registries.commands?.register({
        id: 'copy-session-diagnostics',
        label: { en: 'Copy YouTube Music sign-in diagnostics', 'zh-TW': '複製 YouTube Music 登入診斷資訊',
            ja: 'YouTube Music ログイン診断情報をコピー', ko: 'YouTube Music 로그인 진단 정보 복사' },
        async run() {
            const report = await requestYtm('session_diagnostics');
            await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
        },
    });
    const metadataLanguage = connectYtmMetadataLanguage(registerYtmMetadataLanguage(folium), language =>
        requestYtm('set_metadata_language', { language }));
    let lastReminder = 0;
    connectYtmTransport({
        onReauthNeeded() {
            if (Date.now() - lastReminder < 300000) return;
            lastReminder = Date.now();
            folium.ui.toast(folium.i18n.text('login.reauth'), { type: 'info', durationMs: 10000 });
        },
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
        metadataLanguage,
    });
    // 頁面儲存只有主視窗有；別處（匯出視窗）register 本身也會拋，這裡先不讓它搶在前面拋。
    let store: FoliumSourcePageStore | null = null;
    try { store = folium.sources.pageStore('ytm'); } catch { /* 下面的 register 會說為什麼 */ }
    let handle: FoliumSourceHandle | null = null;
    // Premium 改變列出的音質檔位：宿主在 `changed()` 之後重讀。
    if (store) connectYtmAccount(store, () => handle?.changed());
    handle = folium.sources.register(createYtmSource({
        text: (key, params) => folium.i18n.key(key, params),
        translate: key => folium.i18n.text(key),
        store,
        metadataLanguage: metadataLanguage.selected,
        isMac: typeof navigator !== 'undefined' && /mac/i.test(navigator.userAgent),
    }));
}
