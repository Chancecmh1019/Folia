import { OnlineProviderError } from '../../../types/onlineMusic';

// src/services/onlineMusic/failure/onlineRequestLimit.ts
// 要一首歌的播放地址、讀一個集合的歌曲的請求，自己沒有時限的那些在這裡得到一個：到點沒有回答就算連不上，
// 不然丟包的網路上「正在載入」會一直掛著。哪些請求用它、時限多長，由各平臺的 transport 自己決定：時限要比
// 那個平臺的後端自己最慢的正常回答還長，原因寫在那裡。這裡不認識任何平臺。
// 登入的請求另有它們的時限（packages/folium-source-kit 的 loginRequestLimit.ts），取消登入時只放掉那些。

// 請求在時限內沒有回答。它是 network 的錯，onlineFailureCase.ts 把它分成「連不上」。
export class OnlineRequestTimeout extends OnlineProviderError {
    constructor(limitMs: number) {
        super('network', `The request was not answered in ${limitMs / 1000} s`);
        this.name = 'OnlineRequestTimeout';
    }
}

/**
 * 給一個請求加上 `limitMs` 的時限。`run` 拿到的 signal 交給 fetch：到點時請求被中止，並以 OnlineRequestTimeout
 * 失敗。在時限內有了結果的，成功和失敗都原樣交出去。
 */
export const withOnlineRequestLimit = <T>(run: (signal: AbortSignal) => Promise<T>, limitMs: number): Promise<T> => {
    const controller = new AbortController();
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new OnlineRequestTimeout(limitMs));
            controller.abort();
        }, limitMs);
        // `run` 當場拋錯也走同一條路：以它的錯失敗，計時器清掉。
        new Promise<T>(settle => settle(run(controller.signal))).then(resolve, reject).finally(() => clearTimeout(timer));
    });
};
