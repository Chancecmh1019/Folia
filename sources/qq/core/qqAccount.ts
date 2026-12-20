import type { FoliumSourceUser } from '@folia/folium';
import { requestQq } from './qqTransport';

// sources/qq/core/qqAccount.ts
// QQ 音樂賬號的兩樣補充資料（qq-music-api 3.3.3）：會員等級，和喜歡清單沒讀完整時逐首確認的紅心。

// `/user/vip` 的三級會員換成 FoliumSourceUser.vipType：免費 0、綠鑽 1、超級會員 2。判斷不出來（unknown）不填，不當成免費。
const QQ_VIP_TYPES: Readonly<Record<string, number>> = { free: 0, green: 1, super: 2 };

// 登入狀態最多為會員等級等這麼久；沒讀完的接著讀，讀到了下一次檢查就有。
const VIP_WAIT_MS = 3_000;
// 讀到過的賬號的等級（判斷不出來的記成沒有等級）：一個賬號這次執行裡只讀一次。沒有賬號 id 的不記，每次檢查都讀。
const vipKnown = new Map<string, { vipType?: number }>();
// 正在讀的賬號：等不及的那次檢查之後，下一次檢查接著等同一個請求，不再發一個。
const vipReading = new Map<string, Promise<void>>();

/** 測試與重置執行時快取用：忘掉讀到過的等級。 */
export const resetQqVipMemory = (): void => {
    vipKnown.clear();
    vipReading.clear();
};

const readVipType = (account: string): Promise<void> => {
    const reading = vipReading.get(account);
    if (reading) return reading;
    const settle = async (): Promise<void> => {
        try {
            const response = await requestQq<any>('user_vip');
            const level = String(response?.vipLevel);
            const vipType = Object.hasOwn(QQ_VIP_TYPES, level) ? QQ_VIP_TYPES[level] : undefined;
            console.info('[QQProvider] vip-level', { level: vipType === undefined ? 'unknown' : level });
            // 讀的時候記憶被清掉了（resetQqVipMemory）：這次的結果不再算數。
            if (account && vipReading.get(account) === read) vipKnown.set(account, vipType === undefined ? {} : { vipType });
        } catch (error) {
            // 讀不到不記：下一次登入檢查再讀。
            console.warn('[QQProvider] vip-level:failed', error);
        }
    };
    const read: Promise<void> = settle().finally(() => {
        if (vipReading.get(account) === read) vipReading.delete(account);
    });
    vipReading.set(account, read);
    return read;
};

/**
 * 補上會員等級。一個賬號只讀一次、記住；登入狀態最多等 VIP_WAIT_MS，慢了或讀不到就用這個賬號上次讀到的
 * （沒讀到過就沒有），下一次檢查再讀。讀不到只是少了等級，不影響登入。
 */
export const withQqVipType = async (user: FoliumSourceUser): Promise<FoliumSourceUser> => {
    const account = String(user.id ?? '');
    if (!vipKnown.has(account)) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const slow = new Promise<'slow'>(resolve => { timer = setTimeout(() => resolve('slow'), VIP_WAIT_MS); });
        const answer = await Promise.race([readVipType(account), slow]);
        clearTimeout(timer);
        if (answer === 'slow') console.info('[QQProvider] vip-level:slow', { waitedMs: VIP_WAIT_MS });
    }
    const vipType = vipKnown.get(account)?.vipType;
    return vipType === undefined ? user : { ...user, vipType };
};

/**
 * 這幾首歌是不是紅心（一次一個請求，按 songmid 問）。只在喜歡清單沒讀完整時才被問到（宿主的 account/likedChecks.ts）。
 * 後端說 `unknown` 的、和沒有 songmid 的歌（mediaId 退成了數字 id）都不回答，不當成「沒喜歡」。
 */
export const areQqSongsLiked = async (ids: string[]): Promise<Record<string, boolean>> => {
    const mids = [...new Set(ids.map(id => String(id).trim()).filter(id => id && !/^\d+$/.test(id)))];
    if (mids.length === 0) return {};
    const response = await requestQq<any>('user_subscription_status', { type: 'song', ids: mids.join(',') });
    const answer: Record<string, boolean> = {};
    for (const item of Array.isArray(response?.items) ? response.items : []) {
        const id = String(item?.id ?? '');
        if (!mids.includes(id)) continue;
        if (item.status === 'subscribed') answer[id] = true;
        else if (item.status === 'not-subscribed') answer[id] = false;
    }
    return answer;
};
