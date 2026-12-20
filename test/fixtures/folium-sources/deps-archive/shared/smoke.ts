import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
// test/fixtures/folium-sources/deps-archive/shared/smoke.ts
// 依賴歸檔樣例（Folium 2.0 方案 §10「剩餘階段的順序」第 2 步）幾家共用的冒煙記錄：一步一步量耗時，分清失敗是網路
// 還是載入，數出 require.cache 裡有多少模組來自 deps 歸檔。各個樣例的 main / worker 經相對路徑打進各自的 bundle。

/** 冒煙的三步：從歸檔載入上游庫、後端起來、發一個不需要登入的真實請求。 */
export type SmokeStepName = 'load' | 'ready' | 'request';

export interface SmokeStep {
    step: SmokeStepName;
    ok: boolean;
    /** 這一步的耗時（毫秒）。 */
    ms: number;
    /** 成功時是結果的摘要，失敗時是原因。 */
    detail: string;
    /** 失敗像是網路造成的（連不上、超時、被重置），不是載入或程式碼的問題。 */
    network?: boolean;
    /** 前面的步驟失敗了，這一步沒有做。 */
    skipped?: boolean;
}

export interface SmokeReport {
    sample: string;
    upstream: string;
    /** 這個執行緒的 require.cache 里路徑落在這個模組自己的 deps.<指紋>.asar 裡的模組數。 */
    archiveModules: number;
    /** 第一個這樣的模組所在的歸檔（證明是從歸檔、不是從別處的 node_modules 取的）。 */
    archive: string | null;
    steps: SmokeStep[];
}

const NETWORK_PATTERN = /ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EPIPE|socket hang up|timed? ?out|TimeoutError|AbortError|UND_ERR_|fetch failed|getaddrinfo|certificate|TLS/i;

const describe = (value: unknown): string => {
    if (value instanceof Error) {
        const cause = value.cause === undefined ? '' : ` (cause: ${describe(value.cause)})`;
        const code = (value as { code?: unknown }).code;
        return `${value.name}: ${value.message}${typeof code === 'string' ? ` [${code}]` : ''}${cause}`;
    }
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value).slice(0, 400);
    } catch {
        return String(value);
    }
};

/** 一段失敗的原因像不像網路問題（錯本身、它的 cause、或者上游回在答覆裡的錯誤文字）。 */
export const looksLikeNetwork = (value: unknown): boolean => NETWORK_PATTERN.test(describe(value));

/** 把 Promise 限時，超時按網路問題報（上游的請求自己沒有時限）。 */
export const withTimeout = <T>(work: Promise<T>, ms: number, label: string): Promise<T> => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error(`${label} timed out after ${String(ms)}ms`)); }, ms);
    work.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (error: unknown) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(describe(error))); },
    );
});

/** 本機一個空閒埠（監聽 0 再關掉）。 */
export const freePort = (): Promise<number> => new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        server.close(() => {
            if (address && typeof address === 'object') resolve(address.port);
            else reject(new Error('no port'));
        });
    });
});

/** 等一個 http.Server 監聽上（已經在監聽就直接回）。 */
export const untilListening = (server: { listening: boolean; once(event: string, listener: (...args: unknown[]) => void): unknown }): Promise<void> => (
    server.listening ? Promise.resolve() : new Promise<void>((resolve, reject) => {
        server.once('listening', () => { resolve(); });
        server.once('error', (error) => { reject(error instanceof Error ? error : new Error(describe(error))); });
    })
);

/**
 * 按順序跑各步：一步失敗，後面的記成 skipped。`work` 回這一步結果的摘要；`network` 由丟擲的錯推斷，
 * 也可以由 work 拋一個帶 `network: true` 的錯指明。
 */
export const runSteps = async (
    sample: string,
    upstream: string,
    work: Array<[SmokeStepName, () => Promise<string>]>,
): Promise<SmokeReport> => {
    const steps: SmokeStep[] = [];
    let failed = false;
    for (const [step, run] of work) {
        if (failed) {
            steps.push({ step, ok: false, ms: 0, detail: 'skipped: an earlier step failed', skipped: true });
            continue;
        }
        const startedAt = performance.now();
        try {
            const detail = await run();
            steps.push({ step, ok: true, ms: Math.round(performance.now() - startedAt), detail });
        } catch (error) {
            failed = true;
            const flagged = (error as { network?: unknown } | null)?.network;
            steps.push({
                step,
                ok: false,
                ms: Math.round(performance.now() - startedAt),
                detail: describe(error),
                network: typeof flagged === 'boolean' ? flagged : looksLikeNetwork(error),
            });
        }
    }
    // 只數這個模組自己目錄裡的歸檔：主程序裡幾個模組共用一份 require.cache（入口打出來的 __dirname 就是模組目錄）。
    const cache = createRequire(__filename).cache;
    const own = `${__dirname}${path.sep}deps.`;
    const fromArchive = Object.keys(cache).filter((file) => file.startsWith(own) && /deps\.[0-9a-f]+\.asar[\\/]/.test(file));
    const archive = fromArchive[0]?.replace(/(deps\.[0-9a-f]+\.asar)[\\/].*$/, '$1') ?? null;
    return { sample, upstream, archiveModules: fromArchive.length, archive, steps };
};

/** 請求答了，但答的不是成功：拋一個帶上答覆摘要的錯，答覆裡的錯誤文字像網路問題時標成網路。 */
export const answerError = (summary: string, body: unknown): Error => Object.assign(
    new Error(`${summary}: ${describe(body)}`),
    { network: looksLikeNetwork(body) },
);
