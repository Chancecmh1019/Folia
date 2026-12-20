import * as dns from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as os from 'node:os';
import * as zlib from 'node:zlib';
import type { LookupAddress } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import { addressBlockReason, hostnameBlockReason, isIpLiteral } from './egressGuard.ts';
import type { EgressBlockReason } from './egressGuard.ts';

// sources/lxmusic/main/egress.ts
// 受控出口：第三方指令碼的 lx.request 和它給的音訊地址只從這裡出去。用 Node 的 http / https，不用 Electron 的
// net：要自己拿到「解析出的地址」再決定連不連（net 把解析藏在 Chromium 裡），代價是不跟系統代理。
//   - 只許 http(s)；主機名字面先判（localhost、.local、單段名字、字面 IP）；
//   - 解析走自己的 lookup：一個名字解析出的地址只要有一個是本機或內網的就整個拒絕，連的就是判過的那些地址，
//     沒有「判一次、連的時候再解析一次」的空子；連上之後再核一遍對端地址；
//   - 跳轉不自動跟：每一跳回到開頭重新判，最多 MAX_REDIRECTS 跳；跨源的跳轉不帶憑據類的頭；
//   - 這臺機器自己的地址和它所在的在鏈子網也不許：公網 IPv6（沒有 NAT，本機、路由器、NAS 各有一個）和直接拿到
//     公網 IPv4 的機器，地址不在任何保留段裡，只能照網路卡表判（localNetworkReason）；
//   - 一批不該用 HTTP 去碰的埠不許連（郵件、IRC 等，Chromium 也禁）；
//   - 每次新開連線（agent: false），不和別處共用連線池；有總時限，取整個回答時有大小上限。

const MAX_REDIRECTS = 8;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// 呼叫方給不了的頭：連線層的歸 Node 管，host 與 content-length 由地址和正文決定。
const HOP_HEADERS = new Set([
    'host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'keep-alive', 'te', 'trailer', 'expect',
    'proxy-authorization', 'proxy-connection',
]);
// 跨源跳轉時拿掉的頭。
const CREDENTIAL_HEADERS = new Set(['authorization', 'cookie', 'proxy-authorization']);

// Chromium 不許 HTTP 連的端口裡常見的那些：往這些埠 POST 正文可以冒充別的協議。
const BLOCKED_PORTS = new Set([
    1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113,
    115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554,
    556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666,
    6667, 6668, 6669, 6697, 10080,
]);

// 代理軟體 fake-ip 模式的佔位地址段。解析出來的放行（egressGuard.ts 說了為什麼），寫在地址裡的不放：佔位地址只會
// 來自解析，字面寫它的是想連 TUN 網路卡自己（常見 198.18.0.1，就是這臺機器）。
const FAKE_IP = new net.BlockList();
FAKE_IP.addSubnet('198.18.0.0', 15, 'ipv4');

/** 地址裡的主機名，IPv6 去掉方括號。 */
const bareHost = (url: URL): string => (url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname);

const familyOf = (address: string): 'ipv4' | 'ipv6' | null => {
    const kind = net.isIP(address);
    return kind === 4 ? 'ipv4' : kind === 6 ? 'ipv6' : null;
};

/**
 * 按這臺機器的網路卡表判一個地址：是某塊網路卡自己的地址（'own-address'），或落在某塊網路卡的在鏈子網裡（'on-link'）。
 * 地址在 fake-ip 段裡的網路卡（TUN）只算它自己的地址，不算整段，否則開著 TUN 的人一個名字都連不上。
 */
export const localNetworkReason = (address: string, interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): EgressBlockReason | null => {
    const family = familyOf(address);
    if (!family) return null;
    const own = new net.BlockList();
    const onLink = new net.BlockList();
    for (const list of Object.values(interfaces)) {
        for (const info of list ?? []) {
            const kind = familyOf(info.address);
            if (!kind) continue;
            own.addAddress(info.address, kind);
            const prefix = Number((info.cidr ?? '').split('/')[1]);
            // 太寬的字首（全隧道的 VPN 網路卡有寫 /0、/1 的）不當子網用，否則整個公網都不許了。
            if (!Number.isInteger(prefix) || prefix < (kind === 'ipv4' ? 8 : 16)) continue;
            if (kind === 'ipv4' && FAKE_IP.check(info.address, 'ipv4')) continue;
            try {
                onLink.addSubnet(info.address, prefix, kind);
            } catch {
                // 字首不合法的網路卡條目：只算它自己的地址。
            }
        }
    }
    if (own.check(address, family)) return 'own-address';
    if (onLink.check(address, family)) return 'on-link';
    return null;
};

