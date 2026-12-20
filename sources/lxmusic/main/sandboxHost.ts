import type { FoliumSourceNetSession } from '@folia/folium';
import { EgressBlockedError } from './egress.ts';
import type { Egress } from './egress.ts';
import { RateLimitedError } from './rateLimit.ts';
import type { createConcurrencyGate } from './rateLimit.ts';
import { REQUEST_PATH, SANDBOX_ORIGIN } from './sandbox/constants.ts';
import type { LxScriptInfo } from './sandbox/runtime.ts';

// sources/lxmusic/main/sandboxHost.ts
// 跑洛雪指令碼的隱藏沙箱視窗（和另一家音源跑播放器指令碼的沙箱視窗同一個做法）：
//   - 視窗是 api.windows.hidden 給的：沙箱渲染程序、上下文隔離、沒有 preload、沒有 Node；分割槽是受信表認領的
//     記憶體分割槽 folia-lxmusic-sandbox，不落盤，和宿主的會話、別家音源的分割槽都不相干；
//   - 分割槽的 http(s) 全部由這裡本地應答（intercept）：頁面地址回一張帶 CSP 的空頁，REQUEST_PATH 的 POST 交給
//     受控出口，其餘一律 403；別的協議（WebSocket、WebRTC）走一個不存在的代理；許可權一律拒絕；不許開窗、不許跳轉；
//   - 一個視窗只跑一個指令碼：換指令碼、指令碼超時不答、主視窗走了，視窗都銷燬，下次用到再開、再載入指令碼。
// 頁面裡的執行環境是 sandbox/entry.ts 建置出的 sandbox.cjs，讀成文本注入。

/** 受信表那一行認領的記憶體分割槽。 */
export const SANDBOX_PARTITION = 'folia-lxmusic-sandbox';

// default-src 'none'：不許載入任何子資源、框架、worker；指令碼只能是注入的（'unsafe-eval' 給指令碼自己的 eval /
// new Function，混淆過的指令碼離不開它）；聯網只許回到本頁的源，也就是隻到得了 intercept。
// sandbox 指令只留指令碼和同源（同源是為了 fetch 回本頁的源）：alert / confirm / print 這些以應用名義彈出的原生視窗、
// 下載、彈窗、表單、指標鎖都隨它關掉。
const PAGE_CSP = `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; connect-src ${SANDBOX_ORIGIN}; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-same-origin`;
const BLANK_PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title></title></head><body></body></html>';
const DEAD_PROXY = { proxyRules: 'socks5://127.0.0.1:1', proxyBypassRules: '<-loopback>' };

const LOAD_TIMEOUT_MS = 15_000;
const CALL_TIMEOUT_MS = 20_000;
/** `lx.request` 一個回答的上限。 */
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
/** `lx.request` 一個請求正文的上限。 */
const MAX_REQUEST_BYTES = 2 * 1024 * 1024;
/** `/__lx/request` 整個 POST 的上限（正文是 base64，再加地址和頭）：超了不讀進來。 */
const MAX_ENVELOPE_BYTES = 4 * 1024 * 1024;
/** 在排隊或在途的 `/__lx/request` 最多這麼多個（閘自己的佇列之外的一道硬上限：再多的連正文都不讀）。 */
const MAX_PENDING_REQUESTS = 24;

/** 這裡用到的隱藏視窗的成員（Electron 的 BrowserWindow）。 */
interface HiddenWindow {
    isDestroyed(): boolean;
    destroy(): void;
    loadURL(url: string): Promise<void>;
    webContents: {
        setWindowOpenHandler(handler: () => { action: 'deny' }): void;
        on(event: string, listener: (event: { preventDefault(): void }) => void): void;
        setWebRTCIPHandlingPolicy(policy: string): void;
        executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
        setAudioMuted(muted: boolean): void;
        session: { on(event: 'will-download', listener: (event: { preventDefault(): void }) => void): void };
    };
}

export interface LxSandboxScript {
    /** 指令碼的 id（指令碼庫裡的）；窗口裡跑的是不是它由這個判斷。 */
    id: string;
    code: string;
    info: LxScriptInfo;
}

export interface LxSandbox {
    /** 開一個新視窗跑 `script`，回它宣告的 `sources`（原樣）。已有的視窗先銷燬。 */
    load(script: LxSandboxScript): Promise<unknown>;
    /** 調當前指令碼的 request 回撥；視窗不在了就先用 `script` 重新載入。 */
    call(script: LxSandboxScript, payload: { source: string; action: string; info: unknown }): Promise<unknown>;
    /** 銷燬視窗；下次用到再開。 */
    destroy(): void;
}

