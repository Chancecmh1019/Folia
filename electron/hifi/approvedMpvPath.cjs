'use strict';

const fs = require('fs');
const path = require('path');

// 主程序從系統檔案框拿到的手動 mpv 路徑，單獨存在 userData/hifi-runtime/ 下的一個小 JSON 裡：通用的
// save-settings 只寫共享的 electron-store，碰不到這裡，主窗口裡被注入的指令碼沒法自己批准一個程式給主程序執行。

const APPROVED_PATH_SEGMENTS = Object.freeze(['hifi-runtime', 'approved-mpv-path.json']);
/**
 * 早先存這份批准的 electron-store 鍵。save-settings 能寫它，所以裡面的值不一定出自檔案框：不再讀它、
 * 也不搬過來（分不清是誰寫的），save-settings 拒寫。
 */
const LEGACY_MANUAL_PATH_SETTING_KEY = 'hifi_mpv_manual_path';

/** save-settings 不許寫的鍵（主程序自己管的 HiFi 狀態）。 */
const isReservedHifiSettingKey = key => key === LEGACY_MANUAL_PATH_SETTING_KEY;

/**
 * 批准路徑的讀寫：get() 沒存過時為 null，檔案壞了就拋（呼叫方記一行、當成沒批准）；set(null) 刪掉檔案。
 * 先寫臨時檔案再改名，寫到一半退出不會留下半個 JSON。
 */
const createApprovedMpvPathStore = ({ getUserDataPath, fsModule = fs, pathModule = path } = {}) => {
    if (typeof getUserDataPath !== 'function') throw new TypeError('HiFi approved mpv path store needs getUserDataPath');
    const filePath = () => pathModule.join(getUserDataPath(), ...APPROVED_PATH_SEGMENTS);

    const get = () => {
        let text;
        try {
            text = fsModule.readFileSync(filePath(), 'utf8');
        } catch (error) {
            if (error && error.code === 'ENOENT') return null;
            throw error;
        }
        const parsed = JSON.parse(text);
        return parsed && typeof parsed.path === 'string' ? parsed.path : null;
    };

    const set = value => {
        const target = filePath();
        if (value === null) {
            fsModule.rmSync(target, { force: true });
            return;
        }
        if (typeof value !== 'string') throw new TypeError('HiFi approved mpv path must be a string or null');
        fsModule.mkdirSync(pathModule.dirname(target), { recursive: true });
        const staging = `${target}.tmp`;
        fsModule.writeFileSync(staging, `${JSON.stringify({ path: value })}\n`, 'utf8');
        fsModule.renameSync(staging, target);
    };

    return { get, set, filePath };
};

module.exports = {
    APPROVED_PATH_SEGMENTS,
    LEGACY_MANUAL_PATH_SETTING_KEY,
    isReservedHifiSettingKey,
    createApprovedMpvPathStore,
};
