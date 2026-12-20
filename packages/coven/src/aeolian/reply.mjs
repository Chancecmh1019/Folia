// packages/coven/src/aeolian/reply.mjs
// Aeolian 發到 GitHub 上的文字。回覆正文是模型根據不可信的 issue 寫的，又是用維護者本人的賬號發出去，
// 發之前在這裡清洗：去掉 HTML 和隱藏註釋（不能偽造認領、triage 的標記）、@提及（不替別人叫人）、
// 白名單以外的連結（不貼釣魚連結）和圖片；#編號只留給這次給過的候選。首行總是固定的抬頭，
// 所以模型的文字不會被當成 `coven:` 認領或 `/triage`、`/aeolian` 這類命令（它們都只看首行）。

const MARKER_PREFIX = '<!-- aeolian:v1 ';
const MARKER = /<!-- aeolian:v1 (\{[\s\S]*?\}) -->/;
const MAX_REPLY_CHARS = 6000;

/** 評論裡給指令碼讀的隱藏標記。JSON 裡的 `>` 轉義掉，免得提前結束註釋。 */
export const renderMarker = data => `${MARKER_PREFIX}${JSON.stringify(data).replace(/>/g, '\\u003e')} -->`;

export function parseMarker(body) {
    const match = MARKER.exec(String(body ?? ''));
    if (!match) return null;
    try {
        return JSON.parse(match[1]);
    } catch {
        return null;
    }
}

/** 連結留不留：字首在白名單裡；指向 issue、PR、討論的，編號還得在這次允許引用的裡面（不然等於繞過 #編號 的限制）。 */
function allowedUrl(url, prefixes, allowedRefs = []) {
    if (!prefixes.some(prefix => url === prefix || url.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || url.startsWith(`${prefix}#`) || url.startsWith(`${prefix}?`))) return false;
    const ref = /\/(?:issues|pull|discussions)\/(\d+)/.exec(url);
    return !ref || allowedRefs.includes(Number(ref[1]));
}

/**
 * 清洗模型寫的回覆。
 * @param {string} text
 * @param {{ linkPrefixes?: string[], allowedRefs?: number[], scrub?: (text: string) => string, maxChars?: number }} options
 */
