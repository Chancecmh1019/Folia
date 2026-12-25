import type { SeamAxis } from '../../../components/wall/seamPlan';
import type { LibraryHomeTabKey } from '../../core/home/homeModel.contract';
import { isOnlineHomeTab } from '../../core/home/homeSources';
import {
    BRAVAIS_SEAM_FULL_WIDTH,
    BRAVAIS_SEAM_HOME_WIDE_MIN_VIEWPORT_PX,
    BRAVAIS_SEAM_HOME_WIDE_WIDTH,
    BRAVAIS_SEAM_ROW_FULL_HEIGHT,
    BRAVAIS_SEAM_POSTER_MAX_WIDTH,
    BRAVAIS_SEAM_POSTER_MIN_WIDTH,
    BRAVAIS_SEAM_POSTER_VIEWPORT_RATIO,
} from './bravaisConstants';
import type { BravaisLayer, BravaisLayerSurface } from './bravaisLayer';
import {
    resolveSeamOpenWidth,
    resolveSeamVariant,
    seamVariantWidth,
    type BravaisSeamLevel,
    type BravaisSeamVariant,
} from './bravaisSeamLevel';

// src/library/suites/bravais/bravaisSeamTarget.ts
// 縫此刻該開多寬、渲染哪一套內容（B7 在三級開口之上加的三種情形，純規則）：
// - 表單態（改名、刪除確認、加入歌單選擇）：縫原地翻成表單，寬度按完整資訊條；
// - 列表面板（導航狀態）：縫加寬到 min(420, 視口 − 52)，標題橫排壓在頂部（設計稿 §5「面板」）；
// - 正在輸入過濾詞：書脊 / 摺疊的縫臨時展開為完整資訊條（首頁是窄縫），結束輸入後回到原等級（設計稿 §7.6）。
// 優先順序：表單 > 面板（摺疊時除外）> 過濾的臨時展開 > 使用者選的等級。使用者的等級不被改寫，只是暫時不生效。
// B9 首頁：目錄樹面板與列表面板同一種開口（panel）；全域性搜尋框開著時首頁窄縫臨時展開成完整寬度（search，
// 摺疊時除外——搜尋態沒有書脊這一級，只能摺疊）。首頁的表單態在面板裡（底部翻牌），不佔整條縫。
// 資訊條橫向（設定）：首頁窄縫 / 書脊、完整資訊條 / 書脊與首頁的搜尋框從塊的橫向縫隙裂開（軸 'y'，寬度是橫條的高度）；
// 面板、表單（有列表）與歌手 / 專輯海報仍是豎的開口（軸 'x'）。換軸時縫先合上、再在另一個方向張開（useBravaisSeam）。
// 首頁寬資訊條（home-wide）：豎的首頁窄縫在視口 ≥ 1100px 時換成 272px 的兩欄（書背 + 目錄頁）。它是另一套內容，跨閾值時
// 整條翻一次、開口補間到新寬度（與換等級同一條路）；橫向的縫沒有寬版。

/** 列表面板的開口：min(420, 視口 − 52)。 */
export const BRAVAIS_PANEL_MAX_WIDTH = 420;
export const BRAVAIS_PANEL_VIEWPORT_MARGIN = 52;
/** 極窄的視口裡也留一列能讀的寬度。 */
const BRAVAIS_PANEL_MIN_WIDTH = 160;

export const resolvePanelWidth = (viewportWidth: number) => Math.max(
    BRAVAIS_PANEL_MIN_WIDTH,
    Math.min(BRAVAIS_PANEL_MAX_WIDTH, viewportWidth - BRAVAIS_PANEL_VIEWPORT_MARGIN),
);

/** 歌手頁海報的寬度：視口的 46%，夾在 520–680 之間。 */
export const resolvePosterWidth = (viewportWidth: number) => Math.round(Math.max(
    BRAVAIS_SEAM_POSTER_MIN_WIDTH,
    Math.min(BRAVAIS_SEAM_POSTER_MAX_WIDTH, viewportWidth * BRAVAIS_SEAM_POSTER_VIEWPORT_RATIO),
));

export type BravaisSeamContentVariant = BravaisSeamVariant | 'home-wide' | 'panel' | 'form' | 'search' | 'poster';

/** 这个视口下首页窄缝用不用宽版（书背 + 目录页）；enabled 是设置「首页宽信息条」，关掉时始终用窄缝。 */
export const usesWideHomeSeam = (viewportWidth: number, enabled = true) => (
    enabled && viewportWidth >= BRAVAIS_SEAM_HOME_WIDE_MIN_VIEWPORT_PX
);

/** 資訊條橫向時走橫向的那幾套內容；面板、表單、海報總是豎的。 */
const ROW_VARIANTS: ReadonlySet<BravaisSeamContentVariant> = new Set(['home', 'home-spine', 'full', 'spine', 'search']);

/**
 * 一套內容開在哪個方向：'x' 是豎的縫（牆左右分開），'y' 是橫的（牆上下分開）。摺疊（none）沒有方向，給 null——
 * 錨點留在原來的方向上，恢復時再看要不要換。
 */
export const resolveSeamAxis = (variant: BravaisSeamContentVariant, horizontal: boolean): SeamAxis | null => {
    if (variant === 'none') return null;
    return horizontal && ROW_VARIANTS.has(variant) ? 'y' : 'x';
};

