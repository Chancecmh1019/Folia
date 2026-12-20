// dev/dedicatus/ruleDocs.mjs
// D703 / D704 的登記表：給代理和貢獻者看的規則文件。它們提到的儲存庫路徑和 npm 指令碼必須還在，
// 否則讀的人（多半是代理）會照著一個已經不存在的東西去做。每個 skill 的 SKILL.md 自動算在內，不用登記。

/** skill 的目錄，和列出它們的索引（“當前專案內 skills”一節）。 */
export const SKILLS_DIR = 'skills';
export const SKILL_INDEX = 'docs/repository-layout.md';

/** skill 以外的規則文件。 */
export const RULE_DOCS = [
    'docs/repository-layout.md',
    'CONTRIBUTING.md',
    'dev/dedicatus/README.md',
];

/**
 * 故意提到不存在的路徑的地方（講“這個舊名字已經沒有了”的句子）。reference 是文件裡反引號中的原文。
 * @type {{ doc: string, reference: string, why: string }[]}
 */
export const DOC_REFERENCE_EXEMPTIONS = [];
