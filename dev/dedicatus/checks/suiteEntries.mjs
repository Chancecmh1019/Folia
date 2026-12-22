import { scanModuleSpecifiers } from '../../mcp/ts-code-map/graph/specifiers.mjs';
import { DEFAULT_SUITE, DEFAULT_SUITE_EAGER_IMPORTS, SUITES_DIR } from '../suiteEntries.mjs';
import { specifierTarget } from './importPins.mjs';
import { readText } from './sourceText.mjs';
// dev/dedicatus/checks/suiteEntries.mjs
// D309：suite 的 entry.ts 靜態引入了渲染程式碼（登記表和道理見 dev/dedicatus/suiteEntries.mjs）。
// - 非預設 suite：靜態值匯入只有 react；至少有一處動態 import()（元件是 lazy 的，而不是沒有元件）；
//   manifest 的 stage 是 React.lazy：內聯的 `stage: React.lazy(() => import('./…'))`，或者 `stage: X` / 簡寫 `stage`，
//   其中 `const X = … React.lazy(() => import('./…')) …`（可以帶門控條件）。
// - 預設 suite：靜態值匯入的儲存庫內模組只限登記的清單。

const LAZY_IMPORT = /React\.lazy\(\s*\(\)\s*=>\s*import\(/;

/** manifest 裡 stage 屬性的值表示式（簡寫 `stage` 視為識別符號 stage）。先去掉註釋，免得把註釋裡的字樣當成屬性。 */
export const stageValues = (source) => {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    return [...code.matchAll(/(?:^|[{,])\s*stage\s*(?::\s*([^,}\n]+))?\s*(?=[,}\n])/gm)]
        .map(match => (match[1] ?? 'stage').trim());
};

/** stage 的值是 React.lazy：內聯的 lazy，或一個聲明裡帶 lazy 動態 import 的 const。 */
export const isLazyStageValue = (source, value) => {
    if (value.startsWith('React.lazy(')) return LAZY_IMPORT.test(value);
    if (!/^[A-Za-z_$][\w$]*$/.test(value)) return false;
    const declaration = source.split('\n').find(line => line.startsWith(`const ${value} `) || line.startsWith(`const ${value}:`));
    return Boolean(declaration && LAZY_IMPORT.test(declaration));
};

/**
 * @param {string} root 程式碼目錄
 * @param {{ files: string[] }} graph 只用它的檔案清單
 */
export function checkSuiteEntries(root, graph, {
    defaultSuite = DEFAULT_SUITE, eagerImports = DEFAULT_SUITE_EAGER_IMPORTS, read = file => readText(root, file),
} = {}) {
    const findings = [];
    const entryPattern = new RegExp(`^${SUITES_DIR}/([^/]+)/entry\\.ts$`);
    for (const file of graph.files) {
        const suite = entryPattern.exec(file)?.[1];
        if (!suite) continue;
        const source = read(file);
        if (source === null) continue;
        const specifiers = scanModuleSpecifiers(source, file);
        const eager = [...new Set(specifiers.filter(entry => !entry.typeOnly && !entry.dynamic).map(entry => entry.specifier))];
        if (suite === defaultSuite) {
            for (const specifier of eager.filter(candidate => candidate.startsWith('.') || candidate.startsWith('@/'))) {
                const target = specifierTarget(file, specifier);
                if (eagerImports.includes(target)) continue;
                findings.push({
                    code: 'D309',
                    file,
                    to: target,
                    message: `預設 suite 的 entry 靜態引入了 ${specifier}：改成 React.lazy，或者寫明原因加進 dev/dedicatus/suiteEntries.mjs 的清單`,
                    key: `D309:${file}->${target}`,
                });
            }
            continue;
        }
        for (const specifier of eager.filter(candidate => candidate !== 'react')) {
            findings.push({
                code: 'D309',
                file,
                to: specifierTarget(file, specifier),
                message: `非預設 suite 的 entry 只能靜態 import react，這裡靜態引入了 ${specifier}：元件、轉場、store 一律 React.lazy(() => import('./…'))`,
                key: `D309:${file}->${specifierTarget(file, specifier)}`,
            });
        }
        if (!specifiers.some(entry => entry.dynamic)) {
            findings.push({ code: 'D309', file, message: '這個 entry 沒有一處動態 import()：suite 的元件要用 React.lazy 載入', key: `D309:${file}:no-lazy` });
        }
        for (const value of stageValues(source)) {
            if (isLazyStageValue(source, value)) continue;
            findings.push({
                code: 'D309',
                file,
                message: `stage（${value}）不是 React.lazy：宿主只挂生效 suite 的 stage，lazy 才能保證沒選它的人不載入它的程式碼`,
                key: `D309:${file}:stage:${value}`,
            });
        }
    }
    return findings;
}
