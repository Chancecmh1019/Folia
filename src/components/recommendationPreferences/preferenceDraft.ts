import type {
    RecommendationPreferenceChanges,
    RecommendationPreferenceItem,
    RecommendationPreferenceRatio,
} from '../../types/onlineMusic';

// src/components/recommendationPreferences/preferenceDraft.ts
// 偏好面板的草稿：開啟時讀到的值，加上還沒儲存的改動。純函式，store 和麵板都用它。

/** 每一項現在在面板上的值，按 key。 */
export type PreferenceDraft = Record<string, string | number>;

/** 讀到的值原樣做成草稿。 */
export const draftOf = (items: readonly RecommendationPreferenceItem[]): PreferenceDraft => (
    Object.fromEntries(items.map(item => [item.key, item.value]))
);

/** 「重置」要提交的草稿：每一項回到預設值。 */
export const defaultDraftOf = (items: readonly RecommendationPreferenceItem[]): PreferenceDraft => (
    Object.fromEntries(items.map(item => [item.key, item.defaultValue]))
);

/** 比例拖到的值：夾回範圍裡，離預設夠近就算預設。 */
export const snapRatio = (item: RecommendationPreferenceRatio, value: number): number => {
    const inRange = Math.min(item.max, Math.max(item.min, value));
    return item.snapWithin !== undefined && Math.abs(inRange - item.defaultValue) <= item.snapWithin
        ? item.defaultValue
        : inRange;
};

/** 草稿裡這一項的值能不能交出去：選項式要是它的一個選項，比例要在範圍裡。 */
const isValueOf = (item: RecommendationPreferenceItem, value: string | number | undefined): boolean => (
    item.kind === 'choice'
        ? typeof value === 'string' && item.options.some(option => option.value === value)
        : typeof value === 'number' && Number.isFinite(value) && value >= item.min && value <= item.max
);

/** 和讀到的值不一樣、而且值合法的項：儲存只交這些。 */
export const changesOf = (items: readonly RecommendationPreferenceItem[], draft: PreferenceDraft): RecommendationPreferenceChanges => {
    const entries: [string, string | number][] = [];
    for (const item of items) {
        if (!Object.hasOwn(draft, item.key)) continue;
        const value = draft[item.key];
        if (value === undefined || value === item.value || !isValueOf(item, value)) continue;
        entries.push([item.key, value]);
    }
    return Object.fromEntries(entries);
};

/** 比例的值在預設的哪一邊：滑桿旁顯示「減少推薦 / 預設 / 增加推薦」。 */
export const ratioSide = (item: RecommendationPreferenceRatio, value: number): 'less' | 'default' | 'more' => (
    value < item.defaultValue ? 'less' : value > item.defaultValue ? 'more' : 'default'
);
