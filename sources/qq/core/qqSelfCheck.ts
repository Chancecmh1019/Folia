import type { FoliumSourceSelfCheck } from '@folia/folium';
import { isQqDesktop, qqEnv } from './qqEnv';

// sources/qq/core/qqSelfCheck.ts
// QQ 掃碼登入的自檢（auth@1.runLoginSelfCheck）。桌面版問 main 入口（rpc `selfCheck` → api.diagnostics.selfCheck：本地後端、
// 代理、DNS、分協議族的 TCP / TLS、HTTPS，宿主補憑據儲存庫）；網頁版瀏覽器做不了這些，只檢查配置的遠端 API 能不能連上
// （宿主 src/services/onlineMusic/loginSelfCheck.ts 的網頁版那一半，搬來的）。QQ 的登入態只經系統鑰匙串加密儲存
// （main/qqAuthSessionRepository.cjs），所以結果帶 keepsSignInEncrypted。

const WEB_PROBE_TIMEOUT_MS = 8000;

const isLoopbackHost = (hostname: string): boolean => (
    hostname === 'localhost' || hostname.endsWith('.localhost') || /^127\./.test(hostname) || hostname === '[::1]' || hostname === '::1'
);

const MOBILE_UA = /Android|iPhone|iPad|iPod/i;

/**
 * API 地址指向本機卻不可能有 API 服務：頁面不在本機上，或者跑在手機上。常見於照抄 .env.example 的
 * http://localhost:3000 再部署或打包。這時 no-cors 探測可能拿到本機別的服務的不透明響應，被當成可達，所以先單獨判斷。
 */
const isMisplacedLoopbackApi = (remoteBase: string): boolean => {
    if (typeof window === 'undefined') return false;
    try {
        const api = new URL(remoteBase, window.location.href);
        if (!isLoopbackHost(api.hostname)) return false;
        const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
        return !isLoopbackHost(window.location.hostname) || MOBILE_UA.test(userAgent);
    } catch {
        return false;
    }
};

// no-cors 請求只要拿到任何響應（哪怕是不透明的）就說明遠端可達；網路層失敗才會拋 TypeError。
const probeRemoteApi = async (remoteBase: string): Promise<FoliumSourceSelfCheck> => {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEB_PROBE_TIMEOUT_MS);
    let probe: { ok: boolean; httpStatus: number | null; durationMs: number; error: { code: string | null; message: string } | null };
    try {
        if (isMisplacedLoopbackApi(remoteBase)) {
            throw Object.assign(new Error('API address points to this device (localhost); no API service runs here'), { code: 'ELOOPBACK' });
        }
        const response = await fetch(`${remoteBase.replace(/\/$/, '')}/`, { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
        probe = { ok: true, httpStatus: response.status || null, durationMs: Date.now() - startedAt, error: null };
    } catch (error) {
        probe = {
            ok: false,
            httpStatus: null,
            durationMs: Date.now() - startedAt,
            error: {
                code: error instanceof DOMException && error.name === 'AbortError'
                    ? 'ETIMEDOUT'
                    : (error as { code?: unknown } | null)?.code === 'ELOOPBACK' ? 'ELOOPBACK' : null,
                message: error instanceof Error ? error.message : String(error),
            },
        };
    } finally {
        clearTimeout(timer);
    }
    return {
        runtime: 'web',
        startedAt,
        durationMs: Date.now() - startedAt,
        backend: { status: 'remote', port: null, error: null, probe, url: remoteBase },
        proxy: null,
        hosts: [],
    };
};

/** 此刻能不能自檢：桌面版總能；網頁版要配置了遠端 API。 */
export const canRunQqSelfCheck = (): boolean => isQqDesktop() || Boolean(qqEnv().web?.apiBase.trim());

/** 跑一次自檢；沒有可檢查的物件時返回 null。自己不拋錯：失敗寫進結果裡（桌面版問不到 main 入口時是 null）。 */
export const runQqSelfCheck = async (): Promise<FoliumSourceSelfCheck | null> => {
    let result: FoliumSourceSelfCheck | null;
    if (isQqDesktop()) {
        try {
            result = await qqEnv().call<FoliumSourceSelfCheck | null>('selfCheck');
        } catch (error) {
            console.warn('[QQProvider] self-check:failed', error);
            return null;
        }
    } else {
        const remoteBase = qqEnv().web?.apiBase.trim() ?? '';
        if (!remoteBase) return null;
        result = await probeRemoteApi(remoteBase);
    }
    return result && { ...result, keepsSignInEncrypted: true };
};
