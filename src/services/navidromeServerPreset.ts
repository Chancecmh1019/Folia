import type { NavidromeConfig } from '../types/navidrome';
import {
    clearNavidromeServerProfile,
    getNavidromeConfig,
    getNavidromeConfigOrigin,
    hasNavidromeEnabledPreference,
    hashPassword,
    isNavidromeServerPresetDismissed,
    saveNavidromeConfig,
    setNavidromeEnabled,
} from './navidromeService';

// src/services/navidromeServerPreset.ts
// Docker 部署可以在 backend 預置一組 Navidrome 憑據（NAVIDROME_URL / _USERNAME / _PASSWORD），
// 新開啟的瀏覽器自動登入，不用每臺裝置各填一遍。
//
// 優先順序：瀏覽器裡手動填的配置 > 服務端預置。預置只在這幾種情況下寫入：
//   - 瀏覽器裡沒有配置，且使用者沒在這裡清除過；
//   - 現有配置本來就是預置寫入的（管理員改了密碼或地址時跟上）；
//   - 使用者在設定頁點了「恢復使用伺服器預置」。
//
// 啟動時由 bootstrap 在 React 渲染之前呼叫 bootNavidromeServerPreset：曲庫概覽、恢復播放、
// 設定頁都在掛載時讀一次配置，預置晚到一步它們就會拿著舊配置或空配置跑完。

type NavidromeServerPreset = {
    serverUrl: string;
    username: string;
    password: string;
};

export type NavidromePresetApplyResult = 'applied' | 'updated' | 'skipped';

const PRESET_ENDPOINT = '/api/navidrome-preset';
// 啟動最多為預置擋首屏這麼久。區域網正常幾十毫秒；等不到就照常啟動，下次開啟再套用。
// 只是啟動不再等，請求本身不中止：設定頁之後還能拿到同一個結果。
export const NAVIDROME_PRESET_BOOT_TIMEOUT_MS = 1500;
// 請求本身的上限。請求被共享，不設上限的話一個掛住的請求會卡住之後所有呼叫。
const NAVIDROME_PRESET_REQUEST_TIMEOUT_MS = 5000;

// 一次頁面生命週期只問一次：啟動和設定頁都會用到，憑據不會在會話中途變。
let presetRequest: Promise<NavidromeServerPreset | null> | null = null;

/** 只有 Docker gateway 的 runtime-config.js 帶 deployment:'docker'；Electron 和其他 Web 部署不發請求。 */
export const canUseNavidromeServerPreset = (): boolean => (
    typeof window !== 'undefined' && window.__FOLIA_RUNTIME_CONFIG__?.deployment === 'docker'
);

const requestPreset = async (): Promise<NavidromeServerPreset | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NAVIDROME_PRESET_REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(PRESET_ENDPOINT, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return null;
        const body = await response.json() as Partial<NavidromeServerPreset> & { configured?: boolean };
        if (!body.configured || !body.serverUrl || !body.username || !body.password) return null;
        return { serverUrl: body.serverUrl, username: body.username, password: body.password };
    } catch (error) {
        console.warn('[Navidrome] Failed to fetch server preset:', error);
        return null;
    } finally {
        clearTimeout(timer);
    }
};

export const fetchNavidromeServerPreset = (): Promise<NavidromeServerPreset | null> => {
    if (!canUseNavidromeServerPreset()) return Promise.resolve(null);
    if (!presetRequest) {
        presetRequest = requestPreset().then((preset) => {
            // 失敗不快取：閘道器重啟後開啟設定頁還能再試。
            if (!preset) presetRequest = null;
            return preset;
        });
    }
    return presetRequest;
};

/** 等 promise 最多 ms 毫秒，超時給 fallback；不取消 promise 本身。 */
const waitAtMost = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
};

