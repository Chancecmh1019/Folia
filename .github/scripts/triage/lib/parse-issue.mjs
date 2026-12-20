// .github/scripts/triage/lib/parse-issue.mjs
// 從 issue 標題和正文裡提取確定性事實：模板型別、版本號、部署型別、報錯、QR 診斷、是否為空、平臺請求等。
// 這些事實決定追問和關閉，不依賴 LLM。

import { stripHtmlComments } from './sanitize.mjs';

const QR_TITLE = /^\s*\[QR login\]\s*(\w+)\s+login failed/i;
const QR_HEADING = '### Folia QR login diagnostics';

// 從模板檔案內容裡取出可比對的行（去掉 front matter 和空行），用於識別「沒改過的模板文字」。
// Older reports keep their original headings after the public templates are localized.
const LEGACY_ISSUE_TEMPLATE_HEADINGS = [
    '**需求描述**', '**建议方案**', '**可替代方案**',
    '**Bug 描述**', '**重现步骤**', '**报错信息**', '**预期行为**', '**截图**',
    '**设备环境（请填写以下信息）：**', '**附加背景信息**',
];
export function templateLinesFrom(templateSources) {
    const lines = new Set(LEGACY_ISSUE_TEMPLATE_HEADINGS);
    for (const source of templateSources) {
        const body = String(source).replace(/^---\n[\s\S]*?\n---\n/, '');
        for (const line of body.split('\n')) {
            const trimmed = line.trim();
            if (trimmed) lines.add(trimmed);
        }
    }
    return lines;
}

export function detectKind(title, labels) {
    const prefix = /^\s*\[(bug|feature|qr login)\]/i.exec(title ?? '');
    if (prefix) {
        const value = prefix[1].toLowerCase();
        return value === 'qr login' ? 'qr' : value;
    }
    if (labels.includes('bug')) return 'bug';
    if (labels.includes('enhancement')) return 'feature';
    return 'none';
}

export function parseQr(title, body) {
    const titleMatch = QR_TITLE.exec(title ?? '');
    const text = String(body ?? '');
    const hasDiagnostics = text.includes(QR_HEADING);
    if (!titleMatch && !hasDiagnostics) return null;
    // 正文和補充評論裡可能有多份報告，取最後一份的欄位。
    const line = key => [...text.matchAll(new RegExp(`^${key}:\\s*(.+)$`, 'gm'))].at(-1)?.[1].trim() ?? null;
    const appVersion = line('app');
    // build 行：official / self-hosted <平臺> / unofficial (owner/repo@commit)；0.7.17 及更早的報告沒有這一行，為 null。
    const build = /^(official|self-hosted|unofficial)\b/.exec(line('build') ?? '')?.[1] ?? null;
    return {
        provider: (line('provider')?.split(/\s/)[0] ?? titleMatch?.[1] ?? '').toLowerCase() || null,
        appVersion: appVersion && appVersion !== 'unknown' ? appVersion : null,
        failure: line('failure'),
        build,
        origin: line('origin'),
        hasDiagnostics,
    };
}

