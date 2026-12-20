import type { FoliumSourceLoginFailure, FoliumSourceLoginStep } from '@folia/folium';
import { isKugouApiUnloaded, kugouTransportFailure } from './kugouFailure';

// sources/kugou/core/kugouLoginFailure.ts
// 酷狗登入失敗時交給登入視窗的事實。酷狗自己的錯誤是什麼意思，只在這裡說。

// 登入的某一步拋了錯（都出自 kugouTransport.ts 的 transport）。
export const describeKugouLoginFailure = (_step: FoliumSourceLoginStep, error: unknown): FoliumSourceLoginFailure | null => {
    // Web 端的請求是裸 fetch：連不上時它拋 TypeError。
    if (error instanceof TypeError) return { case: 'unreachable' };
    // 主程序沒能載入 KuGouMusicApi：登入視窗重啟不了它，只能重來。
    if (isKugouApiUnloaded(error)) return { case: 'local-service-unavailable' };
    const facts = kugouTransportFailure(error);
    // 網頁版沒有配置 KuGouMusicApi 的地址：登入視窗沒有這一種情況，說原因不明。
    if (facts?.case === 'not-configured') return { ...facts, case: 'unknown' };
    return facts as FoliumSourceLoginFailure | null;
};

// login_qr_check 回了 0 到 4 之外的狀態：把酷狗的狀態和原話交出去，有哪樣交哪樣。
export const kugouCheckFailure = (status: number, message: string): FoliumSourceLoginFailure => ({
    ...(Number.isFinite(status) ? { code: String(status) } : {}),
    ...(message ? { message } : {}),
});
