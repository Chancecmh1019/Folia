import type { TFunction } from 'i18next';
import type { LibraryAccountController, LibraryAccountSyncResult } from '../../library/core/account/account.contract';
import type { OnlineProviderId } from '../../types/onlineMusic';
import { setStatusMessage } from '../../stores/useStatusMessageStore';

// src/components/login/syncAccountData.ts
// 「同步資料」按鈕按下去之後的那一件事：經賬戶 controller 重新讀這個平臺的賬號，再用一句提示告訴用的人結果。
// 面板的賬戶頁（經 App）與登入視窗賬號那一幅都調它，提示的說法只有這一份。

/** 同步這個平臺的賬戶資料並提示結果；已經有一個在同步、或者這個平臺沒登入著時什麼都不說。 */
export const syncAccountData = async (
    account: LibraryAccountController,
    providerId: OnlineProviderId,
    t: TFunction,
): Promise<LibraryAccountSyncResult> => {
    const result = await account.syncAccount(providerId);
    if (result.status === 'synced') {
        setStatusMessage({ type: 'success', text: t('status.dataSynced') });
    } else if (result.status === 'ran-out') {
        setStatusMessage({ type: 'error', text: t('status.loginExpired') });
    } else if (result.status === 'failed') {
        setStatusMessage({ type: 'error', text: t('status.syncFailed') });
    }
    return result;
};
