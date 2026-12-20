// electron/debug/redactCredentials.cjs
// 寫進執行日誌和日誌面板之前，把登入憑據的值換成 <redacted>。別的照記（IP、錯誤原文、請求路徑都要留著查問題），
// 只動值本身：哪個引數、哪個 Cookie 名在場仍看得出來。
//
// 憑據進日誌的路子：有的平臺介面把整串 Cookie 放在請求地址的 `cookie=` 裡，本地後端（"Request Success: [eapi]
// /song/url?…&cookie=…"）和出錯日誌會把整個地址連同解碼後的 Cookie 寫出來；也有把 Cookie 頭或帶 cookie 欄位的物件整個打出來的。

const REDACTED = '<redacted>';

const fs = require('fs');
const path = require('path');

/**
 * 登入態的 Cookie 名：各平臺在自己的目錄裡放一個 credentialCookies.cjs（匯出名字陣列），這裡逐個目錄找來合起來，
 * 不在這裡寫平臺。讀不到的目錄跳過：少認幾個名字時地址裡的 cookie= 和 Cookie 頭照樣會被換掉。
 */
const loadCredentialCookieNames = (root = path.join(__dirname, '..')) => {
    let folders = [];
    try {
        folders = fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
    } catch {
        return [];
    }
    return folders.flatMap((folder) => {
        const file = path.join(root, folder, 'credentialCookies.cjs');
        if (!fs.existsSync(file)) return [];
        try {
            const names = require(file);
            return Array.isArray(names) ? names.filter(name => typeof name === 'string' && /^\w+$/.test(name)) : [];
        } catch {
            return [];
        }
    });
};

const CREDENTIAL_COOKIE_NAMES = loadCredentialCookieNames();

const RULES = [
    // 地址裡的 ?cookie= / &cookie=：到下一個 & 或行尾。解碼過的值裡有空格和分號（"MUSIC_U=…; os=pc"），不能停在空白上。
    [/([?&]cookie=)[^&\r\n]*/gi, `$1${REDACTED}`],
    // JSON 或打出來的物件裡的 cookie 欄位："cookie":"…"、cookie: '…'。hasLoginCookie 之類的名字不算。
    [/((?:^|[^\w])["']?(?:set-)?cookie["']?\s*:\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/gim, `$1"${REDACTED}"`],
    // 沒加引號的 Cookie / Set-Cookie 頭：到行尾。加了引號的是上一條的欄位，已經換過了。
    [/(^|[\s{,;])((?:set-)?cookie:(?!\s*["'])\s*)[^\r\n]*/gim, `$1$2${REDACTED}`],
    // 散落在別處的登入 Cookie：名字=值。一個名字都沒找到時沒有這一條（空的 (?:) 會配上每一個 =）。
    ...(CREDENTIAL_COOKIE_NAMES.length > 0
        ? [[new RegExp(`(\\b(?:${CREDENTIAL_COOKIE_NAMES.join('|')})=)[^;&\\s"',]+`, 'g'), `$1${REDACTED}`]]
        : []),
];

/** 一行日誌去掉憑據的值；不是字串原樣返回。 */
const redactCredentials = (text) => {
    if (typeof text !== 'string' || !text) return text;
    let result = text;
    for (const [pattern, replacement] of RULES) result = result.replace(pattern, replacement);
    return result;
};

module.exports = { REDACTED, redactCredentials };
