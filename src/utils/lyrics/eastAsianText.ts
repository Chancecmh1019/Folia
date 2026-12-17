// Cover full Unicode scripts, not just precomposed Hangul, standard-width kana
// and the most common Han block. Keep the original text and timed words intact.
const EAST_ASIAN_SCRIPT = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export const hasEastAsianText = (text: string): boolean => EAST_ASIAN_SCRIPT.test(text);
