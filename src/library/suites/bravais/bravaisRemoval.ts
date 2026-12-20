import type { BravaisDisplay } from './bravaisDisplay';
import type { BravaisItem } from './bravaisLayer';

// src/library/suites/bravais/bravaisRemoval.ts
// remove-entry 在牆上的兩段翻牌（設計稿 §10.2「remove-entry」）：
// 1. 被刪的那一項（聚焦卡先收起）所在的 slot 翻成牆面——舊幀按住，只把它遮掉；
// 2. 翻完以後換上新資料，後面的 rank 依次前移一格，從那個 slot 向外錯開翻牌（嚴格 rank 的自然結果）。
// core 不等動畫：控制器確認後立即提交給資源，只是展示層在第一段期間沿用舊的條目列表。這裡是判斷「這次資料更新是不是
// 一次移除」與第一段顯示的純規則；同一首的重複條目（線上歌單上游按歌刪）會一起消失，每日推薦的「不喜歡」原位換一首。

/** 一次更新裡最多這麼多條消失才算「移除」；再多是重新拉取、換日期一類的整表替換，直接翻。 */
export const MAX_REMOVED_ENTRIES = 4;

/**
 * 前後兩份條目列表之間是不是一次移除：有 1..MAX 條消失，新增的不多於消失的（每日推薦的「不喜歡」會補一首），
 * 留下來的條目相對順序不變。是就返回消失的條目 key，否則 null。
 */
export const detectRemovedEntries = (
    before: readonly BravaisItem[],
    after: readonly BravaisItem[],
): ReadonlySet<string> | null => {
    if (before === after || before.length === 0) return null;
    const afterKeys = new Set(after.map(item => item.key));
    const beforeKeys = new Set(before.map(item => item.key));
    const removed = new Set(before.filter(item => !afterKeys.has(item.key)).map(item => item.key));
    if (removed.size === 0 || removed.size > MAX_REMOVED_ENTRIES) return null;
    const added = after.filter(item => !beforeKeys.has(item.key)).length;
    if (added > removed.size) return null;
    const kept = before.filter(item => afterKeys.has(item.key)).map(item => item.key);
    const keptAfter = after.filter(item => beforeKeys.has(item.key)).map(item => item.key);
    if (kept.length !== keptAfter.length || kept.some((key, index) => keptAfter[index] !== key)) return null;
    return removed;
};

/** 第一段的顯示：還是舊幀，只是消失的條目翻成牆面。 */
export const maskRemovedEntries = (display: BravaisDisplay, removed: ReadonlySet<string>): BravaisDisplay => ({
    ...display,
    hiddenKeys: removed,
});
