import { FOLIA_PROJECT_URL } from '../../projectLinks';
import type { LoginDiagnosticLine, LoginFailureKind, LoginSelfCheckError, LoginSelfCheckHost, LoginSelfCheckResult, OnlineProviderId } from '../../../types/onlineMusic';
import type { LoginFailure } from '../../../types/loginFailure';

// src/services/onlineMusic/login/loginDiagnosticReport.ts
// 掃碼登入診斷報告的格式。報告是給使用者原樣貼進 issue 的，所以用固定的英文欄位、包在程式碼塊裡，
// 不隨介面語言變化。幾段：本輪登入的時間線、視窗顯示的那一種情況、失敗後的主動自檢、provider 自己的行
// （provider 用這裡的 diagnosticLine 一行一行寫好再交進來）。介面已告知使用者報告裡有哪些資料
// （版本、網路卡與 IP、代理設定、請求記錄與錯誤原文）；憑據的值從不進報告。

// diagnosticLine 寫出來的行，和每一行寫成的那句話。報告只原樣印這裡記著的；別的東西整行轉成字串再印。
// 印的是這裡記著的那句話，不讀行上的 text：行寫成之後改不了（行本身也凍住了）。
const builtLines = new WeakMap<object, string>();

type DiagnosticValue = string | number | boolean | null | undefined | LoginDiagnosticLine;

// 一樣不知道是什麼的東西的字樣。沒有原型的物件轉不成字串：那也不能讓報告出不來。
const asText = (value: unknown): string => {
    try {
        return String(value);
    } catch {
        return Object.prototype.toString.call(value);
    }
};

// 一段文字放在一行裡：裡面的換行換成 /，一行還是一行。
const onOneLine = (text: string | undefined): string => (text ?? '').replace(/\s*\n\s*/g, ' / ');

// 放進一行裡的一個值：數和是否原樣印，沒有值是一個短橫；一段文字原樣放進來（換行折成 /）；
// 另一行（diagnosticLine 寫的一小段）原樣接上。
const diagnosticValue = (value: DiagnosticValue): string => {
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (value == null) return '-';
    if (typeof value === 'object') return builtLines.get(value) ?? onOneLine(asText(value));
    return onOneLine(value);
};

// 是不是當作模板的標籤來叫的：模板裡寫死的那幾段是一個凍住的、帶著 raw 的陣列。
const isTemplate = (fixed: unknown): fixed is TemplateStringsArray => (
    Array.isArray(fixed) && Object.isFrozen(fixed) && Array.isArray((fixed as { raw?: unknown }).raw)
);

/**
 * provider 寫診斷報告裡自己的一行，只有這一條路。模板裡寫死的字和放進去的值按順序接起來；
 * 一段文字裡的換行折成 /，報告的一行還是一行。當成普通的函式來叫的，幾段字按順序接成一句。
 */
export const diagnosticLine = (fixed: TemplateStringsArray, ...values: DiagnosticValue[]): LoginDiagnosticLine => {
    const text = isTemplate(fixed)
        ? fixed.reduce((text, part, index) => text + diagnosticValue(values[index - 1]) + part)
        : onOneLine([fixed].flat().map((part, index) => (index > 0 ? asText(values[index - 1]) : '') + asText(part)).join(''));
    const line = Object.freeze({ text });
    builtLines.set(line, text);
    return line as LoginDiagnosticLine;
};

// 報告裡 provider 的一行：diagnosticLine 寫的原樣印，別的（mod 交來的一個字串，或者隨便什麼）轉成字串再印。
const formatProviderLine = (line: unknown): string => (
    (typeof line === 'object' && line !== null ? builtLines.get(line) : undefined) ?? onOneLine(asText(line))
);

export type LoginTimelineEvent = {
    at: number;
    event: string;
    detail: Record<string, unknown>;
};

export const LOGIN_TIMELINE_LIMIT = 60;

// UTC 時刻，精確到毫秒。渲染程序時間線和主程序請求記錄都用它，兩邊的行才能對著看。
export const formatDiagnosticClock = (at: number): string => new Date(at).toISOString().slice(11, 23);

const formatDetailValue = (value: unknown): string => {
    if (typeof value === 'string') return /\s/.test(value) || value === '' ? JSON.stringify(value) : value;
    if (typeof value === 'number' || typeof value === 'boolean' || value == null) return String(value);
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
};

