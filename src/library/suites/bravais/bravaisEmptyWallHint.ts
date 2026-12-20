import type { TFunction } from 'i18next';
import type { LibraryHomeOnlineSource } from '../../core/home/homeModel.contract';
import type { BravaisSeamTab } from './bravaisLayer';
import type { BravaisWallHint } from './bravaisSeamModels';

// src/library/suites/bravais/bravaisEmptyWallHint.ts
// 首頁空牆上的說明（BravaisWallHint 畫的背景字）寫什麼：線上頁籤（歌單 / 電臺 / 專輯 / 探索）還沒連上線上平臺、本地頁籤
// 還沒匯入資料夾時，說這面牆會鋪什麼、從縫裡哪個按鈕開始。按鈕名取它們自己的文案（縫裡的「連線線上平臺」、「⋯」裡的
// 「匯入資料夾」、本地頁簽名），按鈕改名說明跟著變。別的空牆（空歌單、過濾沒有匹配、讀取中）不給說明，只在縫的狀態行說。

/** 線上來源沒登入時的說明（登入過期另說一句）；已登入、解析中、無賬戶的平臺不給。localTab 是能去的本地頁簽名，沒有就不提本地。 */
export const onlineWallHint = (
    online: Pick<LibraryHomeOnlineSource, 'accountView' | 'needsRelogin' | 'providerLabel'>,
    localTab: string | null,
    t: TFunction,
): BravaisWallHint | undefined => {
    if (online.accountView !== 'guest') return undefined;
    const connect = t('libraryBravaisHome.connect');
    if (online.needsRelogin) {
        return {
            title: t('libraryBravaisHome.wallHint.reloginTitle', { provider: online.providerLabel }),
            body: t('libraryBravaisHome.wallHint.reloginBody', { connect }),
        };
    }
    return {
        title: t('libraryBravaisHome.wallHint.guestTitle'),
        body: localTab
            ? t('libraryBravaisHome.wallHint.guestBodyWithLocal', { connect, local: localTab })
            : t('libraryBravaisHome.wallHint.guestBody', { connect }),
    };
};

/** 本地曲庫空著（沒有歌、也沒匯入過資料夾）時的說明；canImport 是縫的「⋯」裡有沒有「匯入資料夾」。 */
export const localWallHint = (canImport: boolean, t: TFunction): BravaisWallHint => ({
    title: t('libraryBravaisHome.wallHint.localTitle'),
    body: canImport ? t('libraryBravaisHome.wallHint.localBody', { action: t('localMusic.importFolder') }) : undefined,
});

/** 頁籤條裡能去的本地頁簽名（有、且沒被停用）。 */
export const availableLocalTabLabel = (tabs: readonly BravaisSeamTab[] | undefined): string | null => (
    tabs?.find(tab => tab.key === 'local' && !tab.disabled)?.label ?? null
);
