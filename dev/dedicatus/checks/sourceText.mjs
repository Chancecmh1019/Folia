import fs from 'node:fs';
import path from 'node:path';
// dev/dedicatus/checks/sourceText.mjs
// 讀工作區裡的檔案文本。幾項檢查（D123、D448、D114、點名檔案的 import 規矩）各自要讀一大片 src，命令列入口給它們
// 同一個帶快取的讀取函式，一個檔案只讀一次；單測裡各項檢查預設直接讀盤。

/** 讀一個檔案（儲存庫相對路徑）；讀不到是 null。 */
export const readText = (root, file) => {
    try {
        return fs.readFileSync(path.join(root, file), 'utf8');
    } catch {
        return null;
    }
};

/** 同一個目錄下帶快取的讀取函式：一次命令列執行裡用，不管檔案中途有沒有變。 */
export function cachedReader(root) {
    const cache = new Map();
    return (file) => {
        if (!cache.has(file)) cache.set(file, readText(root, file));
        return cache.get(file);
    };
}
