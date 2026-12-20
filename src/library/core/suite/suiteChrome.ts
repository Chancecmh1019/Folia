import type { LibrarySuiteChromeActionMeta } from './suiteChrome.contract';

// src/library/core/suite/suiteChrome.ts
// suite 外觀動作（B2）的純規則：命令 id 的拼法與 manifest 宣告的校驗。命令面板的工廠、契約測試與建索引共用這裡，
// 「`<suiteId>-<動作 id>`」只寫在一處。

/** 外觀動作 id：小寫 kebab-case（拼進命令 id 與 i18n key，不能帶點、空格或大寫）。 */
const CHROME_ACTION_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 外觀動作在命令面板裡的命令 id。 */
export const libraryChromeCommandId = (suiteId: string, actionId: string): string => `${suiteId}-${actionId}`;

/**
 * 校驗一套 suite 宣告的外觀動作，有問題就拋錯（建索引時呼叫，與未知動作一樣在啟動時暴露）：
 * id 必須是 kebab-case 且在 suite 內唯一，標題、描述不能為空，執行鍵給了就不能是空白。
 * 跨 suite、與靜態命令之間的 id 唯一與執行鍵衝突由命令面板裝入命令時檢查（它才看得到全部命令）。
 */
export const assertLibrarySuiteChromeActions = (
    suiteId: string,
    actions: readonly LibrarySuiteChromeActionMeta[] | undefined,
): void => {
    const seen = new Set<string>();
    for (const action of actions ?? []) {
        if (!CHROME_ACTION_ID.test(action.id)) {
            throw new Error(`[LibrarySuites] Suite "${suiteId}" declares chrome action "${action.id}"; ids must be lowercase kebab-case`);
        }
        if (seen.has(action.id)) {
            throw new Error(`[LibrarySuites] Suite "${suiteId}" declares chrome action "${action.id}" twice`);
        }
        seen.add(action.id);
        if (!action.title.trim() || !action.description.trim()) {
            throw new Error(`[LibrarySuites] Suite "${suiteId}" chrome action "${action.id}" needs a fallback title and description`);
        }
        if (action.executeShortcut !== undefined && !action.executeShortcut.trim()) {
            throw new Error(`[LibrarySuites] Suite "${suiteId}" chrome action "${action.id}" declares an empty executeShortcut`);
        }
    }
};