export type BravaisSeamTargetInput = {
    surface: BravaisLayerSurface;
    level: BravaisSeamLevel;
    viewportWidth: number;
    formOpen?: boolean;
    panelOpen?: boolean;
    /** 縫裡的過濾輸入位正在輸入（bravaisUiStore.filterEditing）：書脊 / 摺疊的縫臨時展開。 */
    filterOpen?: boolean;
    /** B9：首頁的全域性搜尋框開著。 */
    searchOpen?: boolean;
    /** 這一層可以畫海報（歌手頁、專輯頁，無限拼貼；過濾生效的有限拼貼不行）。由 stage 判定，這裡不看 surface。 */
    poster?: boolean;
    /** 資訊條此刻橫著開（useLibraryWallLookStore 的 seamDirection 按視口解析後的結果）。 */
    horizontal?: boolean;
    /** 设置「首页宽信息条」（useLibraryWallLookStore 的 homeWideSeam）；不给按开。 */
    homeWide?: boolean;
};

/** 這一刻的生效等級：過濾框、面板、表單都要求完整的縫。 */
export const resolveEffectiveSeamLevel = ({ level, formOpen, panelOpen, filterOpen }: BravaisSeamTargetInput): BravaisSeamLevel => (
    formOpen || filterOpen || (panelOpen && level !== 'hidden') ? 'full' : level
);

/** 開口寬度與內容；方向由 resolveSeamAxis 按內容與「資訊條橫向」另算。 */
export const resolveSeamTarget = (input: BravaisSeamTargetInput): { width: number; variant: BravaisSeamContentVariant } => {
    const row = Boolean(input.horizontal);
    // 整條縫翻成表單只在集合層與歌手頁（B8）上有；首頁的表單在目錄樹面板底部（B9），不佔整條縫。
    // 面板三層都有：集合 / 歌手是列表面板，首頁是目錄樹（只在有批次的那幾行，hasPanel 由 surface 給）。
    if (input.surface !== 'home' && input.formOpen) return { width: BRAVAIS_SEAM_FULL_WIDTH, variant: 'form' };
    // 面板裡只有「摺疊」：摺疊後面板仍算開著，恢復時回到面板（設計稿 §5）。
    if (input.panelOpen && input.level !== 'hidden') {
        return { width: resolvePanelWidth(input.viewportWidth), variant: 'panel' };
    }
    if (input.surface === 'home' && input.searchOpen && input.level !== 'hidden') {
        return { width: row ? BRAVAIS_SEAM_ROW_FULL_HEIGHT : BRAVAIS_SEAM_FULL_WIDTH, variant: 'search' };
    }
    const level = resolveEffectiveSeamLevel(input);
    // 歌手海報只在使用者選的完整等級上：過濾框的臨時展開、面板、表單都回到普通的縫（它們排在前面或改寫了等級）。
    if (input.poster && input.level === 'full' && !input.filterOpen) {
        return { width: resolvePosterWidth(input.viewportWidth), variant: 'poster' };
    }
    const variant = resolveSeamVariant(input.surface, level);
    if (variant === 'home' && !row && usesWideHomeSeam(input.viewportWidth, input.homeWide ?? true)) {
        return { width: BRAVAIS_SEAM_HOME_WIDE_WIDTH, variant: 'home-wide' };
    }
    return { width: resolveSeamOpenWidth(input.surface, level, row ? 'y' : 'x'), variant };
};

/** 一套內容的排版寬度（翻轉不重排：跟著此刻渲染的那一套走）；橫向的縫給橫條的排版高度。 */
export const resolveVariantWidth = (variant: BravaisSeamContentVariant, viewportWidth: number, axis: SeamAxis | null = 'x') => {
    if (variant === 'search') return axis === 'y' ? BRAVAIS_SEAM_ROW_FULL_HEIGHT : BRAVAIS_SEAM_FULL_WIDTH;
    if (variant === 'form') return BRAVAIS_SEAM_FULL_WIDTH;
    if (variant === 'home-wide') return BRAVAIS_SEAM_HOME_WIDE_WIDTH;
    if (variant === 'panel') return resolvePanelWidth(viewportWidth);
    if (variant === 'poster') return resolvePosterWidth(viewportWidth);
    return seamVariantWidth(variant, axis ?? 'x');
};

/** 首頁各層的 key：`home:<頁>`。 */
const HOME_LAYER_PREFIX = 'home:';

/**
 * 縫裡的內容換不換（整條翻不翻）的身份：按層 key。首頁換一級組（`home:<頁>` 的頁屬於不同的組）同樣整條翻一次
 *（2026-10-09 使用者：與原型一致；之前首頁各頁籤算同一套內容、只翻中段，看上去是硬切）。線上組裡的幾頁（歌單 / 電臺 /
 * 探索 / 專輯）各是一層，但在縫裡只是二級切換換了選中項：算同一套內容，不翻，只有按鈕自己的過渡（2026-11-22 使用者：
 * 和本地組裡換行一樣）。同一層裡換二級切換不換層，本來就不翻。
 */
export const resolveSeamContentIdentity = (layer: Pick<BravaisLayer, 'key' | 'surface'>) => {
    if (layer.surface !== 'home' || !layer.key.startsWith(HOME_LAYER_PREFIX)) return layer.key;
    const tab = layer.key.slice(HOME_LAYER_PREFIX.length);
    return isOnlineHomeTab(tab as LibraryHomeTabKey) ? `${HOME_LAYER_PREFIX}online` : layer.key;
};
