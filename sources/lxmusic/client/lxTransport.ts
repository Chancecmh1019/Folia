import type { FoliumSourceError, FoliumSourceErrorCode, FoliumSourceErrorDetails } from '@folia/folium';

// sources/lxmusic/client/lxTransport.ts
// 洛雪音源到 main 入口的呼叫（folium.rpc）：main 入口每個呼叫回 { ok: true, data } 或 { ok: false, code, message }，
// 這裡把失敗換成宿主讀的錯誤（folium.sources.error），並記著指令碼庫的狀態（有沒有指令碼、搜哪家平臺）。

/** main 入口答的指令碼庫狀態。 */
export interface LxState {
    scripts: Array<{ id: string; name: string; version: string; author: string; fileName: string; platforms: string[] }>;
    activeId: string | null;
    /** 當前搜的平臺鍵；沒有指令碼時是 null。 */
    platform: string | null;
    /** 當前指令碼支援的平臺鍵。 */
    platforms: string[];
}

type RpcResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

/** 匯入指令碼失敗時 main 入口給的原因（`import:<原因>` 的後半截）。 */
export class LxImportFailed extends Error {
    readonly reason: string;
    constructor(reason: string, message: string) {
        super(message);
        this.name = 'LxImportFailed';
        this.reason = reason;
    }
}

export interface LxTransportEnv {
    call<T>(name: string, ...args: unknown[]): Promise<T>;
    error(code: FoliumSourceErrorCode, message: string, details?: FoliumSourceErrorDetails): FoliumSourceError;
}

// main 入口的失敗碼 → 宿主的錯誤碼。指令碼沒給出地址、給的地址被出口攔了，都是「這首歌放不了」。
const CODES: Record<string, FoliumSourceErrorCode> = {
    network: 'network',
    'invalid-response': 'invalid-response',
    unavailable: 'unavailable',
    unsupported: 'unsupported',
    blocked: 'not-playable',
    failed: 'not-playable',
};

export interface LxTransport {
    /** 調 main 入口；失敗拋宿主的錯誤。 */
    request<T>(name: string, ...args: unknown[]): Promise<T>;
}

export const createLxTransport = (env: LxTransportEnv): LxTransport => ({
    async request<T>(name: string, ...args: unknown[]): Promise<T> {
        let result: RpcResult<T>;
        try {
            result = await env.call<RpcResult<T>>(name, ...args);
        } catch (error) {
            throw env.error('unavailable', 'LX Music source backend did not answer', { cause: error });
        }
        if (result.ok) return result.data;
        if (result.code.startsWith('import:')) throw new LxImportFailed(result.code.slice('import:'.length), result.message);
        throw env.error(CODES[result.code] ?? 'invalid-response', result.message);
    },
});
