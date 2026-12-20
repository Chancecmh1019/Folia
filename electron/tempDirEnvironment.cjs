"use strict";

// electron/tempDirEnvironment.cjs
// Windows 上 TEMP / TMP 有時被存成不展開的字串型別（最佳化工具或手動改登入檔），值裡留著字面的
// %USERPROFILE%。os.tmpdir() 原樣返回它，path.resolve 再把它拼到當前目錄下，變成一個不存在的
// 相對路徑（#690：D:\ruanjian\Folia\%USERPROFILE%\AppData\Local\Temp）。網易上游、分析 sidecar
// 都按 os.tmpdir() 取臨時目錄，所以在 main.cjs 最前面就地展開，而不是在各處另選目錄。

// os.tmpdir() 在 Windows 上依次讀 TEMP、TMP。
const TEMP_KEYS = ['TEMP', 'TMP'];
const ENV_REFERENCE = /%([^%]+)%/g;

// Windows 的環境變數名不分大小寫；process.env 本身已經如此，測試傳進來的普通物件不是。
const lookup = (env, name) => {
  if (env[name] !== undefined) return env[name];
  const key = Object.keys(env).find(candidate => candidate.toUpperCase() === name.toUpperCase());
  return key === undefined ? undefined : env[key];
};

/**
 * 展開 TEMP / TMP 裡的 %NAME% 引用並寫回 env，返回實際改動的項（{ key, from, to }）。
 * 只展開一層、只認已定義的變數，與系統展開 REG_EXPAND_SZ 的行為一致；引用不到的原樣留著。
 * 非 Windows 平臺不做任何事。
 */
function repairTempDirEnvironment({ platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32') return [];
  const repairs = [];
  for (const key of TEMP_KEYS) {
    const from = env[key];
    if (typeof from !== 'string' || !from.includes('%')) continue;
    const to = from.replace(ENV_REFERENCE, (reference, name) => {
      const value = lookup(env, name);
      return typeof value === 'string' && value && !value.includes('%') ? value : reference;
    });
    if (to === from) continue;
    env[key] = to;
    repairs.push({ key, from, to });
  }
  return repairs;
}

module.exports = {
  repairTempDirEnvironment,
};
