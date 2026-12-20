import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Readable } from 'node:stream';
import type { FoliumSourceAudioQuality, FoliumSourceMainApi, FoliumSourceSong } from '@folia/folium';
import { CatalogError, createCatalog, parseSongId } from './catalog.ts';
import type { CatalogFetch } from './catalog.ts';
import { createEgress, EgressBlockedError } from './egress.ts';
import { createConcurrencyGate, createRateGate, guardStream, LIMITS, RateLimitedError } from './rateLimit.ts';
import { buildMusicInfo, LX_TO_QUALITY, pickLxQuality, QUALITY_TO_LX } from './musicInfo.ts';
import { hostnameBlockReason } from './egressGuard.ts';
import { createLxSandbox, SANDBOX_PARTITION } from './sandboxHost.ts';
import type { LxSandboxScript } from './sandboxHost.ts';
import {
    createScriptLibrary, isLxPlatform, LxImportError, MAX_SCRIPT_BYTES, normalizeLxScript, parseLxHeader,
    sanitizeDeclaredSources, validateLxScript,
} from './scripts.ts';
import type { LxScriptRecord } from './scripts.ts';

// sources/lxmusic/main/index.ts
// 洛雪音源模組的 main 入口。三塊互不相通的東西接在一起：
//   - 曲庫（catalog.ts）：模組自己的程式碼請求四家平臺的公開介面，地址寫死在模組裡，走 api.net.fetch（預設會話、
//     跟系統代理），一律不帶憑據（credentials: 'omit'）；
//   - 指令碼（scripts.ts、sandboxHost.ts）：使用者匯入的洛雪自定義源指令碼存在模組自己的 api.storage，跑在隱藏沙箱窗口裡，
//     只用來給一首歌出播放地址（聲明瞭的話也出歌詞）；
//   - 受控出口（egress.ts）：指令碼的 lx.request 和它給的音訊地址只從這裡出去，攔本機與內網。音訊不把指令碼給的地址
//     交給主視窗，交的是 folia-mod://lxmusic/_media/stream/…（api.media.serve），由出口帶 Range 轉發。
// 沒匯入指令碼時這裡什麼都不做：不開視窗、不聯網（client 那邊 getAvailability 答「沒配好」，宿主不來問）。
// 視窗經 folium.rpc 調這裡（宿主只放主視窗的呼叫進來）；每個呼叫回 { ok: true, data } 或 { ok: false, code, message }。

/** 簽發出去的音訊地址多久之內有效。 */
const STREAM_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_STREAMS = 256;
const CATALOG_TIMEOUT_MS = 12_000;
/** 曲庫一個回答的上限（歌單詳情一次給全，會有幾 MB）。 */
const MAX_CATALOG_BYTES = 16 * 1024 * 1024;
const MAX_PAGE = 100;

type RpcResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

const failure = (error: unknown): RpcResult<never> => {
    if (error instanceof LxImportError) return { ok: false, code: `import:${error.code}`, message: error.message };
    if (error instanceof CatalogError) return { ok: false, code: error.code, message: error.message };
    if (error instanceof EgressBlockedError) return { ok: false, code: 'blocked', message: error.message };
    return { ok: false, code: 'failed', message: error instanceof Error ? error.message : String(error) };
};

/** 開發時放行的本機假服務（`主機:埠`）：只在沒打包的應用裡讀，正式版不認這個環境變數。 */
const devAllowance = (): ((hostname: string, port: number) => boolean) => {
    const raw = (process as { defaultApp?: boolean }).defaultApp ? process.env.FOLIA_LXMUSIC_DEV_ALLOW : undefined;
    const allowed = new Set((raw ?? '').split(',').map(entry => entry.trim().toLowerCase()).filter(Boolean));
    return (hostname, port) => allowed.has(`${hostname.toLowerCase()}:${port}`);
};