const json = (status: number, value: unknown): Response => new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

/** `lx.request` 交來的一個請求：校驗形狀後經出口發出去，回答整個讀回來。 */
export const answerLxRequest = async (
    egress: Egress, raw: unknown, concurrency?: ReturnType<typeof createConcurrencyGate>, signal?: AbortSignal,
): Promise<Response> => {
    const request = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    if (typeof request.url !== 'string' || request.url.length > 8192) return json(400, { ok: false, error: 'bad request' });
    const headers: Record<string, string> = {};
    if (request.headers && typeof request.headers === 'object') {
        for (const [name, value] of Object.entries(request.headers as Record<string, unknown>)) {
            if (typeof value === 'string') headers[name] = value;
        }
    }
    const body = typeof request.body === 'string' ? Buffer.from(request.body, 'base64') : null;
    if (body && body.byteLength > MAX_REQUEST_BYTES) return json(413, { ok: false, error: 'request body too large' });
    // 同時在途數按目標主機算；地址不成樣子的歸到一個名下，讓出口去報錯。
    const url = request.url;
    const host = URL.canParse(url) ? new URL(url).hostname : '';
    const send = () => egress.fetchBytes({
        url,
        method: typeof request.method === 'string' ? request.method : 'GET',
        headers,
        body,
        timeoutMs: typeof request.timeoutMs === 'number' ? request.timeoutMs : undefined,
        signal,
    }, MAX_ANSWER_BYTES);
    try {
        const answer = await (concurrency ? concurrency.run(host, send, signal) : send());
        return json(200, {
            ok: true,
            statusCode: answer.statusCode,
            statusMessage: answer.statusMessage,
            headers: answer.headers,
            body: answer.body.toString('base64'),
        });
    } catch (error) {
        // 給指令碼的只是一句原因；被攔的去處不回任何內容，連解析出的地址也不說（不然指令碼能拿它查內網的域名解析）。
        if (error instanceof EgressBlockedError) return json(200, { ok: false, error: `egress blocked (${error.reason})` });
        if (error instanceof RateLimitedError) return json(200, { ok: false, error: error.message });
        return json(200, { ok: false, error: error instanceof Error ? error.message.slice(0, 200) : 'request failed' });
    }
};

/** 帶上限地讀 POST 的正文；超了回 null（不把它讀進主程序）。 */
const readBounded = async (request: Request, maxBytes: number): Promise<string | null> => {
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) return null;
    const reader = request.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel().catch(() => undefined);
            return null;
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
};

