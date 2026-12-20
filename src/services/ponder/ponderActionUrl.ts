import { FOLIA_PROJECT_URL } from '../projectLinks';
import { openOutsideLink } from '../../utils/system/outsideLink';

// src/services/ponder/ponderActionUrl.ts
// 開啟一章附帶的外部連結（`PonderSceneAction` 的 openUrl）。怎麼到應用外面開啟一個地址在
// utils/system/outsideLink.ts；這裡只管打不開的時候怎麼辦。

/** Web opens its own bundled guide; native installs open the maintained project documentation. */
export const resolvePonderActionUrl = (url: string, desktop = false, origin?: string): string => {
    if (url !== '/guide/') return url;
    if (!desktop && origin) {
        try {
            const site = new URL(origin);
            if (site.protocol === 'https:' || site.protocol === 'http:') return site.origin + url;
        } catch { /* No browser origin is available. */ }
    }
    return `${FOLIA_PROJECT_URL}#readme`;
};

/** 在系統瀏覽器裡開啟 url；失敗只記日誌，教程不該因為一個連結崩掉。 */
export const openPonderActionUrl = (url: string): void => {
    const address = resolvePonderActionUrl(url, Boolean(window.electron?.openExternalUrl), window.location.origin);
    void openOutsideLink(address).catch((error: unknown) => {
        console.error('[ponder] Failed to open action url:', error);
    });
};
