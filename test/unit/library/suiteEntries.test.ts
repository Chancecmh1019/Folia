import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// test/unit/library/suiteEntries.test.ts
// suite 目錄的形狀：每個 suite 資料夾都有 entry.ts（registry 用 eager glob 發現它們），src/library 裡沒有會把一套 suite
// 側著拉進來的 barrel 檔案。entry.ts 能靜態 import 什麼、stage 必須是 React.lazy，由 Dedicatus D309 查
// （dev/dedicatus/checks/suiteEntries.mjs，預設 suite 的清單在 dev/dedicatus/suiteEntries.mjs；它的單測在
// test/unit/dedicatus/suiteEntries.test.ts）。開發驗證 TUI 啟用/關閉與真實 registry 回退的行為矩陣在 tuiAvailability.test.ts。

const ROOT = path.resolve(__dirname, '../../..');
const SUITES_DIR = 'src/library/suites';

const suiteIds = readdirSync(path.join(ROOT, SUITES_DIR), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name);
const entryOf = (suiteId: string) => `${SUITES_DIR}/${suiteId}/entry.ts`;

describe('library suite entries', () => {
    it('every suite folder has an entry', () => {
        expect(suiteIds).toEqual(expect.arrayContaining(['grid', 'tui']));
        for (const suiteId of suiteIds) expect(existsSync(path.join(ROOT, entryOf(suiteId)))).toBe(true);
    });

    it('has no barrel files that would pull a suite in sideways', () => {
        const barrels = readdirSync(path.join(ROOT, 'src/library'), { recursive: true, withFileTypes: true })
            .filter(entry => entry.isFile() && /^index\.tsx?$/.test(entry.name));
        expect(barrels).toEqual([]);
    });
});
