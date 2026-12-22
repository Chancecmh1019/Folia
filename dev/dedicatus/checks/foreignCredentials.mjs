// dev/dedicatus/checks/foreignCredentials.mjs
// D611：不讀取、不解密別的應用在本機儲存的 cookie、會話或金鑰，也不載入別的應用自帶的原生模組（#725：那是竊密軟體的行為，
// 任何形式都不允許進儲存庫）。只看這次新增的行；合法地處理自家 safeStorage 不會命中這些詞。命中由維護者確認後處理。

/** 新增的程式碼裡出現這些寫法就報。 */
export const FOREIGN_CREDENTIAL_PATTERNS = [
    { pattern: /CryptUnprotectData|ProtectedData\s*\]?\s*::\s*Unprotect|\bUnprotect\s*\(/, what: 'Windows DPAPI 解密' },
    { pattern: /\bos_crypt\b|encrypted_key/, what: 'Chromium 系瀏覽器的 cookie 加密金鑰' },
    { pattern: /['"`]Local State['"`]/, what: 'Chromium 系瀏覽器的 Local State 文件' },
    { pattern: /(Google[\\/]+Chrome|Microsoft[\\/]+Edge|BraveSoftware|Mozilla[\\/]+Firefox|NetEase[\\/]+CloudMusic|Tencent[\\/]+QQMusic|KuGou)[\\/]+.*(User Data|Cookies|Network|Profiles)/i, what: '別的應用的資料目錄' },
    { pattern: /require\(\s*['"`][^'"`]*(Program Files|AppData)[^'"`]*\.node['"`]\s*\)/i, what: '載入別的應用自帶的原生模組' },
];

/**
 * 除了這個檢查自己的檔案（dev/dedicatus/）、測試和文件，全倉都查：原生程式碼（native/）、模組、指令碼、工作流也一樣
 * （#725：任何形式都不允許進儲存庫）。
 */
const UNCHECKED = /^(dev\/dedicatus|test|docs|plan)\/|\.md$/;

/**
 * @param {import('../diff.mjs').FileDiff[]} files parseDiff 的結果
 */
export function checkForeignCredentials(files) {
    const findings = [];
    for (const file of files) {
        if (!file.newPath || UNCHECKED.test(file.newPath)) continue;
        for (const entry of file.added) {
            const hit = FOREIGN_CREDENTIAL_PATTERNS.find(({ pattern }) => pattern.test(entry.text));
            if (!hit) continue;
            findings.push({
                code: 'D611',
                file: file.newPath,
                line: entry.newLine,
                message: `疑似讀取別的應用的憑據（${hit.what}）：這類程式碼不允許進儲存庫（#725），確有誤報請維護者確認`,
                key: `D611:${file.newPath}:${entry.newLine}`,
            });
        }
    }
    return findings;
}
