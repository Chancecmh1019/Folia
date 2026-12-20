import { isQqError, qqEnv, readQqStoredSession } from './qqEnv';
import { hasQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqSessionRefresh.ts
// 會話的續期。Serverless 的會話（sealed）就裝在 token 裡，大約 3 天到期；
// 後端的 `POST /login/refresh` 在離到期不到 6 小時時會換一個新 token（rotated: true），從第一次掃碼算起最多續到 30 天。
// 不續的話就是 3 天左右要重掃一次。桌面版、Docker 這類 stored 後端在同一個 token 下靜默續期（回答 rotated: false），
// 但只在離到期不到 6 小時、又正好有請求進來時續：那 6 小時裡一個請求都沒有，會話就到期被刪了。所以對它也照樣每小時問一次。

// 隔多久問一次。離到期 6 小時以上時後端不會去找 QQ，問一次很便宜；一小時一次足夠趕上那 6 小時的視窗。
export const QQ_SESSION_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

const SESSION_COOKIE_NAME = 'qqmusic_session';

let timer: ReturnType<typeof setInterval> | null = null;
let lastAttemptAt = 0;
let running: Promise<void> | null = null;
// 後端沒有這條路由（舊版本）：一個頁面的生命週期裡不會變，探到 404 就不再問。
let routeMissing = false;

const storedSession = (): string => readQqStoredSession();

const refreshOnce = async (): Promise<void> => {
    if (routeMissing || !hasQqSession()) return;
    const sent = storedSession();
    lastAttemptAt = Date.now();
    try {
        const response = await requestQq<any>('login_refresh', {}, {});
        const data = response?.data;
        if (data?.rotated !== true) return;
        const token = typeof data.token === 'string' ? data.token.trim() : '';
        // 等回答的這段時間裡退出了或換了賬號：新 token 是剛才那個會話的，不能蓋掉現在存的。
        if (!token || /[;\s]/.test(token) || storedSession() !== sent) return;
        qqEnv().pageStore('qq').set('cookie', `${SESSION_COOKIE_NAME}=${token}`);
        console.info('[QQProvider] session-refresh:rotated');
    } catch (error) {
        if (isQqError(error, 'unsupported')) {
            routeMissing = true;
            return;
        }
        // 舊 token 照原來的到期時間還能用，這次沒續上只是等下一次。401 時會話也不馬上清：transport 問一次 login_status，由它說了算。
        console.warn('[QQProvider] session-refresh:failed', error);
    }
};

/** 問一次續期；同一時間只有一個請求在路上。 */
export const refreshQqSession = (): Promise<void> => {
    running ??= refreshOnce().finally(() => { running = null; });
    return running;
};

/**
 * 確認登入還在之後呼叫：距上次問超過一個間隔就馬上問一次，並開始每個間隔問一次；會話沒了就停。
 * 不看會話存法：sealed 與 stored 都要在到期前問到（見檔案開頭）；沒有這條路由的舊後端第一次就探到 404，之後不再問。
 * 讀賬號的時機（啟動、回到視窗）會反覆呼叫它，重複呼叫不會多發請求。
 */
export const keepQqSessionFresh = (): void => {
    if (!timer) {
        timer = setInterval(() => {
            if (!hasQqSession()) {
                stopQqSessionRefresh();
                return;
            }
            void refreshQqSession();
        }, QQ_SESSION_REFRESH_INTERVAL_MS);
    }
    if (Date.now() - lastAttemptAt >= QQ_SESSION_REFRESH_INTERVAL_MS) void refreshQqSession();
};

/** 退出登入時停掉定時續期。 */
export const stopQqSessionRefresh = (): void => {
    if (timer) clearInterval(timer);
    timer = null;
    lastAttemptAt = 0;
};

/** 測試用：模組級狀態跨用例要能清掉。 */
export const resetQqSessionRefresh = (): void => {
    stopQqSessionRefresh();
    running = null;
    routeMissing = false;
};
