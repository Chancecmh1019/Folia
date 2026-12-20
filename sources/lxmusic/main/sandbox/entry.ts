import { installLxRuntime } from './runtime.ts';

// sources/lxmusic/main/sandbox/entry.ts
// 沙箱頁面的入口（package.json 的 folia.workers.sandbox，建置成模組資料夾裡的 sandbox.cjs）。它不是工作執行緒：
// main 入口把這個檔案讀成文本，經 executeJavaScript 注入隱藏沙箱視窗（sandboxHost.ts），所以這裡和它引的
// 檔案都不能用 Node 的東西。

(globalThis as Record<string, unknown>).__lxHost = installLxRuntime(globalThis);
