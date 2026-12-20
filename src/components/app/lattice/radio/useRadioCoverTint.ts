import { useEffect, useState } from 'react';
import { loadImagePixels } from '../../../../utils/colorExtractor';
import { extractRepresentativeColorsFromPixels } from '../../../../utils/colorPalette';
import { useWallPosterArtwork } from '../../../wall/useWallPosterArtwork';

// src/components/app/lattice/radio/useRadioCoverTint.ts
// 電臺牆背面朝上的卡用的封面資訊：取一張小圖（封面的最小檔）讀一次畫素，得到兩樣東西——封面的代表色（取色回來
// 之前背面先是中性色）和一張十幾畫素見方、壓低了飽和度的縮圖（「稜紋玻璃」後面那層模糊的封面：瀏覽器放大小圖
// 本身就是糊的，不用 CSS 的 blur 濾鏡，卡變大變小時不必每幀重新模糊）。按封面地址記在模組裡（一首歌只取一次）；
// 記下的條數有上限，最舊的先丟：私人 FM 一直往後續，不讓它隨聽過的歌一直漲。

const SAMPLE_SIZE_PX = 96;
/** 模糊縮圖的邊長：再大就看得出封面內容，再小隻剩一團顏色。 */
const VEIL_SIZE_PX = 12;
const MAX_REMEMBERED = 200;

type CoverSample = { color: string | null; veil: string | null };

const samples = new Map<string, CoverSample>();
const pending = new Map<string, Promise<CoverSample>>();
const FAILED: CoverSample = { color: null, veil: null };

const remember = (url: string, sample: CoverSample) => {
    samples.delete(url);
    samples.set(url, sample);
    while (samples.size > MAX_REMEMBERED) {
        const oldest = samples.keys().next().value;
        if (oldest === undefined) break;
        samples.delete(oldest);
    }
};

/** 50×50 的畫素縮成 VEIL_SIZE_PX 見方、飽和度降一半、略壓暗，匯出成 data URL。畫不了時返回 null。 */
const drawVeil = (pixels: Uint8ClampedArray): string | null => {
    const side = Math.round(Math.sqrt(pixels.length / 4));
    if (side <= 0) return null;
    const source = document.createElement('canvas');
    source.width = side;
    source.height = side;
    const target = document.createElement('canvas');
    target.width = VEIL_SIZE_PX;
    target.height = VEIL_SIZE_PX;
    const sourceContext = source.getContext('2d');
    const targetContext = target.getContext('2d');
    if (!sourceContext || !targetContext) return null;
    sourceContext.putImageData(new ImageData(new Uint8ClampedArray(pixels), side, side), 0, 0);
    targetContext.filter = 'saturate(55%) brightness(85%)';
    targetContext.imageSmoothingQuality = 'high';
    targetContext.drawImage(source, 0, 0, VEIL_SIZE_PX, VEIL_SIZE_PX);
    return target.toDataURL('image/png');
};

const sampleCover = (url: string): Promise<CoverSample> => {
    const running = pending.get(url);
    if (running) return running;
    const task = loadImagePixels(url, { silent: true })
        .then((pixels): CoverSample => (pixels
            ? { color: extractRepresentativeColorsFromPixels(pixels, 1)[0] ?? null, veil: drawVeil(pixels) }
            : FAILED))
        .catch((error: unknown) => {
            console.warn('[LatticeRadio] cover sample failed', error);
            return FAILED;
        })
        .then(sample => {
            remember(url, sample);
            pending.delete(url);
            return sample;
        });
    pending.set(url, task);
    return task;
};

/**
 * 封面取樣的結果：settled 為 false 時還在取；取完了 color 為代表色（#rrggbb）、veil 為模糊縮圖的 data URL，
 * 取不到（沒有 CORS 頭、載入失敗）時兩者都為 null。
 */
export type RadioCoverTint = { settled: boolean; color: string | null; veil: string | null };

const PENDING: RadioCoverTint = { settled: false, color: null, veil: null };
const NONE: RadioCoverTint = { settled: true, color: null, veil: null };

/**
 * `deferred`：先不取樣（取過的照常給），之後再取。取樣要從畫布讀回畫素、再編碼一張縮圖，都在主執行緒上同步做，
 * 電臺牆開啟時那一波浮上來的時候不做。
 */
export const useRadioCoverTint = (coverUrl: string | undefined, { deferred = false }: { deferred?: boolean } = {}): RadioCoverTint => {
    const sample = useWallPosterArtwork(coverUrl, SAMPLE_SIZE_PX);
    const [result, setResult] = useState<{ url: string; sample: CoverSample } | null>(null);

    useEffect(() => {
        if (!sample || samples.has(sample) || deferred) return;
        let cancelled = false;
        void sampleCover(sample).then(value => {
            if (!cancelled) setResult({ url: sample, sample: value });
        });
        return () => { cancelled = true; };
    }, [deferred, sample]);

    if (!sample) return NONE;
    const known = samples.get(sample) ?? (result?.url === sample ? result.sample : null);
    return known ? { settled: true, ...known } : PENDING;
};
