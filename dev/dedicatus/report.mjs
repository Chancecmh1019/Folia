import fs from 'node:fs';
import { codeInfo } from './codes.mjs';
// dev/dedicatus/report.mjs
// 把檢查結果寫出來：給人讀的文本、給 Aeolian 讀的 JSON、給 GitHub 的註解和 job summary。
// 對外輸出要剋制（README 的“輸出”一節）：每條一行，只寫程式碼和位置；不發 PR 評論，job summary 最多列 SUMMARY_LIMIT 行；
// 給人看的版本先排序，GitHub 上再合併（compressForReaders）。

const SUMMARY_LIMIT = 30;
/** 同一檔案同一條通用規則超過這麼多處，合成一行。 */
const FOLD_AT = 3;
/** 風格類（縮排、引號、換行）：都能自動修。 */
const STYLE_CODE = /^D43[0-2]$/;
/** 通用的 ESLint 規則（typescript-eslint、react-hooks、通用約定、抑制註釋、其他嚴格規則、多餘的條件判斷）。 */
const GENERIC_CODE = /^D4([0-2]\d|9\d)$/;
export const FIX_STYLE_COMMAND = 'npm run lint:fix-style';

/** 一條結果的級別：結果自己帶的（合成的提示是 notice），否則按程式碼表。 */
export const levelOf = finding => finding.level ?? codeInfo(finding.code)?.level ?? 'error';

/**
 * 排序：專案規則（邊界、播放、憑據、IPC……）在前，通用 ESLint 規則其次，風格再次；合成的提示（notice：“另有 N 條
 * 不在新寫的行上”）放最後，它們沒有行號、作者也改不了，排在前面會把真問題擠出 GitHub 的前 10 條註解（#741 演習裡佔了 8 條）。
 */
const rankOf = finding => (finding.level === 'notice' ? 3 : STYLE_CODE.test(finding.code) ? 2 : GENERIC_CODE.test(finding.code) ? 1 : 0);

/**
 * 給人看的版本：專案規則排在最前面。GitHub 註解和 job summary 還要合併（fold）：風格問題每個“檔案 × 規則”合成一行，
 * 指向自動修復的命令；同一檔案同一條通用規則超過 FOLD_AT 處的也合成一行。GitHub 每個步驟只顯示前 10 個註解、
 * summary 只列前 SUMMARY_LIMIT 行，不合並的話一個 2 空格縮排的新檔案就能把真正要看的問題全擠掉。
 * 本機的文字輸出只排序不合並：要改的人得看到每一處在哪一行。JSON（給 Aeolian）既不排序也不合並。
 * @param {import('./baseline.mjs').Finding[]} fresh
 * @param {{ fold?: boolean }} [options]
 * @returns {{ findings: import('./baseline.mjs').Finding[], styleCount: number }}
 */
