'use strict';

const { createSenderGuardedHandler } = require('./ipcAccessGuard.cjs');

// electron/qishuiRetiredNotice.cjs
// 內建汽水音源移除後的一次性說明（2026-12）：上游介面庫 qishui-music-api 已清空歸檔，內建汽水音源隨之刪掉
// （builtinSources.cjs 裡那一行留著、標成 retired，只給模組市場裡官方簽名的存檔版接管）。本機登入過汽水的人升級後，
// 啟動時彈一次說明，讓他們選：裝存檔版接著用（登入留著，存檔版憑受信表那一行拿到它），或者去模組市場找替代。
// 使用者作答後記下已經說過，以後不再彈；只有沒選存檔版時才清掉汽水留在主程序 electron-store 裡的登入和裝置 id。
// 沒作答（彈窗開著就退出、存檔版沒裝上）不記，下次啟動再問。沒登入過的人不彈。渲染程序那一半在 src/components/qishui-retired/。

// 汽水音源存登入和裝置 id 的兩個鍵（原來在 sources/qishui/main/session.cjs）。登入是加密後的整份會話，這裡只看在不在、刪掉，不讀內容。
const QISHUI_SESSION_KEY = 'QISHUI_SESSION_V1';
const QISHUI_DEVICE_KEY = 'QISHUI_DEVICE_ID';
// 說明已經答過：之後即使舊版本又存進汽水登入，也不再彈。
const NOTICE_SHOWN_KEY = 'QISHUI_RETIRED_NOTICE_SHOWN';
// 模組系統記的「哪個短 id 由哪個模組接管」（modSystem.cjs 的 SOURCE_CLAIMS_KEY），這裡只讀。
const SOURCE_CLAIMS_KEY = 'mods.sourceClaims';

/**
 * 還欠不欠這次說明：本機存著汽水登入、還沒答過，而且沒有模組接管著 qishui。沒走這個說明、直接從模組市場裝上存檔版並登入的人，
 * 那份登入是存檔版在用的：不彈，免得關掉說明時把它刪了。
 */
const isQishuiRetiredNoticeOwed = (store) => {
    if (store.get(NOTICE_SHOWN_KEY) === true || !store.has(QISHUI_SESSION_KEY)) return false;
    const claims = store.get(SOURCE_CLAIMS_KEY);
    const holder = claims && typeof claims === 'object' && !Array.isArray(claims) ? claims.qishui : null;
    return typeof holder !== 'string' || holder.length === 0;
};

/**
 * 使用者答了：`keepSignIn` 為 true（裝上了存檔版）時登入和裝置 id 都留著；否則先刪掉它們，再記下已答過
 * （刪的時候出錯就不記，下次啟動還會再問、再刪）。
 */
const answerQishuiRetiredNotice = (store, { keepSignIn }) => {
    const hadSession = store.has(QISHUI_SESSION_KEY);
    if (!keepSignIn) {
        store.delete(QISHUI_SESSION_KEY);
        store.delete(QISHUI_DEVICE_KEY);
    }
    store.set(NOTICE_SHOWN_KEY, true);
    return { hadSession };
};

/**
 * 註冊兩條通道：查要不要彈；使用者作答後記下，並按答案清理。isTrustedSender(event) 由宿主注入（electron/main.cjs）：只答第一方視窗。
 */
function registerQishuiRetiredNoticeIpc({ ipcMain, store, isTrustedSender }) {
    const guarded = (channel, handler) => createSenderGuardedHandler({ channel, isTrusted: isTrustedSender, handler });

    ipcMain.handle('qishui-retired-notice-check', guarded('qishui-retired-notice-check', () => {
        try {
            return { owed: isQishuiRetiredNoticeOwed(store) };
        } catch (error) {
            console.warn('[QishuiRetired] Could not read whether the notice is owed', error);
            return { owed: false };
        }
    }));

    ipcMain.handle('qishui-retired-notice-answer', guarded('qishui-retired-notice-answer', (_event, answer) => {
        // 只有明明白白的 true 才算留著；別的一律按「清掉」處理。
        const keepSignIn = answer?.keepSignIn === true;
        try {
            const { hadSession } = answerQishuiRetiredNotice(store, { keepSignIn });
            console.info(keepSignIn
                ? '[QishuiRetired] Notice answered: the archived Qishui mod was installed; the saved sign-in is kept'
                : `[QishuiRetired] Notice answered; cleared the saved Qishui sign-in and device id (sign-in was ${hadSession ? 'present' : 'already gone'})`);
            return { ok: true };
        } catch (error) {
            console.warn('[QishuiRetired] Could not record the answer to the notice', error);
            return { ok: false };
        }
    }));
}

module.exports = {
    QISHUI_SESSION_KEY,
    QISHUI_DEVICE_KEY,
    NOTICE_SHOWN_KEY,
    isQishuiRetiredNoticeOwed,
    answerQishuiRetiredNotice,
    registerQishuiRetiredNoticeIpc,
};
