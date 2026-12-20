import type {
    RecommendationPreferenceChanges,
    RecommendationPreferenceChoice,
    RecommendationPreferenceEntry,
    RecommendationPreferenceItem,
    RecommendationPreferenceLabel,
    RecommendationPreferenceRatio,
    RecommendationPreferences,
} from '../../types/onlineMusic';

// src/services/onlineMusic/recommendationPreferences.ts
// 推薦偏好（能力 `recommendationPreferences`）的共用整理：平臺交來的偏好項、入口和要儲存的改動，在 omni 裡過一遍再交給介面或平臺。
// 不認識的種類、缺欄位的項、重複的 key 都丟掉；比例的值夾回範圍裡；選項式的值不在選項裡時退回預設。不認任何平臺。

/** 介面認得的入口，按這個順序。 */
export const RECOMMENDATION_PREFERENCE_ENTRIES: readonly RecommendationPreferenceEntry[] = ['explore', 'personal-fm', 'daily'];

const isRecord = (value: unknown): value is Record<string, unknown> => (
    typeof value === 'object' && value !== null && !Array.isArray(value)
);

const labelOf = (value: unknown): RecommendationPreferenceLabel | null => {
    if (!isRecord(value) || typeof value.labelFallback !== 'string') return null;
    return typeof value.labelKey === 'string' && value.labelKey
        ? { labelKey: value.labelKey, labelFallback: value.labelFallback }
        : { labelFallback: value.labelFallback };
};

const choiceOf = (raw: Record<string, unknown>, key: string, label: RecommendationPreferenceLabel): RecommendationPreferenceChoice | null => {
    if (!Array.isArray(raw.options)) return null;
    const options: RecommendationPreferenceChoice['options'] = [];
    for (const option of raw.options) {
        if (!isRecord(option) || typeof option.value !== 'string') continue;
        const optionLabel = labelOf(option.label);
        if (!optionLabel || options.some(kept => kept.value === option.value)) continue;
        options.push({ value: option.value, label: optionLabel });
    }
    // 少於兩個選項就沒得選。
    if (options.length < 2) return null;
    const has = (value: unknown): value is string => typeof value === 'string' && options.some(option => option.value === value);
    if (!has(raw.defaultValue)) return null;
    const value = has(raw.value) ? raw.value : raw.defaultValue;
    return { kind: 'choice', key, label, options, value, defaultValue: raw.defaultValue };
};

const ratioOf = (raw: Record<string, unknown>, key: string, label: RecommendationPreferenceLabel): RecommendationPreferenceRatio | null => {
    const { min, max, defaultValue } = raw;
    if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(defaultValue)) return null;
    const low = min as number;
    const high = max as number;
    const middle = defaultValue as number;
    if (!(low < high) || middle < low || middle > high) return null;
    const value = Number.isFinite(raw.value) ? Math.min(high, Math.max(low, raw.value as number)) : middle;
    const snapWithin = Number.isFinite(raw.snapWithin) && (raw.snapWithin as number) > 0 ? raw.snapWithin as number : undefined;
    return { kind: 'ratio', key, label, min: low, max: high, defaultValue: middle, ...(snapWithin === undefined ? {} : { snapWithin }), value };
};

/** 平臺交來的偏好：留下認得、完整的項（同一個 key 只留第一項），沒有說明行就不帶。 */
export const normalizeRecommendationPreferences = (answer: unknown): RecommendationPreferences => {
    const items: RecommendationPreferenceItem[] = [];
    const rawItems = isRecord(answer) && Array.isArray(answer.items) ? answer.items : [];
    for (const raw of rawItems) {
        if (!isRecord(raw) || typeof raw.key !== 'string' || !raw.key) continue;
        if (items.some(item => item.key === raw.key)) continue;
        const label = labelOf(raw.label);
        if (!label) continue;
        const item = raw.kind === 'choice' ? choiceOf(raw, raw.key, label)
            : raw.kind === 'ratio' ? ratioOf(raw, raw.key, label)
                : null;
        if (item) items.push(item);
    }
    const note = isRecord(answer) ? labelOf(answer.note) : null;
    return note ? { items, note } : { items };
};

/** 平臺宣告的入口：只留認得的，去重，按固定順序。 */
export const readRecommendationPreferenceEntries = (declared: unknown): RecommendationPreferenceEntry[] => {
    const list: readonly unknown[] = Array.isArray(declared) ? declared : [];
    return RECOMMENDATION_PREFERENCE_ENTRIES.filter(entry => list.includes(entry));
};

/** 要儲存的改動：key 不能空，值是字串或有限的數，否則是呼叫方寫錯了。 */
export const checkRecommendationPreferenceChanges = (changes: RecommendationPreferenceChanges): RecommendationPreferenceChanges => {
    if (!isRecord(changes)) throw new TypeError('Recommendation preference changes must be an object');
    const entries = Object.entries(changes);
    for (const [key, value] of entries) {
        if (!key) throw new TypeError('A recommendation preference change has no key');
        if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) {
            throw new TypeError(`Recommendation preference change ${key} is neither a string nor a finite number`);
        }
    }
    return Object.fromEntries(entries);
};