// 去掉模板原文、示例、標題行、隱藏註釋和 QR 診斷塊後剩下的「使用者真正寫的內容」。
export function effectiveText(body, templateLines) {
    const withoutQr = stripHtmlComments(body).replace(/### Folia QR login diagnostics\s*```[\s\S]*?```/g, '');
    return withoutQr
        .split('\n')
        .filter(line => {
            const trimmed = line.trim();
            if (!trimmed || templateLines.has(trimmed)) return false;
            return !/^\*\*[^*]+\*\*$/.test(trimmed);
        })
        .map(line => line
            .replace(/\[例如[:：][^\]]*\]/g, '')
            .replace(/例如[:：]\s*`[^`]*`/g, ''))
        .join('\n');
}

const VERSION_PATTERNS = [
    /folia-major\s+v?(\d+\.\d+\.\d+(?:-[\w.]+)?)/i,
    /\bFolia\/(\d+\.\d+\.\d+(?:-[\w.]+)?)/,
    /^app:\s*(\d+\.\d+\.\d+(?:-[\w.]+)?)/m,
    /版本[号]?\s*[:：]?\s*v?(\d+\.\d+\.\d+(?:-[\w.]+)?)/,
    /\bv(\d+\.\d+\.\d+(?:-[\w.]+)?)\b/,
    // Folia 仍是 0.x：裸寫的 `0.7.13beta` 也算；前後不能再接 `.數字`，避免把 IP 當成版本號。
    /(?<![\w./])(0\.\d{1,2}\.\d{1,3})(?!\.?\d)/,
];

export function extractVersion(text) {
    for (const pattern of VERSION_PATTERNS) {
        const match = pattern.exec(text);
        if (match) return match[1];
    }
    return null;
}

const DEPLOYMENT_PATTERNS = [
    ['electron', /electron|桌面版|桌面端|客户端|desktop|\.exe\b|\.dmg\b|appimage|安装包/i],
    ['docker', /docker|compose|自部署/i],
    ['cloudflare', /cloudflare/i],
    ['web', /网页版|在线部署|浏览器访问|web\s*版/i],
];

export function extractDeployment(text) {
    for (const [kind, pattern] of DEPLOYMENT_PATTERNS) {
        if (pattern.test(text)) return kind;
    }
    return null;
}

export const hasImage = text => /!\[[^\]]*\]\([^)]*\)|<img\b|user-attachments\//i.test(text);

export function hasErrorLog(text) {
    return /```/.test(text)
        || hasImage(text)
        || /\b\w*(?:Error|Exception)\b/.test(text)
        || /\bUncaught\b/.test(text)
        || /^\s*at\s+\S+.*:\d+/m.test(text);
}

// 去掉程式碼塊、圖片後的正文長度，用來判斷是否值得生成 TL;DR。
export function proseLength(text) {
    return String(text ?? '')
        .replace(/```[\s\S]*?```/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/gi, '')
        .replace(/\s+/g, '')
        .length;
}

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REQUEST_VERBS = /支持|接入|添加|加个|加入|增加|适配|对接|能不能|可以.*吗|support|add\b|integrat/i;

const REMOVAL_WORDS = /移除|去掉|去除|删除|删掉|拿掉|不接|不要|不需要|不含|关闭|禁用|remove|without|disable/i;
const isHeadingLine = line => /^\s*#{1,6}\s+\S/.test(line) || /^\s*\*\*[^*]+\*\*\s*[:：]?\s*$/.test(line);

// 提到平臺名的行裡，排除「要去掉這些平臺」的說法：所在行或所在小節標題帶有移除一類的詞（#1298：「完全移除的部分」下列出 Spotify / YouTube）。
function platformMentionLines(text) {
    const lines = [];
    let removingSection = false;
    for (const line of String(text).split('\n')) {
        if (isHeadingLine(line)) removingSection = REMOVAL_WORDS.test(line);
        if (!removingSection && !REMOVAL_WORDS.test(line)) lines.push(line);
    }
    return lines.join('\n');
}

// 平臺請求的確定性兜底：提到受支援列表之外的平臺名，並帶有「支援 / 接入」一類的動詞。
// 動詞在使用者寫的內容（text）裡找；平臺名在保留了小節標題的原文（rawText）裡找，才認得出「移除」小節。
export function detectProviderRequest(title, text, kind, providerConfig, rawText = text) {
    if (kind === 'bug' || kind === 'qr') return { isRequest: false, platforms: [] };
    const haystack = `${title ?? ''}\n${text}`;
    const mentions = platformMentionLines(`${title ?? ''}\n${rawText}`);
    const platforms = providerConfig.platformNames.filter(name => new RegExp(escapeRegExp(name), 'i').test(mentions));
    return { isRequest: platforms.length > 0 && REQUEST_VERBS.test(haystack), platforms };
}

// 正文結構的計數（去掉程式碼塊、模板原文）：列表項條數與小節標題數（`#` 標題或獨佔一行的粗體）。
// 用來給「一個 issue 塞了一長串需求」的判斷兜底，LLM 判了也要過這道確定性門檻。
export function countStructure(body, templateLines) {
    const lines = stripHtmlComments(String(body ?? ''))
        .replace(/```[\s\S]*?```/g, '')
        .split('\n')
        .filter(line => line.trim() && !templateLines.has(line.trim()));
    return {
        listItems: lines.filter(line => /^\s*(?:[-*+]|\d+[.)、])\s+\S/.test(line)).length,
        sections: lines.filter(isHeadingLine).length,
    };
}

// 彙總所有確定性事實。`extraText` 是作者後續的補充評論，追問是否補齊時一起算。
export function extractFacts({ title, body, labels, extraText = '' }, { templateLines, config }) {
    const kind = detectKind(title, labels);
    // 診斷報告也可能是作者後來在評論裡補的。
    const qr = parseQr(title, `${body ?? ''}\n${extraText}`);
    const text = `${effectiveText(body, templateLines)}\n${extraText}`.trim();
    const rawWithExtra = `${body ?? ''}\n${extraText}`;
    const meaningful = text.replace(/^\s*(?:[-*]|\d+\.)\s*/gm, '').replace(/[\s:：\-—_*#>`]/g, '');
    return {
        kind,
        qr,
        // 建置類別：診斷報告的 build 行，或設定裡複製的版本資訊行末尾的固定標記（src/utils/buildProvenance.ts）。
        unofficialBuild: qr?.build === 'unofficial' || /·\s*Unofficial build\b/.test(rawWithExtra),
        selfHosted: qr?.build === 'self-hosted' || /·\s*Self-hosted\b/.test(rawWithExtra),
        version: extractVersion(rawWithExtra.replace(/例如[:：]\s*`[^`]*`/g, '').replace(/\[例如[:：][^\]]*\]/g, '')),
        deployment: extractDeployment(text) ?? (qr?.hasDiagnostics && /Electron\//.test(body ?? '') ? 'electron' : null),
        hasErrorLog: hasErrorLog(text),
        effectivelyEmpty: meaningful.length < 15 && !hasImage(text),
        proseLength: proseLength(text),
        providerRequest: detectProviderRequest(title, text, kind, config.providerRequest, `${stripHtmlComments(body ?? '')}\n${extraText}`),
        structure: countStructure(body, templateLines),
    };
}
