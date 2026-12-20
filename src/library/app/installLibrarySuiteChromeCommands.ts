import { setSuiteChromeCommands } from '../../components/command-palette/commandRegistry';
import { buildSuiteChromeCommands } from '../../components/command-palette/commands/suiteChromeCommands';
import { listLibrarySuites } from '../registry';

// src/library/app/installLibrarySuiteChromeCommands.ts
// 把可用 suite 在 manifest 裡宣告的外觀動作（chromeActions，B2）裝進命令面板。命令檔案不 import registry，
// 所以由宿主這一層把兩邊接起來：registry 給清單，命令面板的純函式生成命令，commandRegistry 檢查 id 唯一與
// 執行鍵無字首衝突後裝入（衝突在這裡拋錯，啟動即暴露）。bootstrap 在渲染前呼叫一次（只在主視窗，它才有命令面板）。
// 只裝本建置可用的 suite（listLibrarySuites 已去掉 available: false 的）；重複呼叫會替換上一次裝入的那批。

export const installLibrarySuiteChromeCommands = (): void => {
    setSuiteChromeCommands(buildSuiteChromeCommands(listLibrarySuites()));
};
