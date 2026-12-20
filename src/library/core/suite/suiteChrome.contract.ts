// src/library/core/suite/suiteChrome.contract.ts
// suite 外觀動作（suite-chrome，B2）的契約：suite 自己的外觀操作（bravais 的縫等級、面板、定位正在播放……）不是
// core 的資料動作，沒有 surface 可掛，只出現在命令面板裡。後設資料靜態宣告在 manifest 的 chromeActions 上（命令
// 文案的契約測試可以靜態列舉），執行時 suite 只註冊「此刻能不能做」與「怎麼做」（core/suite 的
// useLibrarySuiteChromeRegistration）。動作只描述做什麼，不碰 DOM。這裡只有型別。

/**
 * manifest 裡的一條外觀動作（靜態）。命令 id 為 `<suiteId>-<id>`（core/suite/suiteChrome 的 libraryChromeCommandId）。
 * 文案與命令面板其它命令同一約定：正式文案在 en / zh-CN / in 三份 locale 的 `commandPalette.commands.<命令 id>`
 * （title + description），這裡的 title / description 只是缺譯時的英文回退。
 */
export type LibrarySuiteChromeActionMeta = {
    /** suite 內唯一，小寫 kebab-case（建索引時校驗）。 */
    readonly id: string;
    readonly title: string;
    readonly description: string;
    /**
     * 英文與中文觸發詞。拼音由建置期從中文生成（dev/pinyin/commandPinyinPlugin 掃描 suites/<id>/entry.ts 與
     * chromeActions.ts 裡的中文字面量），不要手寫拼音；也不要照抄標題（命令契約測試都會檢查）。
     */
    readonly keywords: readonly string[];
    /**
     * 執行模式（`:`）的按鍵。與同時可用的命令保持無字首衝突，衝突在命令裝入時拋錯。suite-chrome 只在首頁檢視成立，
     * 與 lattice / player-surface 的命令互斥，可以複用它們的鍵（例如 Lattice 的 `c`）；不同 suite 的外觀動作互斥，
     * 也可以複用彼此的鍵。危險、不可撤銷或需要確認的動作不給。
     */
    readonly executeShortcut?: string;
};

/** 一條外觀動作的執行時實現（suite 每次渲染給最新的閉包，繫結經 latest-ref 讀取）。 */
export type LibrarySuiteChromeHandler = {
    /** 此刻能不能做（命令面板每次開啟都重新問）。 */
    isAvailable: () => boolean;
    run: () => void;
};

/** 動作 id → 實現。沒給實現的動作在命令面板裡不可用。 */
export type LibrarySuiteChromeHandlers = Readonly<Record<string, LibrarySuiteChromeHandler>>;

/**
 * 命令面板讀到的控制程式碼（core/suite 的 useLibrarySuiteChromeStore）：哪套 suite 的外觀此刻在前臺，以及按動作 id
 * 問可用性、執行。方法讀註冊方最近一次渲染的 handlers；沒有實現的動作 isAvailable 為 false、run 返回 false。
 */
export type LibrarySuiteChromeHandle = {
    /** 註冊方所屬 suite 的 id（LibrarySuiteId；這裡不 import ./suite，免得兩份契約互相引用）。 */
    readonly suiteId: string;
    isAvailable: (actionId: string) => boolean;
    /** 能做就執行並返回 true；沒有實現或此刻不可用返回 false。 */
    run: (actionId: string) => boolean;
};
