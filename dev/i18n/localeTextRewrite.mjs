// dev/i18n/localeTextRewrite.mjs
// 把一份簡體 locale 文案轉成繁體中文（臺灣慣用詞）。
//
// 兩步：先過 OpenCC 的 cn→twp 預設做通用轉換，再套一層的後置補詞表補 twp 漏掉的詞。
// 後置詞表的**鍵是 twp 轉換之後的形狀**，不是簡體原文——這樣詞表裡每一條都能被程式
// 驗證「它確實在 twp 輸出裡出現過」，不會留下永不命中的死規則。
//
// 依賴 opencc-js，儲存庫已有（src/utils/lyrics/matchScore.ts 用它做簡繁歸一化），
// 所以加繁中支援不需要任何新依賴。

import * as OpenCC from 'opencc-js';
import { MOD_MARKET_COPY } from './modMarketCopy.mjs';
import { TRADITIONAL_TERM_OVERRIDES } from './traditionalTerms.mjs';

/** cn → twp（繁體中文 + 臺灣慣用詞）。模組級建一次，轉換是純函式。 */
const toTaiwan = OpenCC.Converter({ from: 'cn', to: 'twp' });

/**
 * 後置詞表按長度降序排一次。中文沒有詞邊界，只能靠「長的先替換」來避免
 * 「清單」的短規則先把「播放清單」吃掉一半這類重疊。
 */
const ORDERED_OVERRIDES = [...TRADITIONAL_TERM_OVERRIDES]
    .sort((a, b) => b[0].length - a[0].length);

/**
 * 套用後置補詞表。輸入必須是 twp 的輸出（表裡的鍵就是這個形狀）。
 * 純字串替換，不碰 ASCII——表裡只有 CJK。
 */
export const applyTermOverrides = (text) => {
    let result = text;
    for (const [from, to] of ORDERED_OVERRIDES) {
        if (result.includes(from)) {
            result = result.split(from).join(to);
        }
    }
    return result;
};

/** 一段簡體文案 → 繁體中文文案。這是整條流水線的唯一入口。 */
export const toTaiwanTraditional = (text) => applyTermOverrides(toTaiwan(text));

/** Formal address for the generated interface, never for song names or lyrics. */
export const toFormalTaiwanTraditional = (text) => MOD_MARKET_COPY.get(text) ?? toTaiwanTraditional(text).replace(/你/g, '您');

/** twp 的輸出，不經補詞表。僅供測試對照「這條規則到底改了 twp 的什麼」。 */
export { toTaiwan as toTaiwanRaw };

/** 詞表裡每條規則在給定文本集合上命中的次數，供測試與生成指令碼自查。 */
export const countOverrideHits = (texts) => {
    const hits = new Map();
    for (const text of texts) {
        const converted = toTaiwan(text);
        for (const [from] of TRADITIONAL_TERM_OVERRIDES) {
            let index = converted.indexOf(from);
            while (index !== -1) {
                hits.set(from, (hits.get(from) ?? 0) + 1);
                index = converted.indexOf(from, index + from.length);
            }
        }
    }
    return hits;
};
