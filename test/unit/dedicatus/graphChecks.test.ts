import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildModuleGraph } from '../../../dev/mcp/ts-code-map/graph/modules.mjs';
import { checkBoundaries } from '../../../dev/dedicatus/checks/boundaries.mjs';
import { checkCycles } from '../../../dev/dedicatus/checks/cycles.mjs';
import { BOUNDARY_RULES, GLOB_PINNED_REGISTRIES } from '../../../dev/dedicatus/rules.mjs';
import { codeInfo } from '../../../dev/dedicatus/codes.mjs';

// test/unit/dedicatus/graphChecks.test.ts
// Dedicatus 的模組圖檢查：分層邊界按規則的程式碼報，目標不含 UI 的報 D190，`import type` 不算；
// 迴圈依賴（D301）只看載入時會執行的邊，`import type` 和動態 `import()` 不構成環。

const { fixtureFiles } = vi.hoisted(() => ({ fixtureFiles: [] as string[] }));
// 圖的檔案清單平時來自 git ls-files；臨時目錄不是儲存庫，直接給定。
vi.mock('../../../dev/mcp/ts-code-map/files.mjs', () => ({ listFiles: () => fixtureFiles }));

const files: Record<string, string> = {
    'src/components/Panel.tsx': "import { useState } from 'react';\nexport const Panel = () => useState(0);\n",
    'src/components/pureMath.ts': 'export const mix = (a: number, b: number) => (a + b) / 2;\n',
    // store 夾具用 .tsx：storeContract 會把測試裡寫成 src/stores/*.ts 的路徑當作對 store 的引用去核對
    // D101：store 值匯入了一個真的含 UI 的元件
    'src/stores/usePanelStore.tsx': "import { Panel } from '../components/Panel';\nexport const panel = Panel;\n",
    // D190：store 值匯入的東西住在 components 下，但執行時不含 UI
    'src/stores/useMixStore.tsx': "import { mix } from '../components/pureMath';\nexport const half = mix(1, 2);\n",
    // 只有 import type：不算違規
    'src/stores/useTypedStore.tsx': "import type { Panel } from '../components/Panel';\nexport type P = typeof Panel;\n",
    // 兩個檔案互相值匯入：環
    'src/utils/ping.ts': "import { pong } from './pong';\nexport const ping = () => pong;\n",
    'src/utils/pong.ts': "import { ping } from './ping';\nexport const pong = () => ping;\n",
    // 一邊是動態 import()：不構成載入時的環
    'src/utils/lazyA.ts': "export const loadB = () => import('./lazyB');\n",
    'src/utils/lazyB.ts': "import { loadB } from './lazyA';\nexport const again = loadB;\n",
    // 一邊是 import type：同樣不構成環
    'src/utils/typeA.ts': "import type { B } from './typeB';\nexport type A = B;\nexport const a = 1;\n",
    'src/utils/typeB.ts': "import { a } from './typeA';\nexport type B = number;\nexport const b = a;\n",
    // 同一個模組既動態 import() 又靜態匯入：那條靜態邊照樣在載入期執行，環要報
    'src/utils/mixedA.ts': "import { b } from './mixedB';\nexport const later = () => import('./mixedB');\nexport const a = b;\n",
    'src/utils/mixedB.ts': "import { a } from './mixedA';\nexport const b = 1;\nexport const again = () => a;\n",
};

describe('dedicatus graph checks', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'dedicatus-graph-'));

    beforeAll(() => {
        for (const [file, text] of Object.entries(files)) {
            mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
            writeFileSync(path.join(root, file), text);
        }
        fixtureFiles.push(...Object.keys(files));
    });
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('reports boundary violations with the rule code and misplaced targets as D190', () => {
        const findings = checkBoundaries(buildModuleGraph(root));
        expect(findings.map(finding => finding.key).sort()).toEqual([
            'D101:src/stores/usePanelStore.tsx->src/components/Panel.tsx',
            'D190:src/stores/useMixStore.tsx->src/components/pureMath.ts',
        ]);
        expect(findings.find(finding => finding.code === 'D190')?.message).toContain('D101');
    });

    it('skips D190 for a registered glob-pinned registry but still reports real UI targets', () => {
        const findings = checkBoundaries(buildModuleGraph(root), [
            { file: 'src/components/pureMath.ts', why: 'fixture' },
            { file: 'src/components/Panel.tsx', why: 'fixture' },
        ]);
        expect(findings.map(finding => finding.key)).toEqual(['D101:src/stores/usePanelStore.tsx->src/components/Panel.tsx']);
    });

    it('only registers glob-pinned registries that still collect files with a relative import.meta.glob', () => {
        for (const { file, why } of GLOB_PINNED_REGISTRIES) {
            expect(why, file).toBeTruthy();
            const text = readFileSync(path.resolve(__dirname, '../../..', file), 'utf8');
            expect(text, file).toMatch(/import\.meta\.glob(<[^>]*>)?\(\s*['"]\.\//);
        }
    });

    it('reports every file of a load-time cycle, ignoring type-only and dynamic-only edges', () => {
        const findings = checkCycles(buildModuleGraph(root));
        expect(findings.map(finding => finding.key).sort()).toEqual([
            'D301:src/utils/mixedA.ts',
            'D301:src/utils/mixedB.ts',
            'D301:src/utils/ping.ts',
            'D301:src/utils/pong.ts',
        ]);
    });

    it('gives every boundary rule a registered code', () => {
        for (const rule of BOUNDARY_RULES) expect(codeInfo(rule.code), rule.why).not.toBeNull();
        expect(new Set(BOUNDARY_RULES.map(rule => rule.code)).size).toBe(BOUNDARY_RULES.length);
    });
});
