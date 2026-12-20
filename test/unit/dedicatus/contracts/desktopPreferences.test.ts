import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// test/unit/dedicatus/contracts/desktopPreferences.test.ts
// D510：以主程序為準的桌面偏好（托盤、桌布、顯示卡、遙控視窗……）只經 useDesktopSettingsStore 的 setter 和 IPC 寫。
// 啟動時 useAppPreferences 會用主程序的快照覆蓋 localStorage，別處直接寫 localStorage 的值重啟就被改回去，
// 設定匯入卻顯示“已應用”（#1041）。這裡找出這些鍵在 store 檔案之外的寫入。

const ROOT = path.resolve(__dirname, '../../../..');
const STORE = 'src/stores/useDesktopSettingsStore.ts';

const listSources = (dir: string): string[] => readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
    const relative = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return listSources(relative);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [relative] : [];
});

/** store 檔案裡匯出的桌面偏好儲存鍵：常量名 → 值。 */
const desktopKeys = (): Map<string, string> => {
    const text = readFileSync(path.join(ROOT, STORE), 'utf8');
    return new Map([...text.matchAll(/export const (\w+_STORAGE_KEY) = '([^']+)';/g)].map(match => [match[1], match[2]]));
};

/** store 自己經 IPC 交給主程序的設定名（`saveSettings('<名字>'`）：主程序那一側的鍵，和 localStorage 的鍵不是同一套寫法。 */
const mainSettingNames = (): Set<string> => {
    const text = readFileSync(path.join(ROOT, STORE), 'utf8');
    return new Set([...text.matchAll(/saveSettings\(\s*['"`]([^'"`]+)['"`]/g)].map(match => match[1]));
};

/** 寫這些鍵的呼叫：setStored* / writeStored* / Storage.setItem / saveSettings，鍵是常量名、它的字面值或主程序的設定名。 */
const writePattern = (keys: Map<string, string>, mainNames: Set<string>) => {
    const literals = new Set([...keys.values(), ...mainNames]);
    const keyPattern = [...keys.keys(), ...[...literals].map(value => `['"\`]${value}['"\`]`)].join('|');
    return new RegExp(`(?:setStored\\w*|writeStored\\w*|localStorage\\.setItem|sessionStorage\\.setItem|saveSettings)\\(\\s*(?:${keyPattern})`);
};

describe('D510 desktop preferences are written only through their store', () => {
    it('finds the keys and the store\'s own writes, so the patterns still match something', () => {
        expect(desktopKeys().get('CLOSE_TO_TRAY_STORAGE_KEY')).toBe('close_to_tray');
        expect(desktopKeys().size).toBeGreaterThan(10);
        const storeText = readFileSync(path.join(ROOT, STORE), 'utf8');
        expect(mainSettingNames().has('CLOSE_TO_TRAY')).toBe(true);
        expect(storeText.split('\n').filter(line => writePattern(desktopKeys(), mainSettingNames()).test(line)).length).toBeGreaterThan(5);
        // 兩種寫法各自都認得出來。
        const write = writePattern(desktopKeys(), mainSettingNames());
        expect(write.test("localStorage.setItem('close_to_tray', '1')")).toBe(true);
        expect(write.test("await window.electron.saveSettings('CLOSE_TO_TRAY', true)")).toBe(true);
        expect(write.test("await window.electron.saveSettings('OPENAI_API_URL', url)")).toBe(false);
    });

    it('writes none of them outside src/stores/useDesktopSettingsStore.ts', () => {
        const write = writePattern(desktopKeys(), mainSettingNames());
        const offenders = listSources('src')
            .filter(file => file !== STORE)
            .flatMap(file => readFileSync(path.join(ROOT, file), 'utf8').split('\n')
                .map((line, index) => (write.test(line) ? `${file}:${index + 1}` : null))
                .filter((hit): hit is string => hit !== null));
        expect(offenders, 'D510：这些桌面偏好以主进程为准，只经 useDesktopSettingsStore 的 setter / IPC 写').toEqual([]);
    });
});
