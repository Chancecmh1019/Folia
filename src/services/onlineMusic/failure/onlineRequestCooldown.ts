import type { OnlineProviderId } from '../../../types/onlineMusic';
import type { OnlineFailure } from './onlineFailureCase';

// src/services/onlineMusic/failure/onlineRequestCooldown.ts
// 平臺要求稍後再試之後，這個平臺的播放地址先不再去要（只記在這一次執行裡）。平臺說了等多久時，到點之前
// 用的人點歌和預取都不要；沒說多久時只讓預取先停 30 秒，用的人自己點的歌照樣去要一次。平臺的服務出了錯
// （連不上，帶著 5xx）時也只讓預取先停 30 秒。

export const MAX_ONLINE_COOLDOWN_MS = 600_000;
export const PREFETCH_BACKOFF_MS = 30_000;

type CooldownEntry = {
    playUntil: number;
    prefetchUntil: number;
};

const cooldowns = new Map<OnlineProviderId, CooldownEntry>();

/**
 * 記下一次要地址的失敗：只有「要求稍後再試」和服務出錯才記。`fromCooldown`：這次失敗就是冷卻期裡沒去要的那一次，
 * 不再延長冷卻。
 */
export const noteOnlineRequestCooldown = (shown: OnlineFailure, fromCooldown = false, now: number = Date.now()): void => {
    const providerId = shown.providerId;
    const serviceFailed = shown.case === 'unreachable' && (shown.facts.httpStatus ?? 0) >= 500;
    if (fromCooldown || !providerId || (shown.case !== 'retry-later' && !serviceFailed)) return;

    const entry = cooldowns.get(providerId) ?? { playUntil: 0, prefetchUntil: 0 };
    const wait = shown.facts.retryAfterMs;
    if (shown.case === 'retry-later' && typeof wait === 'number' && Number.isFinite(wait) && wait > 0) {
        entry.playUntil = Math.max(entry.playUntil, now + Math.min(wait, MAX_ONLINE_COOLDOWN_MS));
    } else {
        entry.prefetchUntil = Math.max(entry.prefetchUntil, now + PREFETCH_BACKOFF_MS);
    }
    cooldowns.set(providerId, entry);
};

/** 這個平臺還要等多久才能再要地址；點歌的冷卻也擋住預取，預取的退讓不擋點歌。不用等時回 null。 */
export const onlineRequestCooldown = (
    providerId: OnlineProviderId,
    scope: 'play' | 'prefetch',
    now: number = Date.now(),
): { remainingMs: number } | null => {
    const entry = cooldowns.get(providerId);
    if (!entry) return null;
    if (entry.playUntil <= now && entry.prefetchUntil <= now) {
        cooldowns.delete(providerId);
        return null;
    }
    const until = scope === 'play' ? entry.playUntil : Math.max(entry.playUntil, entry.prefetchUntil);
    return until > now ? { remainingMs: until - now } : null;
};

/** 清掉全部冷卻（測試用）。 */
export const resetOnlineRequestCooldowns = (): void => {
    cooldowns.clear();
};
