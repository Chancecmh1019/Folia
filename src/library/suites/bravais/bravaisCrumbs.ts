import type { LibraryNavigationCrumb } from '../../core/suite/suite.contract';

// src/library/suites/bravais/bravaisCrumbs.ts
// 縫裡的麵包屑（設計稿 §5，B11）：「書庫 › 中間層… › 當前層（› 列表）」。純計算，元件在 BravaisSeamCrumbs。
// - 每一項知道點了去哪：根（書庫 / 搜尋 / 播放頁）與中間層給 onPopTo 的 depth（保留的層數，按導航棧裡的位置算——
//   N1 只摺疊緊鄰往返，棧裡可以有重複的集合，點哪一項退到哪一層）；當前層只在面板開著時可點（= 關面板）。
// - 中間層多於 1 層時摺疊成「…」，只留緊挨當前層的那一層；點「…」原地展開全部層（展開狀態在元件裡，換層復位）。
// - 中間層的名字來自宿主的 trail（導航棧投影）。trail 與正在畫的那一層對不上時（縫的內容翻轉途中，舊內容還在、
//   導航已經換了）退回舊的畫法：中間層只畫一個不可點的「…」。

/** 摺疊時保留緊挨當前層的幾層中間層。 */
export const BRAVAIS_CRUMB_VISIBLE_LAYERS = 1;

export type BravaisCrumbTarget = { label: string; depth: number };

export type BravaisCrumb =
    /** 根：depth 0 = 整個關掉（回到書庫首頁，或從搜尋 / 播放頁開啟時回到那裡）。 */
    | { kind: 'root'; label: string; depth: 0 }
    /** 中間層：退到第 depth 層（保留 depth 層）。 */
    | { kind: 'layer'; label: string; depth: number }
    /** 摺疊起來的中間層；hidden 為空表示名字不知道（不可點）。 */
    | { kind: 'more'; hidden: readonly BravaisCrumbTarget[] }
    /** 正在看的這一層；面板開著時點它關面板。 */
    | { kind: 'current'; label: string; closesPanel: boolean }
    /** 面板（「列表」「目錄」「搜尋」）。 */
    | { kind: 'panel'; label: string };

export type BravaisCrumbsInput = {
    rootLabel: string;
    /** 導航深度（首頁為 0）。 */
    depth: number;
    trail: readonly LibraryNavigationCrumb[] | undefined;
    /** 正在畫的那一層的鍵（集合 / 歌手頁是 collectionKey）。 */
    layerKey: string;
    currentLabel: string;
    /** 面板開著時它的名字（「列表」）；沒有面板為 undefined。 */
    panelLabel?: string;
    /** 使用者點開了「…」。 */
    expanded: boolean;
};

/** trail 是不是正描述著這一層（棧頂就是它，長度與深度一致）。 */
const trailMatches = (trail: readonly LibraryNavigationCrumb[] | undefined, depth: number, layerKey: string) => (
    Boolean(trail) && trail!.length === depth && depth > 0 && trail![depth - 1].key === layerKey
);

/** 麵包屑的各項（自左向右）。 */
export const buildBravaisCrumbs = ({
    rootLabel,
    depth,
    trail,
    layerKey,
    currentLabel,
    panelLabel,
    expanded,
}: BravaisCrumbsInput): BravaisCrumb[] => {
    const crumbs: BravaisCrumb[] = [{ kind: 'root', label: rootLabel, depth: 0 }];
    if (trailMatches(trail, depth, layerKey)) {
        const middle = trail!.slice(0, depth - 1).map((crumb, index) => ({ label: crumb.name, depth: index + 1 }));
        const folded = !expanded && middle.length > BRAVAIS_CRUMB_VISIBLE_LAYERS;
        const hidden = folded ? middle.slice(0, middle.length - BRAVAIS_CRUMB_VISIBLE_LAYERS) : [];
        if (hidden.length > 0) crumbs.push({ kind: 'more', hidden });
        for (const target of middle.slice(hidden.length)) crumbs.push({ kind: 'layer', ...target });
    } else if (depth > 1) {
        crumbs.push({ kind: 'more', hidden: [] });
    }
    crumbs.push({ kind: 'current', label: currentLabel, closesPanel: panelLabel !== undefined });
    if (panelLabel !== undefined) crumbs.push({ kind: 'panel', label: panelLabel });
    return crumbs;
};
