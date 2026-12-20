import { REQUEST_PATH, SANDBOX_ORIGIN } from './constants.ts';
import { lxUtils, LxBuffer, toLxBuffer } from './lxUtils.ts';

// sources/lxmusic/main/sandbox/runtime.ts
// 沙箱頁面裡的洛雪執行環境：給指令碼一個 globalThis.lx（洛雪桌面版給自定義源的那套介面），記下指令碼用
// send('inited') 宣告的平臺和用 on('request') 註冊的回撥，再讓 main 入口（sandboxHost.ts）經 executeJavaScript
// 調它們。這裡的程式碼和第三方指令碼跑在同一個頁面裡，所以它不持有任何要瞞著指令碼的東西：頁面沒有 Node、沒有
// preload、連不上網，唯一的出路是向 REQUEST_URL 發的 fetch，由 main 入口的受控出口代發（egress.ts）。
// 回撥的呼叫方式（回撥式與返回式都認、async 包著的回撥式先 resolve 成 undefined 不算結果）照 PR #1177
// （作者 baixiao0919）實測真實指令碼得出的做法。

const EVENT_NAMES = { inited: 'inited', request: 'request', updateAlert: 'updateAlert' } as const;

/** 指令碼頭註釋裡的資訊，交給 `lx.currentScriptInfo`。 */
export interface LxScriptInfo {
    name: string;
    description?: string;
    version?: string;
    author?: string;
    homepage?: string;
}

/** `lx.request` 的出口：一次請求發出去，回答整個讀回來。測試裡換成假的。 */
export type LxTransport = (request: {
    url: string;
    method: string;
    headers: Record<string, string>;
    /** 請求正文，base64；沒有正文是 null。 */
    body: string | null;
    timeoutMs: number;
}, signal: AbortSignal) => Promise<{ statusCode: number; statusMessage: string; headers: Record<string, string>; body: string }>;

interface LxRequestOptions {
    method?: string;
    headers?: Record<string, unknown>;
    body?: unknown;
    form?: Record<string, unknown>;
    formData?: Record<string, unknown>;
    timeout?: number;
}

const toBase64 = (bytes: Uint8Array): string => new LxBuffer(bytes).toString('base64');

/** 請求正文與它帶出的 content-type：`form` 是表單編碼，`formData` 是 multipart，物件是 JSON。 */
const encodeBody = async (options: LxRequestOptions): Promise<{ body: Uint8Array | null; contentType: string | null }> => {
    if (options.form && typeof options.form === 'object') {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(options.form)) params.set(key, String(value));
        return { body: toLxBuffer(params.toString()), contentType: 'application/x-www-form-urlencoded' };
    }
    if (options.formData && typeof options.formData === 'object') {
        const data = new FormData();
        for (const [key, value] of Object.entries(options.formData)) data.append(key, value instanceof Blob ? value : String(value));
        // 讓瀏覽器編出帶 boundary 的正文和 content-type。
        const encoded = new Response(data);
        return { body: new Uint8Array(await encoded.arrayBuffer()), contentType: encoded.headers.get('content-type') };
    }
    const { body } = options;
    if (body === undefined || body === null) return { body: null, contentType: null };
    if (typeof body === 'string') return { body: toLxBuffer(body), contentType: null };
    if (body instanceof Uint8Array) return { body, contentType: null };
    if (body instanceof ArrayBuffer) return { body: new Uint8Array(body), contentType: null };
    return { body: toLxBuffer(JSON.stringify(body)), contentType: 'application/json' };
};

