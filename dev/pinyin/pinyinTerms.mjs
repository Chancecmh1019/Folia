import { pinyin } from 'pinyin-pro';

// dev/pinyin/pinyinTerms.mjs
// 拼音派生的純函式，建置期外掛（commandPinyinPlugin.mjs）和一次性 codemod
// （stripGeneratedKeywords.mjs）共用同一套規則——否則 codemod 判定「這個字串是能被生成出來的」
// 和外掛實際生成的東西會對不上，刪錯關鍵詞。

/** CJK 統一表意文字，含擴充套件 A。命令文案裡不會出現更冷僻的區段。 */
const CJK_RUN = /[一-鿿㐀-䶿]+/g;

export const containsCjk = (value) => /[一-鿿㐀-䶿]/.test(String(value));

/**
 * 取出字串裡的 CJK 片段，丟掉標點、空格、拉丁字母和數字。
 * `歌詞動畫：心象` -> ['歌詞動畫', '心象']
 */
export const splitCjkRuns = (value) => String(value).match(CJK_RUN) ?? [];

/**
 * 全拼，無聲調、無分隔符，各 CJK 片段直接相連。
 * `歌詞動畫：心象` -> 'gecidonghuaxinxiang'
 *
 * 拼接而不是保留標點位置，是為了對齊手寫關鍵詞的既有寫法——儲存庫裡那上千個字串全是這個形狀。
 *
 * `v: true` 不是可選項：預設輸出會把 ü 原樣寫出來（`過濾` -> `guolü`、`綠色` -> `lüse`），
 * 而 ü 在標準鍵盤上打不出來。拼音檢索的全部意義就是鍵盤輸入，所以必須用輸入法慣用的 v 形式，
 * 手寫關鍵詞當年也是這麼寫的（`guolv`）。
 */
export const toFullPinyin = (value) => splitCjkRuns(value)
    .map(run => pinyin(run, { toneType: 'none', type: 'array', v: true }).join(''))
    .join('')
    .toLowerCase();

/**
 * 拼音首字母。`歌詞動畫：心象` -> 'gcdhxx'
 */
export const toInitials = (value) => splitCjkRuns(value)
    .map(run => pinyin(run, { pattern: 'first', toneType: 'none', type: 'array' }).join(''))
    .join('')
    .toLowerCase();

/** 與執行時檢索用的規範化保持一致：trim、小寫、空白摺疊。 */
export const normalizeTerm = (value) => String(value).trim().toLowerCase().replace(/\s+/g, ' ');
