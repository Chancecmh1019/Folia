import { readdirSync } from 'node:fs';
import path from 'node:path';
import { scanStorageKeys, storageKeysInFiles } from '../../../../dev/dedicatus/storageKeys/scanStorageKeys.mjs';

// test/unit/dedicatus/contracts/rendererKeysInUse.ts
// 渲染程序正在用的儲存鍵，供 D507 和全部設定的覆蓋率測試共用：D507 的全倉掃描，加上各 store 檔案自己的掃描。
// 後者看得見只在 store 裡經 helper 拼出來的鍵（library_wall_*、reduce_motion_* 等，D501 的快照也管它們）。

const STORE_COMPANION_FILES = [
    // The stores read their persisted visualizer values through this file; several keys are written in it.
    'src/stores/visualizerSettingsPersistence.ts',
    // The equalizer's own key is read and written here, through helpers the store calls.
    'src/utils/audioEqualizer.ts',
];

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));

/** Every use*Store.ts under src, and the two files the stores write settings through. */
export const storeFilesOf = (root: string): string[] => [
    ...walk(path.join(root, 'src'))
        .filter(file => /use[A-Za-z]+Store\.ts$/.test(file))
        .map(file => path.relative(root, file).replace(/\\/g, '/')),
    ...STORE_COMPANION_FILES,
];

/** The keys the stores read or write, by the shared scanner. */
export const storeKeysOf = (root: string): Set<string> => {
    const keys = new Set<string>();
    for (const found of storageKeysInFiles(root, storeFilesOf(root)).values()) {
        for (const key of found) keys.add(key);
    }
    return keys;
};

// Retired controls still carried by the settings bundle for older installations.
// Each entry requires an export/import round trip in settingsBundle.test.ts.
export const BACKUP_ONLY_KEYS = ['ponder_touch_button'] as const;

/** Every renderer key in use: the D507 scan's `web:` keys and the stores' own scan, without the prefix. */
export const rendererKeysInUse = (root: string): Set<string> => {
    const keys = storeKeysOf(root);
    for (const key of BACKUP_ONLY_KEYS) keys.add(key);
    for (const key of scanStorageKeys(root)) {
        if (key.startsWith('web:')) keys.add(key.slice('web:'.length));
    }
    return keys;
};
