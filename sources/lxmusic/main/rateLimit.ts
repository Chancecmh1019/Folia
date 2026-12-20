import { Readable } from 'node:stream';

// sources/lxmusic/main/rateLimit.ts
// 出口的三道限制，都是為了讓一個匯入的指令碼沒法把這臺機器當成發請求的工具，也沒法拿一個不肯結束的回答佔住宿主：
//   - createRateGate：每秒請求數（令牌桶），按目標主機一個桶、整個模組一個桶。出口的每一跳（含跳轉、含音訊轉發）
//     過一次。桶空了就等，等的時間算在這次請求自己的時限裡；要等得太久就直接拒絕。
//   - createConcurrencyGate：同時在途的 lx.request，按目標主機和整個模組各有上限，超了排隊，隊滿了拒絕。
//   - guardStream：音訊轉發的回答按位元組截斷、上游遲遲不來資料就斷。
// 數值和依據寫在下面的 LIMITS 和 README 的「限制」一節。

/**
 * 出口的限制，main 入口照這張表建閘。依據：正常的指令碼取一首歌的地址發 1 到 3 個請求（少數帶重試的到 5 個），播放器會預取
 * 下一首；連著切十首歌也就三十來個請求、分散在兩三個主機上。音訊這邊，一首歌是播放器的一條流加快取的一條流，
 * 拖動時再多幾個帶 Range 的請求。搜歌、榜單、公開介面的歌詞不走出口，不在這裡算。
 *   - 每秒請求數：一個主機一口氣 20 個、之後每秒 2 個；整個模組一口氣 40 個、之後每秒 4 個。正常用法碰不到
 *     「之後」那一檔；一直按上限發，一小時也就一萬四千個，當不了像樣的刷量工具。要等超過 10 秒的直接拒絕。
 *   - 同時在途的 lx.request：一個主機 4 個，整個模組 8 個，再多的排隊，隊裡最多 16 個。
 *   - 同時轉發的音訊流：8 條（當前這首和預取的下一首各兩條，再留一倍的餘量）；滿了關掉最久沒人讀的那條。
 *     音訊轉發有自己的一套每秒請求數的桶（audioRate）：那是播放器發起的，不和指令碼的 lx.request 搶額度，也寬得多
 *     （一個主機一口氣 60 個、之後每秒 10 個；整個模組一口氣 120 個、之後每秒 20 個）。拖動進度條時播放器會連著發
 *     帶 Range 的請求，每個請求經 CDN 的跳轉是兩三跳；指令碼催不動播放器，它能左右的只有每個請求跳幾次（最多 8 跳）。
 *   - 一條音訊流最多 4 GiB：一小時的 24 bit / 192 kHz FLAC 大約 2.5 GiB。
 *   - 我們在等、上游 30 秒不來資料就斷：播放器緩衝著十幾秒以上的聲音，30 秒足夠它察覺並重新取。
 */
export const LIMITS = {
    rate: { perHost: { perSecond: 2, burst: 20 }, total: { perSecond: 4, burst: 40 }, maxWaitMs: 10_000 },
    audioRate: { perHost: { perSecond: 10, burst: 60 }, total: { perSecond: 20, burst: 120 }, maxWaitMs: 10_000 },
    concurrency: { perHost: 4, total: 8, maxQueue: 16 },
    maxStreams: 8,
    maxStreamBytes: 4 * 1024 * 1024 * 1024,
    streamIdleMs: 30_000,
};

/** 被限制拒絕（不是被攔：去處沒問題，只是太多、太快）。 */
export class RateLimitedError extends Error {
    constructor(what: string) {
        super(`rate limited (${what})`);
        this.name = 'RateLimitedError';
    }
}

export interface BucketOptions {
    /** 每秒補多少個令牌：長期的請求速率。 */
    perSecond: number;
    /** 桶的容量：一口氣能發多少個。 */
    burst: number;
}

export interface RateGateOptions {
    perHost: BucketOptions;
    total: BucketOptions;
    /** 最多等多久（毫秒）；要等得更久的直接拒絕，不佔著位置。 */
    maxWaitMs: number;
    /** 記多少個主機的桶；多了丟掉最久沒用的（丟掉的主機下次從滿桶開始，所以整個模組那個桶才是兜底）。 */
    maxHosts?: number;
    now?: () => number;
}

