// src/library/core/collection/albumDuration.ts
// 專輯總時長（集合描述的 albumDuration，單位秒）的寫法：網格資訊面板和 Bravais 專輯海報共用。
// 現在只有 Navidrome 寫這個欄位（Subsonic 的 album.duration 就是秒）；以前按「大於 10000 當毫秒」猜單位，
// 超過約 2 小時 47 分的專輯會顯示成十幾秒。

/** 專輯總時長：不足一小時寫 m:ss，否則 h:mm:ss；沒有或不是正數時為空串。 */
export const formatAlbumDuration = (durationSeconds?: number): string => {
    if (!durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return '';
    const totalSeconds = Math.round(durationSeconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
};
