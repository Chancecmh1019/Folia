import type { LibrarySuiteChromeActionMeta } from '../../../library/core/suite/suiteChrome.contract';
import { createSuiteChromeCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/suiteChromeCommands.ts
// library suite 的外觀動作（B2）→ 命令。和別的 group 檔案不同，這裡沒有寫死的命令：動作宣告在各 suite 的 manifest
// （chromeActions）裡，而命令檔案不 import library 的 registry（它會把預設 suite 的整套元件拉進命令面板的模組圖）。
// 所以這裡只給純函式，由宿主（src/library/app/installLibrarySuiteChromeCommands）在啟動時把 registry 裡可用的
// suite 交進來，經 commandRegistry 的 setSuiteChromeCommands 裝進命令列表；契約測試用同一個函式靜態列舉。

/** 生成命令只需要 manifest 的這兩項（LibrarySuiteManifest 結構上滿足）。 */
export type SuiteChromeDeclaration = {
    readonly id: string;
    readonly chromeActions?: readonly LibrarySuiteChromeActionMeta[];
};

/** 每套 suite 的每條外觀動作一條命令，按 suite 順序、宣告順序。 */
export const buildSuiteChromeCommands = (suites: readonly SuiteChromeDeclaration[]): CommandPaletteCommand[] => (
    suites.flatMap(suite => (suite.chromeActions ?? []).map(action => createSuiteChromeCommand(suite.id, action)))
);