const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/** 建一個 `lx.request`：回撥收 `(err, resp, body)`，返回取消函式，和洛雪桌面版一樣。 */
export const createLxRequest = (transport: LxTransport) => (
    url: unknown,
    optionsOrCallback?: LxRequestOptions | ((...args: unknown[]) => void),
    maybeCallback?: (...args: unknown[]) => void,
): (() => void) => {
    const options: LxRequestOptions = optionsOrCallback && typeof optionsOrCallback === 'object' ? optionsOrCallback : {};
    const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;
    const controller = new AbortController();
    let settled = false;
    const finish = (...args: unknown[]) => {
        if (settled) return;
        settled = true;
        try {
            callback?.(...args);
        } catch (error) {
            console.warn('[lx] request callback threw', error);
        }
    };
    void (async () => {
        const { body, contentType } = await encodeBody(options);
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(options.headers ?? {})) {
            if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') headers[name] = String(value);
        }
        if (contentType && !Object.keys(headers).some(name => name.toLowerCase() === 'content-type')) headers['content-type'] = contentType;
        const answer = await transport({
            url: String(url),
            method: (typeof options.method === 'string' && options.method ? options.method : 'GET').toUpperCase(),
            headers,
            body: body ? toBase64(body) : null,
            timeoutMs: Number.isFinite(options.timeout) && Number(options.timeout) > 0 ? Number(options.timeout) : 15000,
        }, controller.signal);
        const bytes = toLxBuffer(answer.body, 'base64');
        const raw = textOf(bytes);
        // 洛雪把回答解析成物件放進 resp.body，同時作第三個引數傳出去；腳本里到處是 resp.body.code。
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch {
            parsed = raw;
        }
        finish(null, {
            statusCode: answer.statusCode,
            statusMessage: answer.statusMessage,
            headers: answer.headers,
            bytes: bytes.length,
            raw: bytes,
            body: parsed,
        }, parsed);
    })().catch((error: unknown) => finish(error instanceof Error ? error : new Error(String(error))));
    return () => {
        controller.abort();
        finish(new Error('request aborted'));
    };
};