/** main 入口。 */
export default function activate(api: FoliumSourceMainApi): void {
    // 錯誤的文字有的來自指令碼：只留一行、截短了再進日誌。
    const log = (message: string, error?: unknown) => {
        const detail = error === undefined ? '' : (error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown error').replace(/\s+/g, ' ').slice(0, 300);
        api.log.warn(detail ? `[LxMusic] ${message}: ${detail}` : `[LxMusic] ${message}`);
    };
    const allow = devAllowance();
    const rate = createRateGate(LIMITS.rate);
    const egress = createEgress({ allow, gate: (hostname, signal) => rate.take(hostname, signal) });
    // 音訊轉發另用一套桶，也寬得多：那是播放器發起的請求（拖動時一連串帶 Range 的），指令碼催不動它；指令碼把自己的額度
    // 用光了也不該讓歌放不出來。
    const audioRate = createRateGate(LIMITS.audioRate);
    const audioEgress = createEgress({ allow, gate: (hostname, signal) => audioRate.take(hostname, signal) });
    const library = createScriptLibrary(api.storage);

    let runtimeCode: string | null = null;
    const sandbox = createLxSandbox({
        session: api.net.session(SANDBOX_PARTITION),
        hidden: options => api.windows.hidden(options),
        egress,
        concurrency: createConcurrencyGate(LIMITS.concurrency),
        // 沙箱頁面裡的執行環境，和這個入口一起建置出來放在模組資料夾裡。
        runtimeCode: () => (runtimeCode ??= fs.readFileSync(path.join(__dirname, 'sandbox.cjs'), 'utf8')),
        isAllowed: () => api.windows.mainWindowPresent(),
        log,
    });
    // 隱藏視窗不能在主視窗走了之後讓應用活著：跟著關，下次用到再開。
    api.windows.onMainWindowChanged((present) => { if (!present) sandbox.destroy(); });
    api.onBeforeUnload(() => sandbox.destroy());
    api.onBeforeUnload(() => { for (const stream of forwarding.keys()) stream.destroy(); });

    const fetchText: CatalogFetch = async (url, options = {}) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? CATALOG_TIMEOUT_MS);
        try {
            const response = await api.net.fetch(url, {
                credentials: 'omit',
                signal: controller.signal,
                headers: { accept: 'application/json, text/plain, */*', ...(options.referer ? { referer: options.referer } : {}) },
            });
            if (!response.ok) throw new CatalogError('unavailable', `the platform answered HTTP ${response.status}`);
            const length = Number(response.headers.get('content-length'));
            if (length > MAX_CATALOG_BYTES) throw new CatalogError('invalid-response', 'the answer is too large');
            const text = await response.text();
            if (text.length > MAX_CATALOG_BYTES) throw new CatalogError('invalid-response', 'the answer is too large');
            return text;
        } catch (error) {
            if (error instanceof CatalogError) throw error;
            throw new CatalogError('network', error instanceof Error ? error.message : String(error));
        } finally {
            clearTimeout(timer);
        }
    };
    const catalog = createCatalog(fetchText);

    const publicState = async () => {
        const state = await library.state();
        return {
            scripts: state.scripts.map(record => ({
                id: record.id,
                name: record.info.name,
                version: record.info.version ?? '',
                author: record.info.author ?? '',
                fileName: record.fileName,
                platforms: Object.keys(record.sources),
            })),
            activeId: state.active?.id ?? null,
            platform: state.platform,
            platforms: state.platforms,
        };
    };

    const activeScript = async (): Promise<{ script: LxSandboxScript; record: LxScriptRecord }> => {
        const { active } = await library.state();
        const code = active ? await library.code(active.id) : null;
        if (!active || code === null) throw new CatalogError('unavailable', 'no script is imported');
        return { script: { id: active.id, code, info: active.info }, record: active };
    };

    // 簽發出去的音訊地址：`once` 引數 → 指令碼給的真實地址。只在這次執行裡有效。
    const streams = new Map<string, { url: string; expiresAt: number }>();

    /** 指令碼給的地址：只收 http(s)，字面上就是本機或內網的當場拒掉（解析之後的判定在出口裡）。 */
    const checkedMediaUrl = (value: unknown): string => {
        const raw = typeof value === 'string' ? value : (value as { url?: unknown } | null)?.url;
        if (typeof raw !== 'string' || raw.length > 4096) throw new CatalogError('invalid-response', 'the script returned no address');
        let url: URL;
        try {
            url = new URL(raw.trim());
        } catch {
            throw new CatalogError('invalid-response', 'the script returned something that is not an address');
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new EgressBlockedError('protocol', url.protocol);
        return url.href;
    };

    // rpc 的引數來自另一個程序，型別上寫的不作數：id 要自己讀。
    const idOf = (song: unknown): string => {
        const id = song && typeof song === 'object' ? (song as { id?: unknown }).id : undefined;
        return typeof id === 'string' ? id : '';
    };

    const handlers: Record<string, (...args: never[]) => Promise<unknown>> = {
        state: () => publicState(),

        async importScript() {
            const file = await api.dialog.pickFile({ filters: [{ name: 'LX Music source', extensions: ['js', 'json', 'txt'] }] });
            if (!file) return null;
            let raw: string;
            try {
                if ((await fs.promises.stat(file)).size > MAX_SCRIPT_BYTES * 2) throw new LxImportError('too-large');
                raw = await fs.promises.readFile(file, 'utf8');
            } catch (error) {
                throw error instanceof LxImportError ? error : new LxImportError('unreadable');
            }
            const code = normalizeLxScript(raw);
            validateLxScript(code);
            const fileName = path.basename(file).slice(0, 120);
            const record: LxScriptRecord = {
                id: crypto.randomUUID(),
                info: parseLxHeader(code, fileName.replace(/\.[^.]+$/, '')),
                sources: {},
                importedAt: Date.now(),
                fileName,
            };
            // 先在沙箱裡跑一遍：它得宣告自己支援哪幾家，才算一個能用的指令碼。
            let declared: unknown;
            try {
                declared = await sandbox.load({ id: record.id, code, info: record.info });
            } catch (error) {
                sandbox.destroy();
                throw new LxImportError('load-failed', error instanceof Error ? error.message : String(error));
            }
            record.sources = sanitizeDeclaredSources(declared);
            if (Object.keys(record.sources).length === 0) {
                sandbox.destroy();
                throw new LxImportError('no-platform');
            }
            try {
                await library.add(record, code);
            } catch (error) {
                sandbox.destroy();
                throw error;
            }
            return publicState();
        },

        async selectScript(id: unknown) {
            if (await library.select(String(id))) sandbox.destroy();
            return publicState();
        },

        async removeScript(id: unknown) {
            if (await library.remove(String(id))) sandbox.destroy();
            return publicState();
        },

        async setPlatform(platform: unknown) {
            if (isLxPlatform(platform)) await library.setPlatform(platform);
            return publicState();
        },

        async catalog(operation: unknown, params: unknown) {
            const input = params && typeof params === 'object' ? params as Record<string, unknown> : {};
            const limit = Math.min(Math.max(Math.trunc(Number(input.limit)) || 30, 1), MAX_PAGE);
            const offset = Math.max(Math.trunc(Number(input.offset)) || 0, 0);
            const id = typeof input.id === 'string' ? input.id : '';
            // 沒匯入指令碼時什麼都不請求：歷史和歌單裡留著的歌也一樣（client 的 getAvailability 讓宿主不來問，這裡自己也守著）。
            const { platform, active } = await library.state();
            if (!active || !platform) throw new CatalogError('unavailable', 'no script is imported');
            if (operation === 'tracks') return catalog.tracks(id, limit, offset);
            if (operation === 'song') return catalog.song(id);
            const query = typeof input.query === 'string' ? input.query.trim().slice(0, 200) : '';
            if (operation === 'charts') return catalog.charts(platform);
            if (!query) return { items: [], hasMore: false };
            if (operation === 'searchSongs') return catalog.searchSongs(platform, query, limit, offset);
            if (operation === 'searchPlaylists') return catalog.searchPlaylists(platform, query, limit, offset);
            if (operation === 'searchAlbums') return catalog.searchAlbums(platform, query, limit, offset);
            throw new CatalogError('unsupported', `unknown operation ${String(operation)}`);
        },

        async audio(song: FoliumSourceSong, quality: FoliumSourceAudioQuality) {
            const parsed = parseSongId(idOf(song));
            if (!parsed) throw new CatalogError('unsupported', 'not a song of this source');
            const { script, record } = await activeScript();
            const support = record.sources[parsed.platform];
            if (!support) throw new CatalogError('unsupported', `the script does not serve ${parsed.platform}`);
            const lxQuality = pickLxQuality(QUALITY_TO_LX[quality] ?? '320k', support.qualities);
            if (!lxQuality) throw new CatalogError('unsupported', 'the script names no quality');
            const answer = await sandbox.call(script, {
                source: parsed.platform,
                action: 'musicUrl',
                info: { type: lxQuality, musicInfo: buildMusicInfo(parsed.platform, parsed.nativeId, song) },
            });
            const url = checkedMediaUrl(answer);
            // 字面上就是本機或內網的當場報出來，不等到播放器來取流才 502。
            const target = new URL(url);
            const host = target.hostname.replace(/^\[|\]$/g, '');
            const reason = hostnameBlockReason(host);
            if (reason && !allow(host, Number(target.port || (target.protocol === 'https:' ? 443 : 80)))) throw new EgressBlockedError(reason, host);
            const token = crypto.randomBytes(18).toString('base64url');
            const expiresAt = Date.now() + STREAM_TTL_MS;
            streams.set(token, { url, expiresAt });
            while (streams.size > MAX_STREAMS) streams.delete(streams.keys().next().value as string);
            return {
                url: `${api.media.url('stream', `${parsed.platform}/${lxQuality}/${encodeURIComponent(parsed.nativeId)}`)}?once=${token}`,
                quality: LX_TO_QUALITY[lxQuality],
                expiresAt,
            };
        },

        async lyric(song: FoliumSourceSong) {
            const parsed = parseSongId(idOf(song));
            if (!parsed) return null;
            const state = await library.state();
            // 沒匯入指令碼時不聯網，公開介面的歌詞也不取。
            if (!state.active) return null;
            // 指令碼聲明瞭 lyric 的用指令碼的（酷狗、QQ 只有這條路），否則用公開介面的；指令碼答不上也退回公開介面。
            if (state.active?.sources[parsed.platform]?.actions.includes('lyric')) {
                try {
                    const { script } = await activeScript();
                    const answer = await sandbox.call(script, {
                        source: parsed.platform,
                        action: 'lyric',
                        info: { type: null, musicInfo: buildMusicInfo(parsed.platform, parsed.nativeId, song) },
                    }) as { lyric?: unknown; tlyric?: unknown; rlyric?: unknown } | null;
                    const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.slice(0, 1_000_000) : '');
                    if (answer && text(answer.lyric)) {
                        return {
                            lyric: text(answer.lyric),
                            ...(text(answer.tlyric) ? { translation: text(answer.tlyric) } : {}),
                            ...(text(answer.rlyric) ? { romanization: text(answer.rlyric) } : {}),
                        };
                    }
                } catch (error) {
                    log('the script gave no lyric', error);
                }
            }
            return catalog.lyric(song.id);
        },
    };

    for (const [name, handler] of Object.entries(handlers)) {
        api.rpc.handle(name, async (...args: unknown[]): Promise<RpcResult<unknown>> => {
            try {
                return { ok: true, data: await handler(...args as never[]) };
            } catch (error) {
                return failure(error);
            }
        });
    }

    // 宿主只把 GET 交過來。失敗不帶正文：呼叫方會把收到的正文當成這首歌的音訊存起來。
    const CORS = { 'access-control-allow-origin': '*' };
    const MAX_STREAM_BYTES = LIMITS.maxStreamBytes;
    // 正在轉發的音訊流，和各自最近一次被讀的時刻。
    const forwarding = new Map<Readable, number>();
    api.media.serve('stream', async (read) => {
        const entry = streams.get(Object.hasOwn(read.query, 'once') ? read.query.once : '');
        if (!entry || entry.expiresAt < Date.now()) return { status: 410, headers: CORS, body: '' };
        try {
            const answer = await audioEgress.open({
                url: entry.url,
                headers: { 'accept-encoding': 'identity', ...(read.range ? { range: read.range } : {}) },
                timeoutMs: 20_000,
            });
            const type = (answer.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
            const length = Number(answer.headers['content-length']);
            // 取不到的歌有的平臺回一張網頁（200）：那不是音訊。只認音訊、影片容器和沒說型別的二進位制；大得離譜的也不要。
            const isMedia = type === '' || type.startsWith('audio/') || type.startsWith('video/') || type === 'application/octet-stream' || type === 'application/ogg';
            if ((answer.statusCode !== 200 && answer.statusCode !== 206) || !isMedia || (Number.isFinite(length) && length > MAX_STREAM_BYTES)) {
                answer.stream.destroy();
                return { status: answer.statusCode === 416 ? 416 : 502, headers: CORS, body: '' };
            }
            const headers: Record<string, string> = {
                ...CORS, 'content-type': type || 'application/octet-stream', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff',
            };
            for (const name of ['content-length', 'content-range']) {
                if (answer.headers[name]) headers[name] = answer.headers[name];
            }
            // 滿了就關掉最久沒人讀的那條：正在放的那首一直有人讀，被丟下的（播放器沒告訴我們它不要了的）才會排到最前。
            while (forwarding.size >= LIMITS.maxStreams) {
                const [stale] = [...forwarding.entries()].reduce((oldest, each) => (each[1] < oldest[1] ? each : oldest));
                forwarding.delete(stale);
                stale.destroy(new Error('too many audio streams at once'));
            }
            const body = guardStream(answer.stream, {
                maxBytes: MAX_STREAM_BYTES,
                idleMs: LIMITS.streamIdleMs,
                onRead: () => { forwarding.set(body, performance.now()); },
                onClose: (reason) => {
                    forwarding.delete(body);
                    if (reason === 'idle' || reason === 'too-large') log(`audio stream cut (${reason})`);
                },
            });
            forwarding.set(body, performance.now());
            return { status: answer.statusCode, headers, body };
        } catch (error) {
            log('audio stream failed', error instanceof EgressBlockedError ? error.message : error);
            // 太快了的讓播放器稍後再來，別的照取不到算。
            return { status: error instanceof RateLimitedError ? 429 : 502, headers: CORS, body: '' };
        }
    });
}