interface Bucket {
    tokens: number;
    at: number;
}

/** 記賬用的主機名：不分大小寫，結尾的點不算（`example.com.` 和 `example.com` 是同一個去處）。 */
const hostKey = (hostname: string) => {
    const lower = hostname.toLowerCase();
    return lower.endsWith('.') ? lower.slice(0, -1) : lower;
};

/** 每秒請求數的閘。`take` 在輪到這次請求時 resolve；`signal` 中止了、或要等得太久，就 reject。 */
export const createRateGate = ({ perHost, total, maxWaitMs, maxHosts = 256, now = () => performance.now() }: RateGateOptions) => {
    const hosts = new Map<string, Bucket>();
    const all: Bucket = { tokens: total.burst, at: now() };

    const refill = (bucket: Bucket, options: BucketOptions, at: number) => {
        // 鐘不該往回走（預設用的是單調的 performance.now）；真往回走了就當沒過時間，不把桶扣成一大筆欠賬。
        bucket.tokens = Math.min(options.burst, bucket.tokens + (Math.max(0, at - bucket.at) / 1000) * options.perSecond);
        bucket.at = at;
    };
    /** 再拿一個令牌要等多久（令牌可以欠著：欠的就是排在前面的請求）。 */
    const waitFor = (bucket: Bucket, options: BucketOptions) => (bucket.tokens >= 1 ? 0 : ((1 - bucket.tokens) / options.perSecond) * 1000);

    return {
        take(hostname: string, signal?: AbortSignal): Promise<void> {
            const at = now();
            const key = hostKey(hostname);
            let bucket = hosts.get(key);
            if (bucket) {
                hosts.delete(key);
            } else {
                bucket = { tokens: perHost.burst, at };
                while (hosts.size >= maxHosts) hosts.delete(hosts.keys().next().value as string);
            }
            hosts.set(key, bucket);
            refill(bucket, perHost, at);
            refill(all, total, at);
            const wait = Math.max(waitFor(bucket, perHost), waitFor(all, total));
            if (wait > maxWaitMs) return Promise.reject(new RateLimitedError('too many requests'));
            bucket.tokens -= 1;
            all.tokens -= 1;
            if (wait <= 0) return Promise.resolve();
            const taken = bucket;
            return new Promise((resolve, reject) => {
                const onAbort = () => {
                    clearTimeout(timer);
                    // 沒等到就走了的把令牌還回來：不然指令碼發一串一秒就超時的請求，一個都沒真發出去，卻能讓桶一直欠著。
                    all.tokens = Math.min(total.burst, all.tokens + 1);
                    if (hosts.get(key) === taken) taken.tokens = Math.min(perHost.burst, taken.tokens + 1);
                    reject(new Error('egress request aborted'));
                };
                const timer = setTimeout(() => {
                    signal?.removeEventListener('abort', onAbort);
                    resolve();
                }, wait);
                if (signal?.aborted) onAbort();
                else signal?.addEventListener('abort', onAbort, { once: true });
            });
        },
    };
};

export type RateGate = ReturnType<typeof createRateGate>;

export interface ConcurrencyGateOptions {
    perHost: number;
    total: number;
    /** 排隊的最多幾個；滿了的直接拒絕。 */
    maxQueue: number;
}

/**
 * 同時在途數的閘。`run` 輪到了才開始做 `work`，做完（成功或失敗）讓出位置。`signal` 中止時還在排隊的直接離隊
 * （指令碼的視窗沒了，它排著的請求不該再發出去，也不該佔著後來者的隊）。
 */
