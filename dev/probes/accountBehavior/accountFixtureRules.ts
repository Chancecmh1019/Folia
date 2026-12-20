// dev/probes/accountBehavior/accountFixtureRules.ts
// 賬戶行為探針的固定規則：假 provider 的 id、名字和登入方式。純常量，component 用例可以直接 import，
// 不會把探針執行時帶進 Node。
//
// 七個 provider 各管一類語義：
// - netease：頂替真實網易註冊的假 provider，單一登入方式；只有它帶著可以在登入窗口裡重啟的本地服務（auth.localService）。
// - alpha：探針掛載時已登入、是當前平臺。
// - beta：已登入、不是當前平臺——「切換到已登入平臺」。
// - gamma：未登入、單一登入方式——「選未登入平臺 → 掃碼」。
// - quill：未登入、兩種登入方式（QQ 那樣的兩步式）。
// - modo：沒有賬戶（capabilities.auth = false，requiresAccount = false），等同 Folium mod 源。
// - qq：頂替真實 QQ 註冊的假 provider，未登入、單步流程；名字用 Tencent，免得按文字找平臺那一行時與 Quill 撞上。
//   用來驗證 QQ 的失敗與別的平臺走同一套規則（診斷入口、自檢，見 core/account/accountRules 的 canShowLoginDiagnostics）。

export const ACCOUNT_NETEASE = 'netease';
export const ACCOUNT_ALPHA = 'acct-alpha';
export const ACCOUNT_BETA = 'acct-beta';
export const ACCOUNT_GAMMA = 'acct-gamma';
export const ACCOUNT_QUILL = 'acct-quill';
export const ACCOUNT_MODO = 'acct-modo';
export const ACCOUNT_QQ = 'qq';

export type AccountProviderRule = {
    id: string;
    shortName: string;
    displayName: string;
    /** false：沒有賬戶的源（mod），不註冊 auth、不給重新整理器 / 登出器。 */
    auth: boolean;
    /** 掛載時的賬戶狀態（auth 為 false 的源沒有賬戶條目）。 */
    initial: 'authenticated' | 'anonymous' | null;
    /** 宣告的掃碼登入方式；不宣告即單步流程。 */
    methods?: { id: string; labelKey: string; iconKey: string }[];
};

export const ACCOUNT_PROVIDERS: AccountProviderRule[] = [
    { id: ACCOUNT_NETEASE, shortName: 'NetEase', displayName: 'Probe NetEase', auth: true, initial: 'anonymous' },
    { id: ACCOUNT_ALPHA, shortName: 'Alpha', displayName: 'Probe Alpha', auth: true, initial: 'authenticated' },
    { id: ACCOUNT_BETA, shortName: 'Beta', displayName: 'Probe Beta', auth: true, initial: 'authenticated' },
    { id: ACCOUNT_GAMMA, shortName: 'Gamma', displayName: 'Probe Gamma', auth: true, initial: 'anonymous' },
    {
        id: ACCOUNT_QUILL,
        shortName: 'Quill',
        displayName: 'Probe Quill',
        auth: true,
        initial: 'anonymous',
        // labelKey 直接寫要顯示的字：QQ 的登入方式文案跟著音源模組走了，宿主的語言表裡沒有這兩個鍵，
        // t() 找不到鍵時原樣回鍵名。
        methods: [
            { id: 'qq', labelKey: 'QQ scan', iconKey: 'qq' },
            { id: 'wechat', labelKey: 'WeChat scan', iconKey: 'wechat' },
        ],
    },
    { id: ACCOUNT_MODO, shortName: 'Modo', displayName: 'Probe Modo', auth: false, initial: null },
    { id: ACCOUNT_QQ, shortName: 'Tencent', displayName: 'Probe Tencent', auth: true, initial: 'anonymous' },
];

/** 探針掛載時的當前平臺。 */
export const ACCOUNT_INITIAL_ACTIVE = ACCOUNT_ALPHA;

export const accountRule = (providerId: string): AccountProviderRule | undefined => (
    ACCOUNT_PROVIDERS.find(rule => rule.id === providerId)
);

/** 賬戶重新整理成功後寫進 store 的使用者。 */
export const accountUser = (providerId: string) => ({
    id: `${providerId}-user`,
    nickname: `${accountRule(providerId)?.shortName ?? providerId} User`,
});

/**
 * 二維碼會話的 key：`<providerId>#<methodId|default>#<序號>`。序號在整頁內遞增，用例據此分辨新舊會話；
 * 二維碼圖片裡帶著同一個 key，看得出彈窗顯示的是哪一個會話。
 */
export const qrKeyOf = (providerId: string, methodId: string | undefined, serial: number): string => (
    `${providerId}#${methodId ?? 'default'}#${serial}`
);

/** 手機上取消之後平臺要求等的時間（探針縮短到 3 秒，真實後端是 30 秒）：登入視窗的重試按鈕先倒數這麼久。 */
export const ACCOUNT_CANCEL_COOLDOWN_MS = 3_000;