/** 頁面裡經固定地址把請求交給 main 入口的出口。 */
export const pageTransport: LxTransport = async (request, signal) => {
    const response = await fetch(`${SANDBOX_ORIGIN}${REQUEST_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal,
    });
    const answer = await response.json() as { ok?: boolean; error?: string; statusCode: number; statusMessage: string; headers: Record<string, string>; body: string };
    if (!response.ok || answer.ok === false) throw new Error(answer.error || `request failed (${response.status})`);
    return answer;
};

/** main 入口能調的東西（`globalThis.__lxHost`）。 */
export interface LxSandboxHost {
    /** 執行指令碼，等它宣告平臺；回它宣告的 `sources`（原樣，main 入口再校驗）。 */
    load(script: string, info: LxScriptInfo, timeoutMs: number): Promise<{ sources: unknown }>;
    /** 調指令碼的 request 回撥，回它給的結果（地址、歌詞物件）。 */
    call(payload: { source: string; action: string; info: unknown }, timeoutMs: number): Promise<unknown>;
}

type LxHandler = (payload: unknown, callback: (error: unknown, result?: unknown) => void) => unknown;

const MAX_URL_CHARS = 4096;
const MAX_LYRIC_CHARS = 1_000_000;

/**
 * 交回 main 入口之前把結果裁成它認的樣子：一個地址，或歌詞的三個字串。main 入口照樣自己校驗；這裡裁是為了
 * 不讓一個巨大的返回值整個搬進主程序。
 */
const clipResult = (result: unknown): unknown => {
    if (typeof result === 'string') return result.slice(0, MAX_URL_CHARS);
    if (typeof result !== 'object' || result === null) return null;
    const out: Record<string, string> = {};
    const source = result as Record<string, unknown>;
    if (typeof source.url === 'string') out.url = source.url.slice(0, MAX_URL_CHARS);
    for (const key of ['lyric', 'tlyric', 'rlyric', 'lxlyric']) {
        const value = source[key];
        if (typeof value === 'string') out[key] = value.slice(0, MAX_LYRIC_CHARS);
    }
    return out;
};

/** 在 `scope`（頁面的 globalThis）上裝好執行環境。 */
export const installLxRuntime = (scope: Record<string, unknown>, transport: LxTransport = pageTransport): LxSandboxHost => {
    const handlers = new Map<string, LxHandler[]>();
    let declared: unknown = null;
    let inited = false;
    let failure: string | null = null;
    let wake: () => void = () => undefined;

    const callHandler = (handler: LxHandler, payload: unknown, timeoutMs: number): Promise<unknown> => new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => settle(() => reject(new Error('the script did not answer in time'))), timeoutMs);
        const settle = (act: () => void) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            act();
        };
        const fail = (error: unknown) => settle(() => reject(error instanceof Error ? error : new Error(String(error))));
        let returned: unknown;
        try {
            returned = handler(payload, (error, result) => (error ? fail(error) : settle(() => resolve(result))));
        } catch (error) {
            fail(error);
            return;
        }
        if (returned && typeof (returned as PromiseLike<unknown>).then === 'function') {
            // async 包著的回撥式寫法：Promise 先 resolve 成 undefined，那不是結果，接著等回撥。
            (returned as PromiseLike<unknown>).then(
                value => { if (value !== undefined && value !== null) settle(() => resolve(value)); },
                fail,
            );
        } else if (returned !== undefined) {
            settle(() => resolve(returned));
        }
    });

    const host: LxSandboxHost = {
        async load(script, info, timeoutMs) {
            const lx = {
                version: '2.0.0',
                env: 'desktop',
                currentScriptInfo: { ...info, rawScript: script },
                EVENT_NAMES,
                request: createLxRequest(transport),
                on: (event: unknown, handler: unknown) => {
                    if (typeof handler === 'function') {
                        const list = handlers.get(String(event)) ?? [];
                        list.push(handler as LxHandler);
                        handlers.set(String(event), list);
                    }
                    return Promise.resolve();
                },
                send: (event: unknown, data: unknown) => {
                    if (event === EVENT_NAMES.inited) {
                        declared = (data as { sources?: unknown } | null)?.sources ?? null;
                        inited = true;
                        wake();
                    }
                    // updateAlert 是指令碼要彈的「有新版本」提示，帶一個它自己給的連結：不彈、不開。
                    return Promise.resolve();
                },
                utils: lxUtils,
            };
            // 混淆過的指令碼在初始化之後、回撥裡面還會再讀 globalThis.lx，所以它留到頁面關掉為止。
            scope.lx = lx;
            const ready = new Promise<void>(resolve => { wake = resolve; });
            try {
                // 間接呼叫的 Function 讓指令碼跑在全域性作用域、嚴格模式裡；頂層 return 的 Promise 是非同步初始化。
                // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- 這裡就是要執行使用者匯入的指令碼，頁面本身是隔離的（sandboxHost.ts）
                const returned = new Function(`"use strict";\n${script}\n`)() as unknown;
                if (returned && typeof (returned as PromiseLike<unknown>).then === 'function') {
                    (returned as PromiseLike<unknown>).then(undefined, (error: unknown) => {
                        failure ??= error instanceof Error ? error.message : String(error);
                        wake();
                    });
                }
            } catch (error) {
                throw new Error(`the script threw: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
            }
            await Promise.race([ready, new Promise<void>(resolve => { setTimeout(resolve, timeoutMs); })]);
            if (!inited) throw new Error(failure ? `the script failed: ${failure}` : 'the script did not send "inited"');
            if (!handlers.get(EVENT_NAMES.request)?.length) throw new Error('the script registered no "request" handler');
            return { sources: declared };
        },
        async call(payload, timeoutMs) {
            const list = handlers.get(EVENT_NAMES.request) ?? [];
            if (list.length === 0) throw new Error('no script is loaded');
            let lastError: unknown = new Error('the script returned nothing');
            for (const handler of list) {
                try {
                    const result = await callHandler(handler, payload, timeoutMs);
                    if (result !== undefined && result !== null) return clipResult(result);
                } catch (error) {
                    lastError = error;
                }
            }
            throw lastError;
        },
    };
    return host;
};
