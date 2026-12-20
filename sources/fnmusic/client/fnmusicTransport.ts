import type { FoliumSourceError, FoliumSourceErrorCode, FoliumSourceErrorDetails } from '@folia/folium';

// sources/fnmusic/client/fnmusicTransport.ts
// 飛牛音樂（飛牛 fnOS 官方音樂伺服器）的請求：經 folium.rpc 交給 main 入口（main/index.ts 登記的 `request`），那邊的
// 橋連使用者的 NAS。
//
// 協議說明：見模組 README（遷自 docs/fnmusic-protocol.md）：
//  - 基礎路徑 {origin}/music/api/v1{path}
//  - 登入 POST /music/api/v1/user/password-login {username, password: sha256(password)}
//    → 響應 {userToken, user}；認證通過 Cookie: music-token={userToken} 攜帶（不使用 authx 簽名頭）
//  - 響應信封 {code, msg, data}，code ∈ {0, 200} 為成功；code 120001 = 賬號或密碼錯誤
//  - deviceId 由主程序橋複用已存裝置或生成，視窗這邊不生成（避免每次登入註冊新裝置）
//
// 安全約定：伺服器地址與憑據（token / 密碼）全部由主程序加密儲存，視窗只發操作（login/request/stream/getStatus），
// 不讀寫 localStorage，也不在 URL 裡攜帶 base/token。

export interface FnMusicBridgeStatus {
    available: boolean;
    configured: boolean;
    authenticated: boolean;
    base: string | null;
    username: string | null;
    /** 登入答覆裡 user 的 guid 和暱稱（登入時存下）。 */
    userId: string | null;
    nickname: string | null;
}

type FnMusicBridgeResult =
    | { ok: true; data: unknown; status?: number }
    | { ok: false; status?: number; error?: { code?: string | number; message?: string } };

/** What the transport needs of the host: the main entry, and the host's errors. activate (index.ts) hands it in. */
export interface FnMusicTransportEnv {
    call<T>(name: string, ...args: unknown[]): Promise<T>;
    error(code: FoliumSourceErrorCode, message: string, details?: FoliumSourceErrorDetails): FoliumSourceError;
}

let env: FnMusicTransportEnv | null = null;

/** Connects the transport to the host; the last one given is used. */
export const connectFnMusicTransport = (next: FnMusicTransportEnv): void => {
    env = next;
};

const host = (): FnMusicTransportEnv => {
    if (!env) throw new Error('[FnMusic] the transport is not connected (activate has not run)');
    return env;
};

/** A field as text: strings as they are, numbers too (ids may come as numbers); anything else is empty. */
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

/** An error of the host's with the code the login form and the failure rules read. */
export const fnMusicError = (code: FoliumSourceErrorCode, message: string, cause?: unknown): FoliumSourceError => (
    host().error(code, message, cause === undefined ? undefined : { cause })
);

// Where the bridge itself failed (the main entry threw, or is not there) the error goes up as it is, as the IPC call's
// did before the migration: the login form shows its generic failure. Calling it `network` would send the listener off
// to check the server address, and nothing is wrong with that; the NAS's own unreachability comes back as an answer
// ({ ok: false, error.code: 'network' }), not as a throw.
const call = (operation: string, params: Record<string, unknown>): Promise<FnMusicBridgeResult> => (
    host().call<FnMusicBridgeResult>('request', operation, params)
);

/** 橋狀態（base/username 供登入狀態讀）；讀不到回 null。 */
export const fnMusicBridgeStatus = async (): Promise<FnMusicBridgeStatus | null> => {
    try {
        const result = await host().call<FnMusicBridgeResult>('request', 'getStatus', {});
        if (!result.ok || !result.data) return null;
        return result.data as FnMusicBridgeStatus;
    } catch {
        return null;
    }
};

