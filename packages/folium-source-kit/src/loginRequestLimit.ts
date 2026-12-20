// packages/folium-source-kit/src/loginRequestLimit.ts
// 登入要發的請求裡，自己沒有時限的那些在這裡得到一個：20 秒沒有回答就算失敗。
// 哪些請求用它，由各平臺的 transport 自己決定；這裡不認識任何平臺。

export const LOGIN_REQUEST_LIMIT_MS = 20_000;

// 請求在時限內沒有回答。宿主的 src/services/onlineMusic/login/loginFailureCase.ts 把它分成「沒有回應」。
export class LoginRequestTimeout extends Error {
    constructor() {
        super(`The sign-in request was not answered in ${LOGIN_REQUEST_LIMIT_MS / 1000} s`);
        this.name = 'LoginRequestTimeout';
    }
}

/**
 * 是不是登入請求的超時。按名字認，不用 instanceof：kit 會被打進每個音源模組各自的 bundle，模組裡丟擲的是它
 * 那一份的 LoginRequestTimeout，宿主那一份的 instanceof 認不出它。
 */
export const isLoginRequestTimeout = (error: unknown): boolean => error instanceof Error && error.name === 'LoginRequestTimeout';

// 還在計時的請求各自的計時器。
const limits = new Set<ReturnType<typeof setTimeout>>();

/**
 * 給登入的一個請求加上時限。`run` 拿到的 signal 交給 fetch：到點時請求被中止，並以 LoginRequestTimeout
 * 失敗；不認 signal 的請求（IPC）到點後只是不再等它。在時限內有了結果的，成功和失敗都原樣交出去。
 */
export const withLoginRequestLimit = <T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const controller = new AbortController();
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            limits.delete(timer);
            reject(new LoginRequestTimeout());
            controller.abort();
        }, LOGIN_REQUEST_LIMIT_MS);
        limits.add(timer);
        // `run` 當場拋錯也走同一條路：以它的錯失敗，計時器清掉。
        new Promise<T>(settle => settle(run(controller.signal))).then(resolve, reject).finally(() => {
            clearTimeout(timer);
            limits.delete(timer);
        });
    });
};

// 登入被取消或者重新開始時呼叫：此刻還在計時的登入請求（應用裡同時只有一次登入）都不再計時，
// 請求本身不中止，照原樣跑完——晚到的二維碼會話仍然要還給後端。這之後才發出去的請求照常計時、到點中止。
export const dropLoginRequestLimits = (): void => {
    limits.forEach(timer => clearTimeout(timer));
    limits.clear();
};
