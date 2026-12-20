// src/components/command-palette/search/virtualModules.d.ts
// 命令面板檢索用的拼音字典由 dev/pinyin/commandPinyinPlugin.mjs 在建置期生成，
// 以 Vite 虛擬模組的形式提供，不簽入儲存庫——所以它沒有真實檔案可供 TS 解析，需要這份宣告。
//
// 生成來源是 zh-CN 的 commandPalette.commands 文案和命令定義裡手寫的中文同義詞；
// 拼音庫只在 devDependencies 裡，執行時不攜帶任何字典。

declare module 'virtual:folia-command-pinyin' {
    /** 中文短語 -> 無聲調全拼與拼音首字母。key 是原短語，逐位元組相等才命中。 */
    export const PINYIN_BY_PHRASE: Record<string, { full: string; initials: string }>;

    /** 字典條目數，供覆蓋率斷言使用。 */
    export const PINYIN_PHRASE_COUNT: number;
}