const bridgeError = (result: FnMusicBridgeResult & { ok: false }, operation: string): FoliumSourceError => {
    const msg = result.error?.message || `飛牛音樂：${operation} 失敗`;
    const code = text(result.error?.code);
    const status = result.status ?? 0;
    // 鑑權類失敗（HTTP 401/403 或業務碼 401/403）：token 過期/失效，介面應提示重新登入。
    if (status === 401 || status === 403 || code === '401' || code === '403' || code === 'auth-required') {
        return fnMusicError('auth-required', `飛牛音樂的登入已失效（HTTP ${result.status}）。請重新登入。`);
    }
    // 飛牛音樂介面業務碼：120001 = 賬號或密碼錯誤（NAS 賬號與音樂獨立賬號是兩套體系，提示使用者核對）。
    // 對映為 auth-required：登入表單的 errors 據此顯示「賬號或密碼錯誤」類提示。
    if (code === '120001') {
        return fnMusicError('auth-required', `帳號或密碼不正確（HTTP ${result.status}）。飛牛支援 NAS 帳號與獨立音樂帳號，請確認您使用了正確的帳號類型。`);
    }
    if (code === 'network') return fnMusicError('network', msg);
    // 填的伺服器地址不成形（主程序規範化之後仍不是 http/https 地址）：登入表單據此提示改地址。
    if (code === 'invalid-base') return fnMusicError('unavailable', msg);
    // 主程序沒有儲存的伺服器與 token：沒有登入（或系統加密不可用、重啟後丟了），要重新登入。
    if (code === 'unconfigured') return fnMusicError('auth-required', msg);
    if (code && !Number.isNaN(Number(code))) {
        return fnMusicError('invalid-response', `飛牛音樂的 ${operation} 操作失敗（代碼 ${code}，HTTP ${result.status}）：${msg}`);
    }
    return fnMusicError('invalid-response', msg);
};

/** 發一次請求。path 為完整 API 路徑（如 /music/api/v1/album/list）；伺服器與憑據由主程序配置提供。 */
export async function fnmusicRequest(
    path: string,
    params?: Record<string, string | number | boolean | undefined>,
    options?: { method?: 'GET' | 'POST'; body?: Record<string, unknown> },
): Promise<unknown> {
    const result = await call('request', { path, method: options?.method ?? 'GET', params, body: options?.body });
    if (!result.ok) throw bridgeError(result, path);
    return result.data;
}

/** 播放地址：主程序回媒體路由 stream 的地址（路由即時轉發，URL 不帶憑據）。回的是原始檔案，不分音質。 */
export async function fnMusicStreamSource(trackId: string): Promise<string> {
    const result = await call('stream', { trackId });
    if (!result.ok) throw bridgeError(result, 'track/stream');
    const url = text((result.data as { url?: unknown } | null)?.url);
    if (!url) throw fnMusicError('not-playable', '飛牛音樂未提供播放網址。');
    return url;
}

// The mod's media route for covers (main/index.ts: api.media.serve('cover')). The client has no api.media.url, so the
// address is written out here, in the form the host documents (folia-mod://<mod id>/_media/<name>…). It stays the
// same across restarts, so a song keeps it; the route adds the sign-in when it is read.
const COVER_ROUTE = 'folia-mod://fnmusic/_media/cover';

/** 封面地址：歌曲只攜帶 coverId，地址在歸一化時生成。 */
export function fnMusicCoverUrl(coverId: string, size = 600): string {
    if (!coverId) return '';
    const q = new URLSearchParams({ coverId, size: String(size) });
    return `${COVER_ROUTE}?${q.toString()}`;
}

/**
 * 登入：POST /music/api/v1/user/password-login（密碼 SHA-256 由主程序完成）。
 * 成功後憑據由主程序加密儲存，本函式只返回使用者資訊（不含 token）。
 */
export async function fnMusicLogin(config: { base: string; username: string; password: string }): Promise<{ user: unknown }> {
    const result = await call('login', config);
    if (!result.ok) throw bridgeError(result, 'user/password-login');
    const data = result.data as { user?: unknown } | null;
    if (!data?.user) throw fnMusicError('invalid-response', '飛牛音樂的登入回應缺少使用者資訊。');
    return { user: data.user };
}

/** 登出：主程序調登出介面並清配置。 */
export async function fnMusicLogout(): Promise<void> {
    try {
        await host().call('request', 'logout', {});
    } catch {
        // 登出失敗不阻塞
    }
}
