// @builtin-sources
import { beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqLoginMethod.test.ts
// 登入方式選擇走 omni 的泛型契約：UI 只認 LoginMethod，不認識任何 QQ 內部概念。

const requestMock = vi.hoisted(() => vi.fn());

vi.mock('../../../sources/qq/core/qqTransport', async importOriginal => ({
    ...await importOriginal<object>(),
    getQqTransportAvailability: () => ({ configured: true }),
    hasQqSession: () => true,
    hasUsableQqSession: () => true,
    clearQqSession: vi.fn(),
    requestQq: requestMock,
}));

vi.mock('../../../sources/qq/core/qqLyricProvider', async importOriginal => ({
    ...await importOriginal<object>(),
    searchQQSongs: vi.fn(),
}));

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { omni } from '@/services/onlineMusic/omni';
import { QQ_ICON, QQ_MUSIC_ICON, WECHAT_ICON } from '../../../sources/qq/core/qqLoginIcons';
// 通道、登入樣子與後端宣告都在 resetQqProviderRuntimeCache 裡清（遷之前單獨的 resetQqLoginChannelCache 並進去了）。
import { resetQqProviderRuntimeCache as resetQqLoginChannelCache } from '../../../sources/qq/core/qqProvider';

// 模組自己的語言檔案（sources/qq/locales）：登入視窗的詞條都是 folium-mod/qq: 下的鍵。
const MOD_LOCALES = ['en', 'ja', 'ko', 'zh-TW'].map(name => (
    JSON.parse(readFileSync(resolve(process.cwd(), 'sources/qq/locales', `${name}.json`), 'utf8')) as Record<string, unknown>
));
const modText = (locale: Record<string, unknown>, key: string): unknown => key
    .replace(/^folium-mod\/qq:/, '')
    .split('.')
    .reduce<unknown>((table, part) => (table && typeof table === 'object' ? (table as Record<string, unknown>)[part] : undefined), locale);
const expectInEveryLanguage = (...keys: string[]) => {
    for (const locale of MOD_LOCALES) {
        for (const key of keys) expect(modText(locale, key), key).toEqual(expect.any(String));
    }
};

describe('QQ login method selection', () => {
    beforeEach(() => {
        requestMock.mockReset();
        requestMock.mockResolvedValue({ code: 200, data: { unikey: 'qr-key', qrimg: 'data:image/png;base64,fixture' } });
        resetQqLoginChannelCache();
    });

    // 圖示是模組自帶的 data: URL（網頁版沒有模組目錄），不是宿主 src/assets 裡的檔案。
    it('declares both scan methods with an i18n key and an icon of its own, never a host asset', () => {
        const methods = omni.getLoginMethods('qq');

        expect(methods).toEqual([
            { id: 'qq', labelKey: 'folium-mod/qq:login.method.mobile', iconKey: QQ_ICON },
            { id: 'wechat', labelKey: 'folium-mod/qq:login.method.wechat', iconKey: WECHAT_ICON },
        ]);
        // services 層不 import .svg：圖示是模組自帶的 data: URL，不是宿主的檔案。
        for (const method of methods) {
            expect(method.iconKey).not.toMatch(/\.svg$/);
        }
    });

    it('reports no methods for providers with a single scan flow', () => {
        expect(omni.getLoginMethods('kugou')).toEqual([]);
    });

    it('declares the QR lifetime only for QQ, whose session TTL we own', () => {
        // 後端 qq-music-api 的會話壽命是 180 秒，前端要早一步收手才有意義。
        expect(omni.getLoginTtlMs('qq')).toBe(175_000);
        expect(omni.getLoginTtlMs('qq')).toBeLessThan(180_000);
        // kugou 的二維碼能活多久我們無從得知，交給它自己的後端去報過期。
        expect(omni.getLoginTtlMs('kugou')).toBeNull();
    });

    it('creates no QR session until a method is chosen', () => {
        omni.getLoginMethods('qq');

        // 讀取方式列表只允許探測後端宣告的通道，絕不能先去要一個二維碼。
        const operations = requestMock.mock.calls.map(([operation]) => operation);
        expect(operations).not.toContain('login_qr_key');
        expect(operations).not.toContain('login_qr_create');
    });

    it('does not present scan methods or request a QR key when the host explicitly has no sign-in configuration', async () => {
        requestMock.mockImplementation(async operation => operation === 'login_channels'
            ? { code: 200, data: { channels: ['qq', 'wechat'], sessionMode: 'sealed', configured: false } }
            : { code: 200, data: { unikey: 'unexpected-key' } });
        await expect(omni.resolveLoginMethods('qq')).resolves.toEqual([]);
        await expect(omni.startLogin('qq')).rejects.toThrow('QQ sign-in is not configured');
        expect(requestMock.mock.calls.map(([operation]) => operation)).toEqual(['login_channels']);
        expect(omni.getLoginTexts('qq')?.caseNotes?.refused).toBe('folium-mod/qq:login.case.webNotConfigured');
    });

    it('passes the chosen method to the backend as the channel parameter', async () => {
        await omni.startLogin('qq', 'wechat');

        expect(requestMock).toHaveBeenNthCalledWith(1, 'login_qr_key', { channel: 'wechat' });
    });

    it('falls back to the App channel when no method is given', async () => {
        await omni.startLogin('qq');

        expect(requestMock).toHaveBeenNthCalledWith(1, 'login_qr_key', { channel: 'qq' });
    });

    it('starts a fresh session per switch instead of reusing the previous choice', async () => {
        await omni.startLogin('qq', 'qq');
        await omni.startLogin('qq', 'wechat');
        await omni.startLogin('qq', 'qq');

        const channels = requestMock.mock.calls
            .filter(([operation]) => operation === 'login_qr_key')
            .map(([, params]) => params.channel);
        // 模組單例已刪除：每次都由呼叫方明確指定，切換回來不會拿到上一次的殘留值。
        expect(channels).toEqual(['qq', 'wechat', 'qq']);
    });
});

describe('QQ login channels declared by the backend', () => {
    beforeEach(() => {
        requestMock.mockReset();
        resetQqLoginChannelCache();
    });

    // 前端只顯示該 runtime 真正支援的通道，不顯示點進去必定失敗的那個。
    const declare = (channels: string[]) => {
        requestMock.mockImplementation(async (operation: string) => (
            operation === 'login_channels'
                ? { code: 200, data: { channels, sessionMode: 'sealed', configured: true } }
                : { code: 200, data: {} }
        ));
    };

    it('hides the selector entirely when the backend serves a single channel', async () => {
        declare(['wechat']);

        const methods = await omni.resolveLoginMethods('qq');

        // 登入流程等待能力發現，用這同一份結果決定是否顯示選擇器與是否直接建立二維碼。
        expect(methods).toEqual([]);
        expect(omni.getLoginMethods('qq')).toEqual([]);
    });

    it('uses the only declared channel when the hidden selector supplies no method', async () => {
        requestMock.mockImplementation(async (operation: string) => {
            if (operation === 'login_channels') {
                return { code: 200, data: { channels: ['wechat'], sessionMode: 'sealed', configured: true } };
            }
            if (operation === 'login_qr_key') return { code: 200, data: { unikey: 'qr-key' } };
            return { code: 200, data: { qrimg: 'data:image/png;base64,fixture' } };
        });

        omni.getLoginMethods('qq');
        await vi.waitFor(() => expect(requestMock).toHaveBeenCalledWith('login_channels'));
        await omni.startLogin('qq');

        expect(requestMock).toHaveBeenCalledWith('login_qr_key', { channel: 'wechat' });
    });

    it('keeps both methods when the backend declares both', async () => {
        declare(['qq', 'wechat']);

        omni.getLoginMethods('qq');
        await vi.waitFor(() => expect(requestMock).toHaveBeenCalledWith('login_channels'));

        expect(omni.getLoginMethods('qq').map(method => method.id)).toEqual(['qq', 'wechat']);
    });

    it('keeps the hardcoded methods when the route is missing on an older backend', async () => {
        requestMock.mockRejectedValue(new Error('404'));

        const methods = await omni.resolveLoginMethods('qq');

        // 舊後端沒有這條路由，向後相容的定義就是「行為和今天完全一樣」。
        expect(methods.map(method => method.id)).toEqual(['qq', 'wechat']);
    });

    it('waits for delayed channel discovery before deriving the login flow', async () => {
        let finishProbe: ((value: unknown) => void) | undefined;
        requestMock.mockImplementation((operation: string) => (
            operation === 'login_channels'
                ? new Promise(resolve => { finishProbe = resolve; })
                : Promise.resolve({ code: 200, data: {} })
        ));

        let settled = false;
        const resolving = omni.resolveLoginMethods('qq').then(methods => {
            settled = true;
            return methods;
        });
        await vi.waitFor(() => expect(requestMock).toHaveBeenCalledWith('login_channels'));
        expect(settled).toBe(false);

        finishProbe?.({ code: 200, data: { channels: ['wechat'] } });

        await expect(resolving).resolves.toEqual([]);
    });

    it('retries a failed discovery when the user opens login later', async () => {
        requestMock
            .mockRejectedValueOnce(new Error('temporary network failure'))
            .mockResolvedValueOnce({ code: 200, data: { channels: ['wechat'] } });

        await expect(omni.resolveLoginMethods('qq')).resolves.toHaveLength(2);
        await expect(omni.resolveLoginMethods('qq')).resolves.toEqual([]);

        const probes = requestMock.mock.calls.filter(([operation]) => operation === 'login_channels');
        expect(probes).toHaveLength(2);
    });

    it('offers the QQ Music app scan only when the backend declares it', async () => {
        declare(['qq', 'wechat', 'qqmusic']);

        const methods = await omni.resolveLoginMethods('qq');

        expect(methods).toEqual([
            { id: 'qq', labelKey: 'folium-mod/qq:login.method.mobile', iconKey: QQ_ICON },
            { id: 'wechat', labelKey: 'folium-mod/qq:login.method.wechat', iconKey: WECHAT_ICON },
            { id: 'qqmusic', labelKey: 'folium-mod/qq:login.method.qqMusic', iconKey: QQ_MUSIC_ICON },
        ]);
    });

    it('leaves the QQ Music app scan out where the backend does not declare it', async () => {
        // Serverless 沒配中繼：後端只有手機 QQ 與微信。
        declare(['qq', 'wechat']);
        await expect(omni.resolveLoginMethods('qq')).resolves.not.toContainEqual(expect.objectContaining({ id: 'qqmusic' }));

        // 舊後端沒有 /login/channels：照舊只有兩種，沒宣告的通道不顯示。
        resetQqLoginChannelCache();
        requestMock.mockReset();
        requestMock.mockRejectedValue(new Error('404'));
        expect(omni.getLoginMethods('qq').map(method => method.id)).toEqual(['qq', 'wechat']);
    });

    it('asks for a QQ Music app code with the qqmusic channel', async () => {
        requestMock.mockImplementation(async (operation: string) => {
            if (operation === 'login_channels') {
                return { code: 200, data: { channels: ['qq', 'wechat', 'qqmusic'], sessionMode: 'stored', configured: true } };
            }
            return { code: 200, data: { unikey: 'qr-key', qrimg: 'data:image/png;base64,fixture' } };
        });

        await omni.startLogin('qq', 'qqmusic');

        expect(requestMock).toHaveBeenCalledWith('login_qr_key', { channel: 'qqmusic' });
    });

    it('has an icon and a label in every language for each method', async () => {
        declare(['qq', 'wechat', 'qqmusic']);
        const methods = await omni.resolveLoginMethods('qq');

        expect(methods).toHaveLength(3);
        for (const method of methods) {
            expect(method.iconKey).toMatch(/^data:image\/svg\+xml;base64,/);
            expectInEveryLanguage(method.labelKey);
        }
    });

    it('tells a person who scanned with the wrong app what to do here, by the channels the backend has', async () => {
        // 登入文字在通道問到之前就被拿走了：顯示時才按通道說。
        const texts = omni.getLoginTexts('qq');
        expect(texts?.caseNotes?.['wrong-scan-app']).toBe('folium-mod/qq:login.case.wrongScanAppMobileOnly');

        declare(['qq', 'wechat', 'qqmusic']);
        await omni.resolveLoginMethods('qq');
        expect(texts?.caseNotes?.['wrong-scan-app']).toBe('folium-mod/qq:login.case.wrongScanApp');

        resetQqLoginChannelCache();
        declare(['qq', 'wechat']);
        await omni.resolveLoginMethods('qq');
        expect(texts?.caseNotes?.['wrong-scan-app']).toBe('folium-mod/qq:login.case.wrongScanAppMobileOnly');

        // 兩句在每種語言裡都有（模組的語言檔案），宿主共用的那兩句在宿主的語言包裡。
        expectInEveryLanguage('login.case.wrongScanApp', 'login.case.wrongScanAppMobileOnly');
        const locales = await Promise.all(['en', 'zh-TW', 'ja', 'ko'].map(name => import(`@/i18n/locales/${name}.ts`)));
        for (const locale of locales) {
            expect(locale.default.login.caseWrongScanApp).toEqual(expect.any(String));
            expect(locale.default.login.noteWrongScanApp).toEqual(expect.any(String));
        }
    });

    it('tells a person whose account has no device left where to remove one in the QQ Music app', async () => {
        // 共用那一句只說「在手機上退出不用的裝置」；QQ 的裝置是在 QQ 音樂 App 的設定最下面「裝置管理」裡移除。
        expect(omni.getLoginTexts('qq')?.caseNotes?.['device-limit']).toBe('folium-mod/qq:login.case.deviceLimit');
        expectInEveryLanguage('login.case.deviceLimit');
    });

    it('probes the backend only once however often the methods are read', async () => {
        declare(['qq', 'wechat']);

        omni.getLoginMethods('qq');
        omni.getLoginMethods('qq');
        await vi.waitFor(() => expect(requestMock).toHaveBeenCalledWith('login_channels'));
        omni.getLoginMethods('qq');

        const probes = requestMock.mock.calls.filter(([operation]) => operation === 'login_channels');
        expect(probes).toHaveLength(1);
    });
});

describe('QQ Music app scan only, where the backend keeps the session', () => {
    beforeEach(() => {
        requestMock.mockReset();
        resetQqLoginChannelCache();
    });

    // 桌面版、Docker、Node 的後端（3.3.2 起）宣告三個通道、會話存在後端。
    const declare = (channels: string[], sessionMode?: string) => {
        requestMock.mockImplementation(async (operation: string) => {
            if (operation === 'login_channels') {
                return { code: 200, data: { channels, ...(sessionMode ? { sessionMode } : {}), configured: true } };
            }
            if (operation === 'login_qr_key') return { code: 200, data: { unikey: 'qr-key' } };
            return { code: 200, data: { qrimg: 'data:image/png;base64,fixture' } };
        });
    };

    it('shows no picker and asks for a QQ Music app code straight away', async () => {
        declare(['qq', 'wechat', 'qqmusic'], 'stored');

        await expect(omni.resolveLoginMethods('qq')).resolves.toEqual([]);
        expect(omni.getLoginMethods('qq')).toEqual([]);
        await omni.startLogin('qq');

        expect(requestMock).toHaveBeenCalledWith('login_qr_key', { channel: 'qqmusic' });
    });

    it('treats a backend that does not say how it keeps the session like one that keeps it', async () => {
        declare(['qq', 'wechat', 'qqmusic']);

        await expect(omni.resolveLoginMethods('qq')).resolves.toEqual([]);
    });

    it('keeps the choice on a serverless backend, with or without the QQ Music app scan', async () => {
        declare(['qq', 'wechat', 'qqmusic'], 'sealed');
        await expect(omni.resolveLoginMethods('qq')).resolves.toHaveLength(3);

        resetQqLoginChannelCache();
        declare(['qq', 'wechat'], 'sealed');
        await expect(omni.resolveLoginMethods('qq')).resolves.toHaveLength(2);
    });

    it('keeps mobile QQ and WeChat where the backend has no QQ Music app scan, or has not answered', async () => {
        // 3.3.1：會話存在後端，但只有這兩個通道。
        declare(['qq', 'wechat'], 'stored');
        expect((await omni.resolveLoginMethods('qq')).map(method => method.id)).toEqual(['qq', 'wechat']);
        await omni.startLogin('qq', 'wechat');
        expect(requestMock).toHaveBeenCalledWith('login_qr_key', { channel: 'wechat' });

        resetQqLoginChannelCache();
        requestMock.mockReset();
        requestMock.mockRejectedValue(new Error('404'));
        expect((await omni.resolveLoginMethods('qq')).map(method => method.id)).toEqual(['qq', 'wechat']);
    });

    it('says the three apps can scan the code, and goes back to the usual words elsewhere', async () => {
        const texts = omni.getLoginTexts('qq');
        expect(texts).toMatchObject({ title: 'folium-mod/qq:login.title', note: 'folium-mod/qq:login.note' });

        // 文字在通道問到之前就被拿走了：顯示時才按通道說。
        declare(['qq', 'wechat', 'qqmusic'], 'stored');
        await omni.resolveLoginMethods('qq');
        expect(texts).toMatchObject({ title: 'folium-mod/qq:login.titleAppScan', note: 'folium-mod/qq:login.noteAppScan' });

        resetQqLoginChannelCache();
        // Serverless 帶 QQ 音樂 App 掃碼：選擇器有三種，說明也說三種。
        declare(['qq', 'wechat', 'qqmusic'], 'sealed');
        await omni.resolveLoginMethods('qq');
        expect(texts).toMatchObject({ title: 'folium-mod/qq:login.title', note: 'folium-mod/qq:login.noteWithApp' });

        resetQqLoginChannelCache();
        declare(['qq', 'wechat'], 'sealed');
        await omni.resolveLoginMethods('qq');
        expect(texts).toMatchObject({ title: 'folium-mod/qq:login.title', note: 'folium-mod/qq:login.note' });

        expectInEveryLanguage('login.titleAppScan', 'login.noteAppScan', 'login.noteWithApp');
    });

    it('names the method the window offers in the report', async () => {
        const shown = async () => (await omni.getLoginDiagnostics('qq'))
            .map(line => line.text)
            .find(text => text.startsWith('login methods shown:'));

        declare(['qq', 'wechat', 'qqmusic'], 'stored');
        await omni.resolveLoginMethods('qq');
        expect(await shown()).toBe('login methods shown: qqmusic (no picker)');

        resetQqLoginChannelCache();
        declare(['qq', 'wechat', 'qqmusic'], 'sealed');
        await omni.resolveLoginMethods('qq');
        expect(await shown()).toBe('login methods shown: qq, wechat, qqmusic');
    });

    it('keeps the window texts on the methods this login resolved when a later probe finds more', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            // 開啟視窗時探測失敗：視窗給的是回落的 QQ 掃碼與微信掃碼。
            requestMock.mockRejectedValue(new Error('temporary network failure'));
            const texts = omni.getLoginTexts('qq');
            expect((await omni.resolveLoginMethods('qq')).map(method => method.id)).toEqual(['qq', 'wechat']);

            // 30 秒後別處的讀取重新探測，這次後端宣告了 QQ 音樂 App 掃碼。
            declare(['qq', 'wechat', 'qqmusic'], 'stored');
            vi.advanceTimersByTime(31_000);
            omni.getLoginMethods('qq');
            await vi.waitFor(() => expect(omni.getLoginMethods('qq')).toEqual([]));

            // 視窗上還是那個選擇器給的碼：文字照這一次登入解析出的方式說。
            expect(texts).toMatchObject({ title: 'folium-mod/qq:login.title', note: 'folium-mod/qq:login.note' });
            expect(texts?.caseNotes?.['wrong-scan-app']).toBe('folium-mod/qq:login.case.wrongScanAppMobileOnly');
        } finally {
            vi.useRealTimers();
        }
    });
});