/** 去處被攔。`reason` 是攔的原因，`host` 是被攔的主機名或地址。 */
export class EgressBlockedError extends Error {
    readonly reason: EgressBlockReason | 'protocol' | 'too-many-redirects';
    readonly host: string;
    constructor(reason: EgressBlockedError['reason'], host: string) {
        super(`egress blocked (${reason}): ${host}`);
        this.name = 'EgressBlockedError';
        this.reason = reason;
        this.host = host;
    }
}

export interface EgressRequest {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: Uint8Array | null;
    /** 整個請求（含跳轉）的時限；取流時是到回答頭為止的時限。 */
    timeoutMs?: number;
    signal?: AbortSignal;
}

export interface EgressAnswer {
    /** 跳轉之後最終的地址。 */
    url: string;
    statusCode: number;
    statusMessage: string;
    /** 回答的頭，名字小寫；重複的頭用 `, ` 接起來。 */
    headers: Record<string, string>;
}

export interface EgressOptions {
    /** 解析主機名；預設 dns.lookup（系統的解析）。測試裡換成假的。 */
    lookup?: (hostname: string, options: dns.LookupAllOptions) => Promise<LookupAddress[]>;
    /**
     * 不判定就放行的 `主機:埠`。只給開發時的本機假服務用（main 入口只在沒打包的應用裡讀環境變數給它），
     * 正式版裡是空的。
     */
    allow?: (hostname: string, port: number) => boolean;
    /** 這臺機器的網路卡表；預設 os.networkInterfaces()。測試裡換成假的。 */
    interfaces?: () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;
    /**
     * 每一跳連出去之前過的閘（rateLimit.ts 的每秒請求數）：判定通過之後、解析和連線之前叫，輪到了才 resolve。
     * 沒給就不限。
     */
    gate?: (hostname: string, signal: AbortSignal) => Promise<void>;
}

export interface Egress {
    /** 發請求、跟完跳轉，回答的頭和正文流（沒解壓，原樣）。呼叫方讀完或 destroy 這個流。 */
    open(request: EgressRequest): Promise<EgressAnswer & { stream: Readable }>;
    /** 發請求、跟完跳轉、按 content-encoding 解壓，把整個回答讀進記憶體；超過 `maxBytes` 報錯。 */
    fetchBytes(request: EgressRequest, maxBytes: number): Promise<EgressAnswer & { body: Buffer }>;
}

const systemLookup = (hostname: string, options: dns.LookupAllOptions): Promise<LookupAddress[]> => dns.promises.lookup(hostname, options);

const flattenHeaders = (headers: IncomingMessage['headers']): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers)) {
        if (value === undefined) continue;
        out[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value;
    }
    return out;
};

const cleanHeaders = (headers: Record<string, string> | undefined): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers ?? {})) {
        const lower = name.toLowerCase();
        // 頭的名字和值裡的換行會被 Node 拒絕（拋錯）；這裡先丟掉不合法的，不讓一個壞頭廢掉整個請求。
        if (HOP_HEADERS.has(lower) || !/^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(lower)) continue;
        if (typeof value !== 'string' || /[\r\n\0]/.test(value)) continue;
        out[lower] = value;
    }
    return out;
};

