// .github/scripts/triage/lib/sanitize.mjs
// 文本清洗：送進 LLM 之前的壓縮與憑據擦除，以及 LLM 輸出寫回 GitHub 之前的無害化。
// 按專案約定 IP、裝置資訊、錯誤原文都不脫敏，只擦憑據的值。

const CREDENTIAL_PLACEHOLDER = '[已移除凭据]';

const CREDENTIAL_PATTERNS = [
    // Cookie / Set-Cookie / Authorization 整行都可能帶會話，整行擦掉。
    [/^(\s*(?:set-)?cookie\s*[:=]).*$/gim, `$1 ${CREDENTIAL_PLACEHOLDER}`],
    [/^(\s*authorization\s*[:=]).*$/gim, `$1 ${CREDENTIAL_PLACEHOLDER}`],
    [/\b(bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${CREDENTIAL_PLACEHOLDER}`],
    // 網易雲 / QQ 音樂的會話鍵：只擦 `鍵=值` 裡的值，`hasMusicU: false` 這類布林欄位不受影響。
    [/\b(MUSIC_[UA]|__csrf|NMTID|qm_keyst|qqmusic_key|psrf_[a-z_]+|p_skey|skey|uin)=([^;\s&"']+)/gi, `$1=${CREDENTIAL_PLACEHOLDER}`],
    [/\bsk-[A-Za-z0-9]{20,}\b/g, CREDENTIAL_PLACEHOLDER],
    [/\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{20,}\b/g, CREDENTIAL_PLACEHOLDER],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, CREDENTIAL_PLACEHOLDER],
    // 長隨機串（十六進位制 ≥32 或 base64 ≥40）大機率是 token；完整 git sha 也會被擦，代價可以接受。
    [/\b[0-9a-f]{32,}\b/gi, CREDENTIAL_PLACEHOLDER],
    // base64 段不含 `/`，否則長檔案路徑會被誤傷；還要求大小寫和數字混排，排除長英文單詞串。
    [/[A-Za-z0-9+_-]{40,}={0,2}/g, match => (/[A-Z]/.test(match) && /[a-z]/.test(match) && /\d/.test(match) ? CREDENTIAL_PLACEHOLDER : match)],
];

export function scrubCredentials(text) {
    let out = String(text ?? '');
    for (const [pattern, replacement] of CREDENTIAL_PATTERNS) out = out.replace(pattern, replacement);
    return out;
}

export const stripHtmlComments = text => String(text ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');

export const replaceImages = text => String(text ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片]')
    .replace(/<img\b[^>]*>/gi, '[图片]');

// 超長程式碼塊只保留頭尾：報錯棧的關鍵資訊通常在開頭幾行和最後幾行。
export function trimCodeBlocks(text, maxLines) {
    return String(text ?? '').replace(/```([^\n]*)\n([\s\S]*?)```/g, (whole, lang, inner) => {
        const lines = inner.replace(/\n$/, '').split('\n');
        if (lines.length <= maxLines) return whole;
        const head = lines.slice(0, Math.max(1, maxLines - 10));
        const tail = lines.slice(-5);
        return `\`\`\`${lang}\n${head.join('\n')}\n…（省略 ${lines.length - head.length - tail.length} 行）…\n${tail.join('\n')}\n\`\`\``;
    });
}

// 按頭尾截斷：模板的環境資訊在末尾，只截頭部會丟掉版本號。
export function truncateHeadTail(text, headChars, tailChars) {
    const value = String(text ?? '');
    if (value.length <= headChars + tailChars) return value;
    return `${value.slice(0, headChars)}\n…（中间省略 ${value.length - headChars - tailChars} 字）…\n${value.slice(-tailChars)}`;
}

// 送進 LLM 的正文：去隱藏註釋、圖片換佔位、擦憑據、壓縮程式碼塊、頭尾截斷。
export function prepareBodyForLlm(body, { headChars, tailChars, codeBlockMaxLines }) {
    const cleaned = trimCodeBlocks(scrubCredentials(replaceImages(stripHtmlComments(body))), codeBlockMaxLines).trim();
    return truncateHeadTail(cleaned, headChars, tailChars);
}

// LLM 生成的文字寫進評論前的無害化：不留連結、HTML、@提及和 #引用，防止被操縱去通知別人或貼釣魚連結。
// escapeMarkdown 為 true 時把 Markdown 符號轉義而不是刪掉，`VITE_NETEASE_API_BASE` 這類名字才不會被吃掉下劃線。
export function neutralizeLlmText(text, maxChars, { escapeMarkdown = false } = {}) {
    let out = String(text ?? '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]*>/g, '')
        .replace(/\b(?:https?|ftp|file|javascript|data):\/*\S*/gi, '[链接已移除]')
        .replace(/\bwww\.\S+/gi, '[链接已移除]')
        .replace(/@/g, '@​')
        .replace(/#(?=\d)/g, '#​')
        .replace(/[`*_~|>]/g, escapeMarkdown ? '\\$&' : '')
        .replace(/\s+/g, ' ')
        .trim();
    // 截斷時別留下孤立的轉義反斜槓，否則會轉義掉後面的省略號。
    if (out.length > maxChars) out = `${out.slice(0, maxChars - 1).replace(/\\$/, '')}…`;
    return escapeMarkdown ? out.replace(/^(#|[-+]\s|\d+[.)]\s)/, '\\$1') : out;
}