export function sanitizeReply(text, { linkPrefixes = [], allowedRefs = [], scrub = value => value, maxChars = MAX_REPLY_CHARS } = {}) {
    let out = scrub(String(text ?? ''))
        .replace(/\r\n/g, '\n')
        .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/<[^>\n]*>/g, '');
    // HTML 實體（&#64; 就是 @）原樣顯示，不讓它在渲染時變成別的字元
    out = out.replace(/&(?=#|[a-z][a-z0-9]*;)/gi, '&amp;');
    // 引用式連結的定義（[1]: //example.com）：不在白名單的整行去掉
    out = out.replace(/^ {0,3}\[[^\]\n]+\]:[ \t]*(\S+).*$/gm, (whole, url) => (allowedUrl(url.replace(/^<|>$/g, ''), linkPrefixes, allowedRefs) ? whole : ''));
    // Markdown 連結：白名單裡的留著，別的只留文字
    out = out.replace(/\[([^\]]*)\]\(([^)\s]*)[^)]*\)/g, (whole, label, url) => (allowedUrl(url, linkPrefixes, allowedRefs) ? whole : `${label}（链接已移除）`));
    // 裸連結
    out = out.replace(/\b(?:https?|ftp|file|javascript|data):\/*[^\s)\]>]*/gi, url => (allowedUrl(url, linkPrefixes, allowedRefs) ? url : '[链接已移除]'));
    out = out.replace(/\bwww\.[^\s)\]>]+/gi, '[链接已移除]');
    // 省掉協議的連結（//example.com/x）
    out = out.replace(/(?<![\w:/])\/\/[\w-]+(?:\.[\w-]+)+[^\s)\]>]*/g, '[链接已移除]');
    out = out.replace(/@(?=[\w-])/g, '@\u200b');
    // 別的儲存庫的引用（owner/repo#12）和 GH-12 也會在對方時間線上留痕：一律去掉連結效果
    out = out.replace(/([\w.-]+\/[\w.-]+)#(\d+)/g, '$1#\u200b$2');
    out = out.replace(/\bGH-(\d+)/gi, (whole, number) => `${whole.slice(0, 3)}\u200b${number}`);
    out = out.replace(/(^|[^\w&])#(\d+)\b/g, (whole, before, number) => (allowedRefs.includes(Number(number)) ? whole : `${before}#\u200b${number}`));
    out = out.trim();
    if (out.length > maxChars) out = `${out.slice(0, maxChars - 1)}…`;
    return out;
}

/**
 * 去掉本機路徑（Windows 磁碟機代號路徑、UNC、/Users、/home、/tmp 下的路徑）：檢查的輸出、出錯的原文裡常帶著使用者名稱和目錄。
 * 只公開說明、通知時用；給代理看的原樣留著。
 */
export const redactLocalPaths = text => String(text ?? '')
    // 帶引號的路徑裡可以有空格
    .replace(/(["'`])[A-Za-z]:[\\/][^"'`\n]*\1/g, '$1[本机路径]$1')
    .replace(/(?<![\w/])[A-Za-z]:[\\/][^\s'"`)\]>|]*/g, '[本机路径]')
    .replace(/\\\\[^\s'"`)\]>|]+/g, '[本机路径]')
    .replace(/(?<![\w.])\/(?:Users|home|tmp|var\/folders|private)\/[^\s'"`)\]>|]*/g, '[本机路径]');

/** 留言的署名，跟在樂譜術語後面。 */
export const SIGNATURE = '*by Aeolian Composer*';

/**
 * 留言按 Coven 的樂譜術語起頭：給作者的回覆是 Recitativo（宣敘），停下等維護者是 Fermata（延長記號），
 * 出錯停下是 Caesura（中斷）；關閉、合併用 Fine（曲終）；往 PR 上推修復是 Variations（變奏：在作者的主題上改）；
 * 開出 PR 是 Exposition（呈示部：主題第一次完整亮出來）。
 */
export const MOVEMENTS = { reply: 'Recitativo', waiting: 'Fermata', blocked: 'Caesura', close: 'Fine', fix: 'Variations', pr: 'Exposition' };

/**
 * 給 issue 作者的回覆。
 * @param {{ body: string, owner: string, verdict: string, trigger: { at: string }, round?: number|null, closing: boolean, footer?: string }} input
 */
export function renderReply({ body, owner, verdict, trigger, round = null, closing, footer }) {
    const head = `**${MOVEMENTS.reply}** · ${SIGNATURE}（维护者 ${owner} 请求处理）`;
    const notice = closing
        ? `${MOVEMENTS.close}：这个 issue 会先关闭。判断有误请直接回复，维护者会复核。`
        : '判断有误请直接回复，维护者会复核。';
    const tail = [footer, notice].filter(Boolean).join(' ');
    return [head, '', body, '', `<sub>${tail}</sub>`, renderMarker({ kind: 'reply', verdict, trigger: trigger.at, round })].join('\n');
}

/**
 * 停下時留給維護者的說明：首行樂譜術語 + 署名 + 一句原因，下面是模型給維護者的總結（Markdown 原樣排，保留分段和列表），最後是怎麼重來。
 * @param {{ owner: string, code: string, reason: string, summary?: string|null, trigger: { at: string }, label: string, phase?: 'waiting'|'blocked' }} input
 */
export function renderNote({ owner, code, reason, summary = null, trigger, label, phase = 'waiting' }) {
    const what = phase === 'blocked' ? '出错停下' : '停下来等维护者';
    return [
        `**${MOVEMENTS[phase] ?? MOVEMENTS.waiting}** · ${SIGNATURE}：${what}，${reason}（${code}）`,
        ...(summary ? ['', summary] : []),
        '',
        `<sub>维护者 ${owner}：处理完后撤掉再加上 \`${label}\`，Aeolian 会从头再来一次。</sub>`,
        renderMarker({ kind: 'note', code, trigger: trigger.at }),
    ].join('\n');
}

/**
 * 實現、評審路上的通知（開了 PR、評審意見、推了修復、合併了）：首行樂譜術語 + 署名 + 一句話，下面是正文，最後是隱藏標記。
 * kind、round、ref（評審時的 PR 頭）進標記：同一次觸發裡同樣的通知只發一次。
 * @param {{ movement: string, headline: string, body?: string|null, footer?: string|null, kind: string, trigger: { at: string }, round?: number|null, ref?: string|null }} input
 */
export function renderUpdate({ movement, headline, body = null, footer = null, kind, trigger, round = null, ref = null }) {
    return [
        `**${movement}** · ${SIGNATURE}：${headline}`,
        ...(body ? ['', body] : []),
        ...(footer ? ['', `<sub>${footer}</sub>`] : []),
        renderMarker({ kind, trigger: trigger.at, round, ref }),
    ].join('\n');
}
