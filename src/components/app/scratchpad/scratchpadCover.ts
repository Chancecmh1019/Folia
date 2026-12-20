import type { SongResult } from '../../../types';
import { getSongCoverUrl } from '../../../services/onlineMusic/songMetadata';
import { getSizedCoverUrl, resolveCoverSizeStep } from '../../../utils/coverUrl';

// src/components/app/scratchpad/scratchpadCover.ts
// 速記簿裡畫封面用的地址：按顯示大小（CSS px）乘裝置畫素比取最近的一檔縮圖（256 / 512 / 1024，見 coverUrl），不用原圖。
// 平臺給的原圖常有一兩千畫素，展開整頁一屏一百多張卡，每張都解碼一張大圖、再縮小斜著畫，整頁就卡（使用者意見回饋，2026-11-07）。
// 不認識的地址（本地 blob 等）原樣返回。

export const scratchpadCoverUrl = (song: SongResult | null | undefined, cssPx: number): string | undefined => {
    const url = getSongCoverUrl(song);
    if (!url) return undefined;
    const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const step = resolveCoverSizeStep(cssPx * ratio);
    return Number.isFinite(step) ? getSizedCoverUrl(url, step) || url : url;
};
