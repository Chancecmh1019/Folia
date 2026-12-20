// src/components/command-palette/search/normalize.ts
// 命令面板檢索的唯一文本規範化入口。
//
// 這個函式原本在 commandMatching.ts 和 queueSearchIndex.ts 各有一份一模一樣的實現。兩處規範化
// 一旦漂移，命令檢索和佇列檢索會對同一段輸入給出不同的匹配結果，而且不會有任何報錯。

export const normalizeSearchText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** 按空白切詞，用於逐詞處理已規範化的文本。空串返回空陣列，而不是 ['']。 */
export const splitWords = (value: string): string[] => (value ? value.split(' ').filter(Boolean) : []);