/** 建沙箱。`runtimeCode` 是 sandbox.cjs 的文本；`isAllowed` 說主視窗還在不在（隱藏視窗不能比它活得久）。 */
export const createLxSandbox = ({ session, hidden, egress, concurrency, runtimeCode, isAllowed, log }: {
    session: FoliumSourceNetSession;
    hidden: (options: Record<string, unknown>) => unknown;
    egress: Egress;
    /** 同時在途的 `lx.request` 的閘（rateLimit.ts）；沒給就不限。 */
    concurrency?: ReturnType<typeof createConcurrencyGate>;
    runtimeCode: () => string;
    isAllowed: () => boolean;
    log: (message: string, error?: unknown) => void;
}): LxSandbox => {
    let configured: Promise<void> | null = null;
    let current: { scriptId: string; window: Promise<HiddenWindow> } | null = null;
    let inFlight = 0;
    let downloadsRefused = false;
    // 視窗的一輩子：視窗銷燬時中止它還在途、還在排隊的請求，免得舊指令碼的尾巴佔著新指令碼的名額，或在視窗沒了之後才發出去。
    let lifetime = new AbortController();

    const serve = async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        if (url.origin !== SANDBOX_ORIGIN) return new Response(null, { status: 403 });
        if (request.method === 'GET' && url.pathname === '/') {
            return new Response(BLANK_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PAGE_CSP } });
        }
        if (request.method === 'POST' && url.pathname === REQUEST_PATH) {
            if (inFlight >= MAX_PENDING_REQUESTS) return json(429, { ok: false, error: 'too many requests at once' });
            inFlight += 1;
            try {
                const text = await readBounded(request, MAX_ENVELOPE_BYTES);
                if (text === null) return json(413, { ok: false, error: 'request too large' });
                return await answerLxRequest(egress, JSON.parse(text), concurrency, lifetime.signal);
            } catch {
                return json(400, { ok: false, error: 'bad request' });
            } finally {
                inFlight -= 1;
            }
        }
        return new Response(null, { status: 403 });
    };

    const configure = async () => {
        session.intercept('https', serve);
        session.intercept('http', serve);
        session.refusePermissions();
        await session.setProxy(DEAD_PROXY);
    };

    const evaluate = async (window: HiddenWindow, code: string, timeoutMs: number): Promise<unknown> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([
                window.webContents.executeJavaScript(code, false),
                new Promise((_resolve, reject) => {
                    timer = setTimeout(() => reject(new Error('the script sandbox did not answer')), timeoutMs);
                }),
            ]);
        } finally {
            clearTimeout(timer);
        }
    };

    const open = async (script: LxSandboxScript): Promise<{ window: HiddenWindow; sources: unknown }> => {
        configured ??= configure();
        await configured;
        const window = hidden({ session: SANDBOX_PARTITION, backgroundThrottling: false }) as HiddenWindow;
        try {
            window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
            window.webContents.on('will-navigate', event => event.preventDefault());
            window.webContents.on('will-redirect', event => event.preventDefault());
            window.webContents.on('will-attach-webview', event => event.preventDefault());
            window.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
            window.webContents.setAudioMuted(true);
            // 下載不歸 CSP 管（blob 連結加 download 屬性）：分割槽上一律不許，免得彈「另存為」。分割槽只有這一個，登記一次。
            if (!downloadsRefused) {
                downloadsRefused = true;
                window.webContents.session.on('will-download', event => event.preventDefault());
            }
            await window.loadURL(`${SANDBOX_ORIGIN}/`);
            // sandbox.cjs 是 CommonJS 包：給它一對 module / exports 墊著，它只往 globalThis 上掛 __lxHost。
            await evaluate(window, `(() => { const module = { exports: {} }; const exports = module.exports;\n${runtimeCode()}\n})(); undefined;`, LOAD_TIMEOUT_MS);
            const loaded = await evaluate(
                window,
                `globalThis.__lxHost.load(${JSON.stringify(script.code)}, ${JSON.stringify(script.info)}, ${LOAD_TIMEOUT_MS})`,
                LOAD_TIMEOUT_MS + 5_000,
            ) as { sources?: unknown } | null;
            return { window, sources: loaded?.sources ?? null };
        } catch (error) {
            if (!window.isDestroyed()) window.destroy();
            throw error;
        }
    };

    const destroy = () => {
        const closing = current;
        current = null;
        lifetime.abort(new Error('the script sandbox is closed'));
        lifetime = new AbortController();
        closing?.window.then((window) => { if (!window.isDestroyed()) window.destroy(); }, () => undefined);
    };

    const start = (script: LxSandboxScript): Promise<{ window: HiddenWindow; sources: unknown }> => {
        destroy();
        const opening = open(script);
        const entry = { scriptId: script.id, window: opening.then(opened => opened.window) };
        current = entry;
        // 沒開成的不留著：下次用到重新開。
        entry.window.catch(() => { if (current === entry) current = null; });
        return opening;
    };

    return {
        async load(script) {
            if (!isAllowed()) throw new Error('the script sandbox is closed');
            return (await start(script)).sources;
        },
        async call(script, payload) {
            if (!isAllowed()) throw new Error('the script sandbox is closed');
            let entry = current;
            let window = entry && entry.scriptId === script.id ? await entry.window.catch(() => null) : null;
            if (!window || window.isDestroyed()) {
                window = (await start(script)).window;
                entry = current;
            }
            try {
                return await evaluate(window, `globalThis.__lxHost.call(${JSON.stringify(payload)}, ${CALL_TIMEOUT_MS})`, CALL_TIMEOUT_MS + 5_000);
            } catch (error) {
                // 頁面不答（死迴圈、崩了）：視窗換掉。指令碼自己報的錯（這一次取不到）不動視窗。
                if (error instanceof Error && error.message === 'the script sandbox did not answer') {
                    log('script sandbox did not answer; closing its window', error);
                    if (current === entry) destroy();
                }
                throw error;
            }
        },
        destroy,
    };
};
