import type { SeamAxis } from '../../../components/wall/seamPlan';
import { BRAVAIS_TILT_DEG } from './bravaisConstants';
import type { BravaisSeamContentVariant } from './bravaisSeamTarget';

// src/library/suites/bravais/bravaisTilt.ts
// 整層（兩半牆與縫）此刻該傾斜多少度（純規則）。傾斜本身不分頁面：幀裡只有一個角度（useBravaisFrame 的 tiltDeg），
// 由 useBravaisTilt 補間過去、bravaisFrame 畫出來；這裡只決定「縫裡畫著哪一種內容時轉多少」，首頁、集合頁與歌手 / 專輯
// 海報走同一條路，各自的角度在 bravaisConstants 的 BRAVAIS_TILT_DEG。

/** 傾斜角按它分組的頁面種類（BRAVAIS_TILT_DEG 的鍵）。 */
export type BravaisTiltPage = keyof typeof BRAVAIS_TILT_DEG;

/** 一套縫的內容算哪一種頁面；面板、表單、搜尋框（列表與輸入框保持端正）和摺疊（沒有縫）不傾斜，給 null。 */
export const resolveBravaisTiltPage = (variant: BravaisSeamContentVariant): BravaisTiltPage | null => {
    if (variant === 'poster') return 'poster';
    if (variant === 'home' || variant === 'home-wide' || variant === 'home-spine') return 'home';
    if (variant === 'full' || variant === 'spine') return 'collection';
    return null;
};

export type BravaisTiltInput = {
    /** 縫此刻要畫的那一套內容（開口目標的 variant）。 */
    variant: BravaisSeamContentVariant;
    /** 開口目標的寬度（螢幕 px）：合上（翻牌交接、摺疊）時回正。 */
    openWidth: number;
    /** 開口目標的方向。 */
    targetAxis: SeamAxis | null;
    /** 縫裡此刻畫著的內容的方向：橫條還沒合上時不轉（橫條在場時幀裡沒有傾斜，提前開始補間會在換方向那一刻跳一下）。 */
    renderedAxis: SeamAxis | null;
    /**
     * 這一層此刻是有限拼貼（過濾、批次、只看隱藏）：不傾斜。有限態的相機範圍按沒傾斜的視口算（wall/finiteWall），傾斜著
     * 離縫遠的磁貼會被抬出或壓出螢幕、拖不回來；海報同樣只畫在無限拼貼上。
     */
    finite: boolean;
    /** 降低動態效果（lattice）時不傾斜。 */
    reducedMotion: boolean;
    /** 集合頁傾不傾斜（useLibraryWallLookStore 的 collectionTilt）：關掉時集合頁的角度取 0，首頁與海報照表。 */
    collectionTilt: boolean;
};

/**
 * 整層的目標傾斜角（度）。只有豎的縫張開著才傾斜：支點是縫的右緣，橫的縫與沒有縫時幀裡沒有傾斜（computeBravaisFrame）。
 * table 預設是出廠的那張表（測試裡換一張，各種頁面的角度互不相同才分得清走的是哪一格）。
 */
export const resolveBravaisTiltDeg = (
    { variant, openWidth, targetAxis, renderedAxis, finite, reducedMotion, collectionTilt }: BravaisTiltInput,
    table: Record<BravaisTiltPage, number> = BRAVAIS_TILT_DEG,
): number => {
    if (reducedMotion || finite || openWidth <= 0 || targetAxis !== 'x' || renderedAxis === 'y') return 0;
    const page = resolveBravaisTiltPage(variant);
    if (!page || (page === 'collection' && !collectionTilt)) return 0;
    return table[page];
};