export function compressForReaders(fresh, { fold = true } = {}) {
    const groups = new Map();
    const kept = [];
    let styleCount = 0;
    for (const finding of fresh) {
        const rank = rankOf(finding);
        if (rank === 2 && finding.line) styleCount += 1;
        if (!fold || rank === 0 || !finding.rule || !finding.line) {
            kept.push(finding);
            continue;
        }
        const key = `${finding.file}\u0000${finding.rule}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(finding);
    }
    for (const group of groups.values()) {
        const [first] = group;
        if (rankOf(first) === 2) {
            kept.push({ ...first, message: `${first.rule}：這個檔案有 ${group.length} 處，都能自動修（${FIX_STYLE_COMMAND}）`, key: `${first.code}:${first.file}:style:${first.rule}` });
        } else if (group.length > FOLD_AT) {
            kept.push({ ...first, message: `${first.message}（這個檔案裡這條規則共 ${group.length} 處）`, key: `${first.code}:${first.file}:many:${first.rule}` });
        } else {
            kept.push(...group);
        }
    }
    const findings = kept
        .map((finding, index) => ({ finding, index }))
        .sort((a, b) => rankOf(a.finding) - rankOf(b.finding) || a.index - b.index)
        .map(({ finding }) => finding);
    return { findings, styleCount };
}

const location = finding => {
    const at = finding.line ? `${finding.file}:${finding.line}${finding.column ? `:${finding.column}` : ''}` : finding.file;
    return finding.to ? `${at} → ${finding.to}` : at;
};

export const formatLine = finding => {
    const rule = finding.rule && finding.code === 'D490' ? ` [${finding.rule}]` : '';
    return `${finding.code}${rule} [${levelOf(finding)}] ${location(finding)}：${finding.message}`;
};

export function printText(result, { showKnown = false } = {}) {
    const lines = [];
    const { findings, styleCount } = compressForReaders(result.fresh, { fold: false });
    for (const finding of findings) lines.push(formatLine(finding));
    if (styleCount > 0) lines.push('', `風格問題 ${styleCount} 處（縮排、引號、換行），都能自動修：${FIX_STYLE_COMMAND}`);
    if (showKnown && result.known.length > 0) {
        lines.push('', `基線內的已知問題（${result.known.length} 條）：`);
        for (const finding of result.known) lines.push(`  ${formatLine(finding)}`);
    }
    if (lines.length > 0) lines.push('');
    lines.push(summaryLine(result));
    console.log(lines.join('\n'));
}

export function summaryLine(result) {
    const errors = result.fresh.filter(finding => levelOf(finding) === 'error').length;
    const parts = [`新問題 ${result.fresh.length} 條（error ${errors}）`];
    if (result.knownCount !== undefined) parts.push(`基線內 ${result.knownCount} 條`);
    parts.push(`模式 ${result.mode}`);
    return `Dedicatus：${parts.join('，')}`;
}

/** GitHub 工作流命令的轉義：訊息裡轉義 % \r \n，屬性裡再加 : 和 ,。 */
const escapeData = text => String(text).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = text => escapeData(text).replace(/:/g, '%3A').replace(/,/g, '%2C');

export function printGithub(result) {
    const { findings, styleCount } = compressForReaders(result.fresh);
    for (const finding of findings) {
        const level = levelOf(finding);
        const command = level === 'error' ? 'error' : level === 'warning' ? 'warning' : 'notice';
        const props = [`file=${escapeProperty(finding.file)}`];
        if (finding.line) props.push(`line=${finding.line}`);
        if (finding.column) props.push(`col=${finding.column}`);
        props.push(`title=${escapeProperty(finding.code)}`);
        const message = finding.to ? `→ ${finding.to}：${finding.message}` : finding.message;
        console.log(`::${command} ${props.join(',')}::${escapeData(message)}`);
    }
    console.log(summaryLine(result));

    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryFile) return;
    const out = [`**${summaryLine(result)}**`, ''];
    if (findings.length > 0) {
        out.push('```');
        for (const finding of findings.slice(0, SUMMARY_LIMIT)) out.push(`${finding.code} ${location(finding)}`);
        out.push('```');
        if (findings.length > SUMMARY_LIMIT) out.push(`另有 ${findings.length - SUMMARY_LIMIT} 行，見註解 / ${findings.length - SUMMARY_LIMIT} more in annotations.`);
        if (styleCount > 0) out.push('', `風格問題 ${styleCount} 處（縮排、引號、換行），都能自動修：\`${FIX_STYLE_COMMAND}\` / ${styleCount} style issues, all auto-fixable: \`${FIX_STYLE_COMMAND}\``);
        out.push('', '程式碼說明見 `dev/dedicatus/README.md` 和 `dev/dedicatus/codes.mjs`。');
    }
    fs.appendFileSync(summaryFile, `${out.join('\n')}\n`);
}

export function printJson(result) {
    console.log(JSON.stringify({
        mode: result.mode,
        exitCode: result.exitCode,
        fresh: result.fresh.map(finding => ({ ...finding, level: levelOf(finding) })),
        known: result.known.map(finding => ({ ...finding, level: levelOf(finding) })),
    }, null, 2));
}