const formatTimelineEvent = ({ at, event, detail }: LoginTimelineEvent): string => {
    const fields = Object.entries(detail)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}=${formatDetailValue(value)}`);
    return [`  ${formatDiagnosticClock(at)} ${event}`, ...fields].join(' ');
};

// 登入視窗顯示的那一種情況：它的名字、類別、時刻，和事實（點名的情況已經在第一行，不再重複）。
const formatLoginFailure = ({ case: failed, facts, at }: LoginFailure): string[] => [
    `case: ${failed.id} (kind ${failed.kind}) at ${formatDiagnosticClock(at)}`,
    `facts: ${Object.entries(facts).filter(([key]) => key !== 'case').map(([key, value]) => `${key}=${formatDetailValue(value)}`).join(' ')}`,
];

/** 報告裡的自檢（結構與 core/account/account.contract 的 LibraryLoginSelfCheck 相同；這裡只認結構，不依賴 core）。 */
export type LoginReportSelfCheck =
    | { status: 'running' }
    | { status: 'done'; result: LoginSelfCheckResult; verdict: { kind: string; detail: string | null; proxy: string | null } }
    | { status: 'failed'; message: string };

// 自檢裡從外面來的文字（錯誤原文、後端的錯誤、遠端地址、代理設定）放在一行裡印。
const said = (text: string | null | undefined): string => onOneLine(text ?? '');
// 代理地址裡的使用者名稱和密碼（http://user:pass@host:port）是憑據，報告說過不帶：換成 ***，主機和埠照印。
const withoutProxyPassword = (text: string): string => text.replace(/(\/\/)[^\s/@]+@/g, '$1***@');

const formatSelfCheckError = (error: LoginSelfCheckError): string => (
    `${error.code ?? 'error'}${error.phase ? ` at ${error.phase}` : ''}: ${said(error.message)}`
);

const formatSelfCheckHost = (host: LoginSelfCheckHost): string[] => {
    const dns = host.dns.error
        ? `dns: ${formatSelfCheckError(host.dns.error)} (${host.dns.durationMs}ms)`
        : `dns: ${host.dns.durationMs}ms → ${host.dns.addresses.map(item => `${item.address} (v${item.family})`).join(', ') || 'no address'}${host.dns.fakeIp ? ' [fake-ip]' : ''}`;
    const connections = host.connections.map(connection => (
        `v${connection.family} ${connection.address}: tcp ${connection.tcpMs ?? '-'}ms`
        + `${connection.tlsMs != null ? `, tls ${connection.tlsMs}ms${connection.protocol ? ` ${connection.protocol}` : ''}` : ''}`
        + `${connection.error ? ` → ${formatSelfCheckError(connection.error)}` : ''}`
    ));
    const https = host.https
        ? host.https.error
            ? `https: ${formatSelfCheckError(host.https.error)} (${host.https.durationMs}ms)`
            : `https: HTTP ${host.https.httpStatus ?? '?'} in ${host.https.durationMs}ms`
                + `${host.https.remote ? ` via ${host.https.remote.address} (v${host.https.remote.family})` : ''}`
                + `${host.https.clockSkewMs != null ? `, clock skew ${(host.https.clockSkewMs / 1000).toFixed(1)}s` : ''}`
        : '';
    return [`  ${host.host}`, ...[dns, ...connections, https].filter(Boolean).map(line => `    ${line}`)];
};

/** 自檢段：結論在第一行，後面是本地後端、憑據儲存、代理與每個上游域名的逐項結果。 */
export const formatLoginSelfCheck = (selfCheck: LoginReportSelfCheck | null): string[] => {
    if (!selfCheck) return ['self-check: not run'];
    if (selfCheck.status === 'running') return ['self-check: still running when the report was generated'];
    if (selfCheck.status === 'failed') return [`self-check: failed (${said(selfCheck.message)})`];
    const { result, verdict } = selfCheck;
    const backend = result.backend;
    const probe = backend?.probe;
    const lines = [
        `self-check: ${result.runtime}, ${result.durationMs}ms`,
        `  verdict: ${verdict.kind}${verdict.detail ? ` (${said(verdict.detail)})` : ''}${verdict.proxy ? `; proxy: ${verdict.proxy}` : ''}`,
    ];
    if (backend) {
        lines.push(`  backend: ${backend.status}${backend.url ? ` ${said(backend.url)}` : backend.port ? ` 127.0.0.1:${backend.port}` : ''}`
            + `${backend.error ? ` error=${JSON.stringify(said(backend.error))}` : ''}`
            + `${probe ? probe.ok ? `; GET / → HTTP ${probe.httpStatus ?? '?'} in ${probe.durationMs}ms` : `; GET / → ${probe.error ? formatSelfCheckError(probe.error) : 'failed'}` : ''}`);
    }
    if (result.credentialStore) {
        const store = result.credentialStore;
        lines.push(store.error
            ? `  credential store: error ${JSON.stringify(said(store.error))}`
            : `  credential store: encryption=${store.encryptionAvailable ? 'yes' : 'no'}${store.backend ? ` backend=${store.backend}` : ''}`);
    }
    if (result.proxy) {
        const env = Object.entries(result.proxy.env).map(([name, value]) => `${name}=${withoutProxyPassword(said(value))}`).join(' ');
        lines.push(`  proxy: env ${env || 'none'}; system ${result.proxy.system ? withoutProxyPassword(said(result.proxy.system)) : 'unknown'}`);
    }
    return [...lines, ...result.hosts.flatMap(formatSelfCheckHost)];
};

// 把一次掃碼會話排成可以直接貼進 GitHub issue 的 Markdown 文本。
export const formatLoginDiagnosticReport = ({
    generatedAt,
    appVersion,
    userAgent,
    build = null,
    origin = null,
    providerId,
    methodId,
    failure,
    loginFailure,
    timeline,
    selfCheck = null,
    providerLines,
}: {
    generatedAt: number;
    appVersion: string | null;
    userAgent: string;
    /** Build revision and source repository; omitted when unavailable. */
    build?: string | null;
    /** 網頁版的站點 origin；桌面版沒有。 */
    origin?: string | null;
    providerId: OnlineProviderId;
    methodId: string | null;
    failure: LoginFailureKind | null;
    // 登入視窗顯示的那一種情況和它的事實；沒有失敗就不給。
    loginFailure?: LoginFailure | null;
    timeline: readonly LoginTimelineEvent[];
    selfCheck?: LoginReportSelfCheck | null;
    providerLines: readonly LoginDiagnosticLine[];
}): string => [
    '### Folia QR login diagnostics',
    '',
    '```text',
    `generated: ${new Date(generatedAt).toISOString()}`,
    `app: ${appVersion ?? 'unknown'}`,
    ...(build ? [`build: ${build}`] : []),
    ...(origin ? [`origin: ${origin}`] : []),
    `user agent: ${userAgent || 'unknown'}`,
    `provider: ${providerId}${methodId ? ` (method ${methodId})` : ''}`,
    `failure: ${failure ?? 'none'}`,
    ...(loginFailure ? formatLoginFailure(loginFailure) : []),
    `QR session timeline (${timeline.length}, UTC):`,
    ...(timeline.length > 0 ? timeline.map(formatTimelineEvent) : ['  (none)']),
    ...formatLoginSelfCheck(selfCheck),
    `${providerId} details:`,
    // provider 交來的不是一列（一個 mod 回了別的東西）就當它什麼都沒交。
    ...(Array.isArray(providerLines) && providerLines.length > 0 ? providerLines.map(line => `  ${formatProviderLine(line)}`) : ['  (none)']),
    '```',
].join('\n');

const FOLIA_NEW_ISSUE_URL = `${FOLIA_PROJECT_URL}/issues/new`;
// GitHub 對過長的 new-issue 連結會直接報錯；超過這個長度就不把報告塞進連結，改讓使用者貼上剪貼簿裡的內容。
const MAX_ISSUE_URL_LENGTH = 7000;

// 生成預填好的 new-issue 連結：報告不長就直接放進正文，太長則只留貼上提示。
export const buildLoginIssueUrl = ({
    providerId,
    report,
    pasteHint,
}: {
    providerId: OnlineProviderId;
    report: string;
    pasteHint: string;
}): string => {
    const title = `[QR login] ${providerId} login failed`;
    const build = (body: string) => `${FOLIA_NEW_ISSUE_URL}?${new URLSearchParams({ title, body }).toString()}`;
    // 報告為空說明生成或複製失敗了，同樣只留貼上提示。
    const withReport = report ? build(report) : '';
    return withReport && withReport.length <= MAX_ISSUE_URL_LENGTH ? withReport : build(pasteHint);
};