/** 建一個出口。 */
export const createEgress = ({ lookup = systemLookup, allow = () => false, interfaces = os.networkInterfaces, gate }: EgressOptions = {}): Egress => {
    const portOf = (url: URL) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

    /** 連之前就能判的那部分（協議、埠、主機名字面、字面地址）；不許就拋。解析之後的判定在 hop 裡。 */
    const precheck = (url: URL): void => {
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new EgressBlockedError('protocol', url.protocol);
        const hostname = bareHost(url);
        const port = portOf(url);
        if (allow(hostname, port)) return;
        const literalFamily = familyOf(hostname);
        const network = literalFamily ? interfaces() : {};
        const reason = (BLOCKED_PORTS.has(port) ? 'port' : null)
            ?? hostnameBlockReason(hostname)
            ?? (literalFamily ? localNetworkReason(hostname, network) : null)
            ?? (literalFamily && FAKE_IP.check(hostname, literalFamily) ? 'reserved' : null);
        if (reason) throw new EgressBlockedError(reason, reason === 'port' ? `${hostname}:${port}` : hostname);
    };

    /** 一跳：判定、解析、連線，回這一跳的回答（不跟跳轉）。 */
    const hop = (url: URL, method: string, headers: Record<string, string>, body: Uint8Array | null, signal: AbortSignal): Promise<IncomingMessage> => (
        new Promise((resolve, reject) => {
            if (url.protocol !== 'http:' && url.protocol !== 'https:') {
                reject(new EgressBlockedError('protocol', url.protocol));
                return;
            }
            const hostname = url.hostname.replace(/^\[|\]$/g, '');
            const port = portOf(url);
            const allowed = allow(hostname, port);
            // 每一跳讀一次網路卡表（網路卡會變：連上 VPN、換了網路）。
            const network = allowed ? {} : interfaces();
            const addressReason = (address: string) => addressBlockReason(address) ?? localNetworkReason(address, network);
            if (!allowed) {
                const literalFamily = familyOf(hostname);
                const reason = (BLOCKED_PORTS.has(port) ? 'port' : null)
                    ?? hostnameBlockReason(hostname)
                    ?? (literalFamily ? localNetworkReason(hostname, network) : null)
                    ?? (literalFamily && FAKE_IP.check(hostname, literalFamily) ? 'reserved' : null);
                if (reason) {
                    reject(new EgressBlockedError(reason, reason === 'port' ? `${hostname}:${port}` : hostname));
                    return;
                }
            }
            // Node 對字面 IP 不調 lookup（上面已經判過）；別的名字都走這裡，解析出的每個地址都要過判定。
            const guardedLookup = (
                name: string,
                options: dns.LookupOptions,
                callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
            ) => {
                lookup(name, { family: options.family, hints: options.hints, all: true }).then((addresses) => {
                    if (addresses.length === 0) {
                        callback(Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), { code: 'ENOTFOUND' }), []);
                        return;
                    }
                    if (!allowed) {
                        for (const entry of addresses) {
                            const reason = addressReason(entry.address);
                            if (reason) {
                                callback(new EgressBlockedError(reason, `${name} → ${entry.address}`), []);
                                return;
                            }
                        }
                    }
                    if (options.all) callback(null, addresses);
                    else callback(null, addresses[0].address, addresses[0].family);
                }, (error: unknown) => { callback(error as NodeJS.ErrnoException, []); });
            };
            const transport = url.protocol === 'https:' ? https : http;
            const request = transport.request({
                protocol: url.protocol,
                hostname,
                port,
                path: `${url.pathname}${url.search}`,
                method,
                headers: { ...headers, ...(body ? { 'content-length': String(body.byteLength) } : {}) },
                agent: false,
                lookup: guardedLookup,
                signal,
                ...(url.protocol === 'https:' && !isIpLiteral(hostname) ? { servername: hostname } : {}),
            });
            request.on('socket', (socket) => {
                // 連上之後再核一遍：對端地址應該就是判過的那個。這只是事後的保險（這時請求可能已經發出去了），
                // 攔人的是上面連之前的判定。
                socket.once('connect', () => {
                    const remote = socket.remoteAddress;
                    const reason = allowed || !remote ? null : addressReason(remote);
                    if (reason) request.destroy(new EgressBlockedError(reason, `${hostname} → ${remote}`));
                });
            });
            request.on('response', resolve);
            request.on('error', reject);
            request.end(body ? Buffer.from(body.buffer, body.byteOffset, body.byteLength) : undefined);
        })
    );

    const open: Egress['open'] = async (input) => {
        const timeoutMs = Math.min(Math.max(Number(input.timeoutMs) || DEFAULT_TIMEOUT_MS, 1_000), MAX_TIMEOUT_MS);
        const controller = new AbortController();
        const abort = () => controller.abort(input.signal?.reason);
        if (input.signal?.aborted) abort();
        input.signal?.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(() => controller.abort(new Error('egress request timed out')), timeoutMs);
        try {
            let url = new URL(input.url);
            let method = (input.method || 'GET').toUpperCase();
            let headers = cleanHeaders(input.headers);
            let body = input.body && input.body.byteLength > 0 && method !== 'GET' && method !== 'HEAD' ? input.body : null;
            headers['user-agent'] ??= DEFAULT_USER_AGENT;
            if (!Object.hasOwn(headers, 'accept')) headers.accept = '*/*';
            for (let redirects = 0; ; redirects += 1) {
                // 地址裡的賬號密碼不往外帶（也不讓它們混進主機名的判定）。
                url.username = '';
                url.password = '';
                url.hash = '';
                // 限速在判定之後：被攔的去處不佔名額，跳轉的每一跳各算一次。hop 裡會再判一遍，這裡先判是為了不讓
                // 一個註定被攔的請求去排隊。
                if (gate) {
                    precheck(url);
                    await gate(bareHost(url), controller.signal);
                }
                const response = await hop(url, method, headers, body, controller.signal);
                const status = response.statusCode ?? 0;
                const location = response.headers.location;
                if (![301, 302, 303, 307, 308].includes(status) || !location) {
                    return {
                        url: url.href,
                        statusCode: status,
                        statusMessage: response.statusMessage ?? '',
                        headers: flattenHeaders(response.headers),
                        stream: response,
                    };
                }
                response.destroy();
                if (redirects >= MAX_REDIRECTS) throw new EgressBlockedError('too-many-redirects', url.hostname);
                const next = new URL(location, url);
                if (status === 303 ? method !== 'HEAD' : (status === 301 || status === 302) && method === 'POST') {
                    method = 'GET';
                    body = null;
                    headers = Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith('content-')));
                }
                if (next.origin !== url.origin) {
                    headers = Object.fromEntries(Object.entries(headers).filter(([name]) => !CREDENTIAL_HEADERS.has(name)));
                }
                url = next;
            }
        } finally {
            // 回答頭到手（或失敗）之後時限就不再管：正文流的讀取由呼叫方掌握。
            clearTimeout(timer);
            input.signal?.removeEventListener('abort', abort);
        }
    };

    const fetchBytes: Egress['fetchBytes'] = async (input, maxBytes) => {
        const timeoutMs = Math.min(Math.max(Number(input.timeoutMs) || DEFAULT_TIMEOUT_MS, 1_000), MAX_TIMEOUT_MS);
        const headers = { ...input.headers };
        if (!Object.keys(headers).some(name => name.toLowerCase() === 'accept-encoding')) headers['accept-encoding'] = 'gzip, deflate, br';
        const deadline = Date.now() + timeoutMs;
        const answer = await open({ ...input, headers, timeoutMs });
        const { stream, ...rest } = answer;
        const encoding = (rest.headers['content-encoding'] ?? '').trim().toLowerCase();
        const decoder = encoding === 'gzip' || encoding === 'x-gzip' ? zlib.createGunzip()
            : encoding === 'deflate' ? zlib.createInflate()
                : encoding === 'br' ? zlib.createBrotliDecompress()
                    : null;
        const source: Readable = decoder ? stream.pipe(decoder) : stream;
        const body = await new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            let size = 0;
            const fail = (error: Error) => {
                clearTimeout(timer);
                stream.destroy();
                decoder?.destroy();
                reject(error);
            };
            const timer = setTimeout(() => fail(new Error('egress request timed out')), Math.max(deadline - Date.now(), 1));
            const onAbort = () => fail(new Error('egress request aborted'));
            input.signal?.addEventListener('abort', onAbort, { once: true });
            source.on('data', (chunk: Buffer) => {
                size += chunk.length;
                if (size > maxBytes) fail(new Error(`egress answer larger than ${maxBytes} bytes`));
                else chunks.push(chunk);
            });
            source.on('end', () => {
                clearTimeout(timer);
                input.signal?.removeEventListener('abort', onAbort);
                resolve(Buffer.concat(chunks));
            });
            source.on('error', fail);
            if (decoder) stream.on('error', fail);
        });
        if (decoder) {
            delete rest.headers['content-encoding'];
            delete rest.headers['content-length'];
        }
        return { ...rest, body };
    };

    return { open, fetchBytes };
};
