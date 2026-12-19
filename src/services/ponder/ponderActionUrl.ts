import { FOLIA_PROJECT_URL } from '../projectLinks';
import { openOutsideLink } from '../../utils/system/outsideLink';

// src/services/ponder/ponderActionUrl.ts
// 打开一章附带的外部链接（`PonderSceneAction` 的 openUrl）。怎么到应用外面打开一个地址在
// utils/system/outsideLink.ts；这里只管打不开的时候怎么办。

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

/** 在系统浏览器里打开 url；失败只记日志，教程不该因为一个链接崩掉。 */
export const openPonderActionUrl = (url: string): void => {
    const address = resolvePonderActionUrl(url, Boolean(window.electron?.openExternalUrl), window.location.origin);
    void openOutsideLink(address).catch((error: unknown) => {
        console.error('[ponder] Failed to open action url:', error);
    });
};