export const createConcurrencyGate = ({ perHost, total, maxQueue }: ConcurrencyGateOptions) => {
    const running = new Map<string, number>();
    let runningTotal = 0;
    const queue: Array<{ host: string; start: () => void }> = [];

    const free = (host: string) => runningTotal < total && (running.get(host) ?? 0) < perHost;
    const enter = (host: string) => {
        runningTotal += 1;
        running.set(host, (running.get(host) ?? 0) + 1);
    };
    const leave = (host: string) => {
        runningTotal -= 1;
        const left = (running.get(host) ?? 1) - 1;
        if (left > 0) running.set(host, left);
        else running.delete(host);
        // 讓出的位置給隊裡第一個能走的（它的主機也有空位的）。
        // 名額在這裡就替它記上：等它被叫醒再記的話，同一拍裡離開的兩個會把同一個空位各放行一次。
        const next = queue.findIndex(entry => free(entry.host));
        if (next >= 0) {
            const [entry] = queue.splice(next, 1);
            enter(entry.host);
            entry.start();
        }
    };

    return {
        async run<T>(hostname: string, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
            const host = hostKey(hostname);
            if (signal?.aborted) throw new Error('egress request aborted');
            if (free(host)) {
                enter(host);
            } else {
                if (queue.length >= maxQueue) throw new RateLimitedError('too many requests at once');
                await new Promise<void>((resolve, reject) => {
                    const entry = {
                        host,
                        start: () => {
                            signal?.removeEventListener('abort', onAbort);
                            resolve();
                        },
                    };
                    const onAbort = () => {
                        const index = queue.indexOf(entry);
                        if (index >= 0) queue.splice(index, 1);
                        reject(new Error('egress request aborted'));
                    };
                    signal?.addEventListener('abort', onAbort, { once: true });
                    queue.push(entry);
                });
            }
            try {
                return await work();
            } finally {
                leave(host);
            }
        },
        /** 在途的和排隊的個數（測試看）。 */
        size: () => ({ running: runningTotal, queued: queue.length }),
    };
};

export interface StreamGuardOptions {
    /** 最多轉發多少位元組；到了就斷。 */
    maxBytes: number;
    /** 我們在等上游、上游多久不來資料就斷（毫秒）。下游自己不讀（播放器緩衝滿了、暫停了）不算。 */
    idleMs: number;
    /** 下游每來要一次資料叫一次（呼叫方拿它知道哪條流最近還有人讀）。 */
    onRead?: () => void;
    /** 結束時（讀完、出錯、被下游丟棄）叫一次。 */
    onClose?: (reason: 'end' | 'too-large' | 'idle' | 'error' | 'cancelled') => void;
}

/**
 * 把上游的回答包一層再交出去：數字節、看空閒。空閒只在「下游要資料、上游不給」時計：播放器緩衝夠了會停下不讀，
 * 那段時間上游被暫停，不是它慢。
 */
export const guardStream = (upstream: Readable, { maxBytes, idleMs, onRead, onClose }: StreamGuardOptions): Readable => {
    let bytes = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const close = (reason: Parameters<NonNullable<StreamGuardOptions['onClose']>>[0]) => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        onClose?.(reason);
    };
    const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            close('idle');
            upstream.destroy();
            guarded.destroy(new Error('the audio source sent nothing for too long'));
        }, idleMs);
    };
    const guarded = new Readable({
        read() {
            // 下游要資料了：讓上游接著流，從現在起計空閒。
            if (closed) return;
            onRead?.();
            arm();
            upstream.resume();
        },
        destroy(error, callback) {
            close(error ? 'error' : 'cancelled');
            upstream.destroy();
            callback(error);
        },
    });
    upstream.pause();
    upstream.on('data', (chunk: Buffer) => {
        if (closed) return;
        bytes += chunk.length;
        if (bytes > maxBytes) {
            close('too-large');
            upstream.destroy();
            guarded.destroy(new Error('the audio answer is larger than the limit'));
            return;
        }
        if (guarded.push(chunk)) {
            arm();
        } else {
            // 下游滿了：停下上游，也不再計空閒，等下一次 read()。
            clearTimeout(timer);
            upstream.pause();
        }
    });
    upstream.on('end', () => {
        close('end');
        guarded.push(null);
    });
    upstream.on('error', (error) => {
        close('error');
        guarded.destroy(error);
    });
    upstream.on('close', () => {
        // 上游沒說 end 就關了（對端斷開）：照錯誤交代，免得下游把半首歌當成整首。
        if (!closed) {
            close('error');
            guarded.destroy(new Error('the audio source closed the connection'));
        }
    });
    return guarded;
};