/** 比對用的地址形態：去掉所有結尾斜槓，協議和主機名小寫、省略預設埠（交給 URL 解析）。 */
const normalizeServerUrl = (url: string): string => {
    const trimmed = url.trim().replace(/\/+$/, '');
    try {
        const parsed = new URL(trimmed);
        return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    } catch {
        return trimmed;
    }
};

export const toNavidromePresetConfig = (preset: NavidromeServerPreset): NavidromeConfig => ({
    serverUrl: preset.serverUrl.replace(/\/+$/, ''),
    username: preset.username,
    passwordHash: hashPassword(preset.password),
});

export const isSameNavidromeCredentials = (a: NavidromeConfig, b: NavidromeConfig): boolean => (
    normalizeServerUrl(a.serverUrl) === normalizeServerUrl(b.serverUrl)
    && a.username === b.username
    && a.passwordHash === b.passwordHash
);

const writePreset = (preset: NavidromeServerPreset, current: NavidromeConfig | null): void => {
    const next = toNavidromePresetConfig(preset);
    if (current?.serverUrl !== next.serverUrl || current?.username !== next.username) {
        clearNavidromeServerProfile();
    }
    saveNavidromeConfig(next, 'server');
};

/** 按上面的優先順序決定是否寫入預置。'applied' 表示這個瀏覽器第一次拿到配置。 */
export const applyNavidromeServerPreset = async (waitMs?: number): Promise<NavidromePresetApplyResult> => {
    // 先看本地：手動配置或清除過時預置註定用不上，不必為它發請求、更不必擋著首屏。
    const before = getNavidromeConfig();
    if (before ? getNavidromeConfigOrigin() !== 'server' : isNavidromeServerPresetDismissed()) return 'skipped';

    const request = fetchNavidromeServerPreset();
    const preset = await (waitMs === undefined ? request : waitAtMost(request, waitMs, null));
    if (!preset) return 'skipped';

    const current = getNavidromeConfig();
    if (current) {
        if (getNavidromeConfigOrigin() !== 'server') return 'skipped';
        if (isSameNavidromeCredentials(current, toNavidromePresetConfig(preset))) return 'skipped';
        writePreset(preset, current);
        return 'updated';
    }

    if (isNavidromeServerPresetDismissed()) return 'skipped';
    writePreset(preset, null);
    return 'applied';
};

/**
 * 渲染前呼叫：寫入預置，第一次拿到配置且使用者沒表過態時順手開啟 Navidrome。
 * 只寫 localStorage；已經按舊值初始化的 store 由呼叫方同步。
 */
export const bootNavidromeServerPreset = async (): Promise<NavidromePresetApplyResult> => {
    const result = await applyNavidromeServerPreset(NAVIDROME_PRESET_BOOT_TIMEOUT_MS);
    if (result === 'applied' && !hasNavidromeEnabledPreference()) {
        setNavidromeEnabled(true);
    }
    return result;
};

/**
 * 設定頁手動測試成功、已按手動配置儲存之後呼叫：憑據其實就是預置的話改標成預置，
 * 以後管理員改密碼時這個瀏覽器還會跟。等預置期間使用者又改了配置就不動。
 */
export const markNavidromeConfigAsPresetIfMatching = async (config: NavidromeConfig): Promise<boolean> => {
    const preset = await fetchNavidromeServerPreset();
    if (!preset || !isSameNavidromeCredentials(config, toNavidromePresetConfig(preset))) return false;
    const stored = getNavidromeConfig();
    if (!stored || getNavidromeConfigOrigin() !== 'manual' || !isSameNavidromeCredentials(stored, config)) return false;
    saveNavidromeConfig(stored, 'server');
    return true;
};

/** 設定頁「恢復使用伺服器預置」：丟掉手動配置，改回預置。拿不到預置時返回 null，不動現有配置。 */
export const restoreNavidromeServerPreset = async (): Promise<NavidromeConfig | null> => {
    const preset = await fetchNavidromeServerPreset();
    if (!preset) return null;
    writePreset(preset, getNavidromeConfig());
    return getNavidromeConfig();
};
