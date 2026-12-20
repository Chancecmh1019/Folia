import type { LibraryDirectoryVisibilityMode } from '../../core/directory/directory.contract';
import type { BravaisSeamForm, BravaisSeamMenuItem, BravaisSeamNotice } from './bravaisSeamModels';
import type { LibraryHomeSpecialKind } from '../../core/home/homeSpecialCards';
import type { LucideIcon } from 'lucide-react';

// src/library/suites/bravais/bravaisHomeModels.ts
// B9 首頁掛在層描述上的擴充套件型別（設計稿 §10.5、§5「面板」的目錄樹）：首頁窄縫裡的二級切換、工具按鈕（搜尋、目錄、
// 管理隱藏、Navidrome 重新整理、app 級入口）、本地「⋯」、管理隱藏檢視、掃描進度、全域性搜尋框、給 B10 賬戶留的位置；
// 目錄樹面板（GridMap 的批次模式）的行、全選、底部批次操作與表單態；批次模式下牆上的選擇動作。
// 都是已翻譯的文案與身份穩定的回撥，stage 只讀、只調。

/** 縫裡的二級切換：本地四行（資料夾 / 專輯 / 歌手 / 歌單）、Navidrome 的 section。切換 = 整面翻牌，不換層。 */
export type BravaisHomeSection = {
    key: string;
    label: string;
    active: boolean;
    /** 這一項此刻不能選（線上組裡當前音源沒有的那一頁）；`title` 說原因。 */
    disabled?: boolean;
    title?: string;
};

/**
 * 直達入口那一列裡的動作入口（平臺宣告的「偏好設定」這類）：樣子與直達入口一樣、一起量、放不下時一起挪進「⋯」，
 * 只是點了直接做事，不開牆上的卡。`label` 是縫裡豎排的名字，`icon` 在「⋯」選單裡用。
 */
export type BravaisHomeEntry = {
    id: string;
    label: string;
    icon: LucideIcon;
    run: () => void;
};

/**
 * 直達入口（特殊集合：我喜歡的音樂、雲盤、私人 FM、每日推薦、全部歌曲、本地「我喜歡」、Navidrome 隨機 / 收藏）：
 * 首頁窄縫中段底部並排的幾列豎排文字（fb11 起；有二級切換時與它之間有分隔線），顯示種類的短名（libraryBravaisHome.special.*）。點了直接進入那張集合，與點牆上那張卡同一條開啟路徑——
 * stage 先在牆上找這一項（屏內離縫最近的一份），找得到就把它記成起點磁貼、走層描述的 onOpenItem；找不到（別的 section、
 * 被過濾掉、在屏外）就調 open，新層以縫為中心排序。只有此刻真有的那幾張才有入口（bravaisHomeProjection 的 projectHomeShortcuts）。
 */
export type BravaisHomeShortcut = {
    special: LibraryHomeSpecialKind;
    /** 卡片的全名（進 aria-label / title；縫裡顯示的是種類的短名，平臺的額外電臺例外，顯示它自己的名字）。 */
    label: string;
    /** 這張卡在牆上的條目 key。 */
    itemKey: string;
    /** 點了直接播放、不進新層（私人 FM）：不記起點。 */
    direct: boolean;
    /** 不經牆開啟（與點那張卡同一個開啟動作：openOnlineCard / openLocalGroup / openNavidromeCard）。 */
    open: () => void;
};

/**
 * 首頁窄縫的工具（文案是標題與讀屏名）。fb3：底部工具格固定四格——搜尋、設定、播放佇列、「⋯」；其餘（本頁籤的目錄、
 * 管理隱藏、Navidrome 重新整理，app 級的回到播放頁、舞臺播放器）都在「⋯」選單裡（BravaisSeamHomeTools 的 splitHomeTools）。
 * 方案 C 起本頁籤的目錄、重新整理按優先順序在工具格上面的本頁一組裡直接成格，放不下的才進「⋯」。
 */
export type BravaisHomeToolId =
    | 'search'
    | 'filter'
    | 'finite-wall'
    | 'directory'
    | 'manage-hidden'
    | 'refresh-navidrome'
    | 'refresh-explore'
    | 'queue'
    | 'player'
    | 'stage'
    | 'settings';

export type BravaisHomeTool = {
    id: BravaisHomeToolId;
    label: string;
    /** 開關類（管理隱藏、目錄）此刻按下。 */
    pressed?: boolean;
    disabled?: boolean;
    /** 進行中（重新整理）：圖示轉圈。 */
    busy?: boolean;
    /** 工具格里圖示旁的短名（舞臺入口占一整行時顯示；全名仍在 label）。 */
    shortLabel?: string;
    /** 此刻正在用它（舞臺：宿主的 stageIsActive；與 grid 一樣只標在 data-stage-active 上，不畫選中態）。 */
    active?: boolean;
    /** 圖示右上角的提示點及其說明（設定：發現新版本）；說明並進 aria-label 與 title。 */
    badge?: string;
    run: () => void;
};

/** 管理隱藏檢視（檢視模式，不是導航）：縫裡「只看隱藏」開關與「完成」。 */
export type BravaisHomeManage = {
    mode: Exclude<LibraryDirectoryVisibilityMode, 'browse'>;
    title: string;
    hiddenOnlyLabel: string;
    doneLabel: string;
    onToggleHiddenOnly: () => void;
    onDone: () => void;
};

/**
 * 全域性搜尋（設計稿 §10.5「全域性搜尋的過渡方案」）：縫裡 ⌕ 展開成完整寬度的搜尋框，提交走宿主的 onSearchCommitted，
 * 跳到 SearchWorkspace——過渡期唯一的離牆路徑（計劃完成標準 5）。search surface 落地後改成牆內的搜尋層。
 * 與當前頁過濾明確區分（§7.6）：搜尋發 provider 請求、換到搜尋結果；過濾不發請求，只收窄當前牆。
 */
export type BravaisHomeSearch = {
    title: string;
    /** 「搜尋線上平臺」（與過濾輸入位的「過濾當前頁」區分）。 */
    placeholder: string;
    /** 輸入框下面一行說明：搜的是線上平臺、結果去搜索頁（不是收窄這面牆）。 */
    hint: string;
    submitLabel: string;
    closeLabel: string;
    onSubmit: (query: string) => void;
};

/**
 * 給 B10 賬戶留的位置：首頁線上頁籤（歌單 / 電臺 / 專輯）窄縫裡的平臺切換。容器是
 * BravaisSeamAccountSlot（`data-bravais-account-slot=<providerId>`），本地 / Navidrome 頁籤不給。
 * 入口開啟共用的登入視窗：換平臺、登入、退出都在窗口裡。
 */
export type BravaisHomeAccount = {
    /** 正在確認平臺的登入狀態。 */
    checking?: boolean;
    providerId: string;
    providerLabel: string;
    /** B10：當前平臺的賬戶狀態（暱稱 / 未登入 / 無需登入）。fb8 起只進入口的可訪問名與 title，不直接顯示。 */
    detail: string;
    /**
     * fb8：入口改成 grid 切換器的樣子——已登入是頭像 + 暱稱（沒有頭像退回平臺徽章），無需登入的平臺是徽章 + 平臺名。
     * 來自當前平臺那一行（core 賬戶檢視的 ProviderAccountSummary，與 grid 同一個資料來源）。
     */
    nickname: string | null;
    avatarUrl: string | null;
    /**
     * B10：當前平臺未登入（牆空著）。窄縫裡只顯示一個「連線線上平臺」入口（connectLabel）；
     * 已登入時是頭像 + 暱稱的按鈕。兩種都開啟登入視窗。
     */
    guest: boolean;
    /** fb3：未登入時的入口按鈕文案（「連線線上平臺」）。 */
    connectLabel: string;
    /** 入口按鈕的標題（「切換線上音樂平臺」）。 */
    toggleLabel: string;
    /** 開啟共用的登入視窗，從按下去的那個按鈕那一邊出來（已登入時開在正在用的平臺上）。 */
    onOpen: (pressed: Element | null) => void;
};

/** 首頁層在縫裡的那一部分（BravaisSeamModel.home）。 */
export type BravaisHomeSeam = {
    /** 二級切換（線上頁籤沒有）。 */
    sections?: readonly BravaisHomeSection[];
    onSelectSection?: (key: string) => void;
    /** 直達入口（沒有特殊集合時為空）；放不下時先於二級切換讓位，挪進「⋯」選單（useBravaisSeamTabsFit）。 */
    shortcuts?: readonly BravaisHomeShortcut[];
    /** 直達入口那一列的讀屏名（「直達」）。 */
    shortcutsLabel?: string;
    /** 排在直達入口後面的動作入口（見 BravaisHomeEntry）。 */
    entries?: readonly BravaisHomeEntry[];
    tools: readonly BravaisHomeTool[];
    /** 本地動作：匯入資料夾、重新整理、匯入歌單檔案（方案 C：帶圖示與優先順序，工具格的本頁一組放得下就直接成格，其餘進「⋯」）。 */
    menu?: readonly BravaisSeamMenuItem[];
    menuLabel: string;
    /** 工具格里本頁一組的讀屏名（「本頁工具」）。 */
    pageToolsLabel: string;
    /** 管理隱藏檢視開著時的開關（瀏覽時為 null）。 */
    manage?: BravaisHomeManage | null;
    /** 後設資料行：掃描進度（本地匯入 / 重掃時）。 */
    scan?: string | null;
    search: BravaisHomeSearch;
    /** B10 的賬戶位（只有在線頁簽有）。 */
    account?: BravaisHomeAccount | null;
    /**
     * 只在首頁寬資訊條（BravaisSeamHomeWide）裡畫的賬戶入口：Folia 頁籤也給線上平臺的「連線線上平臺」腰封 / 登入後的
     * 頭像按鈕（2026-12-13 使用者），窄縫與橫條不畫（不再給窄縫加一段）。有 account 時用 account。
     */
    wideAccount?: BravaisHomeAccount | null;
};

/** 目錄樹面板裡的一行（本地資料夾是樹；專輯 / 歌手是平鋪的條目）。 */
export type BravaisDirectoryRow = {
    /** 行 key（core/directory/directoryTree：條目是 `item:<id>`，樹節點是 `node:<id>`）。 */
    key: string;
    label: string;
    detail: string;
    depth: number;
    /** 三態（加「僅本層」）：按子樹下顯示著的資料夾卡片計算。 */
    selection: 'none' | 'partial' | 'direct' | 'all';
    /** 子樹下沒有可選的卡片。 */
    selectable: boolean;
    expandable: boolean;
    expanded: boolean;
    /** 樹節點的 id（展開 / 收起按它記）；平鋪的條目沒有。 */
    nodeId?: string;
    ignored: boolean;
    /** 匯入根（深度 0、沒被忽略）：懸停時有「重新掃描」「移除根」。 */
    rootPath?: string;
    /** 被忽略的資料夾：懸停時有「恢復」。 */
    ignoredPath?: string;
};

export type BravaisDirectoryActionId = 'play' | 'enqueue' | 'create-playlist' | 'remove' | 'clear';

export type BravaisDirectoryPanel = {
    title: string;
    /** 「已選 N / 共 M · K 首」。 */
    summary: string;
    crumb: string;
    rows: readonly BravaisDirectoryRow[];
    emptyLabel: string;
    selectAll: { state: 'none' | 'partial' | 'all'; label: string; toggle: () => void };
    onToggleRow: (rowKey: string) => void;
    onToggleExpanded: (rowKey: string) => void;
    /** 根節點行的懸停操作（資料夾才有）；進行中的根轉圈、其餘停用。 */
    roots?: {
        busyPath: string | null;
        disabled: boolean;
        rescanLabel: string;
        removeLabel: string;
        clearIgnoreLabel: string;
        rescan: (rootPath: string) => void;
        remove: (rootPath: string) => void;
        clearIgnore: (path: string) => void;
    };
    actions: readonly { id: BravaisDirectoryActionId; label: string; disabled: boolean; danger?: boolean; run: () => void }[];
    /** 建歌單（輸入）、移除所選 / 移除根（確認）：面板底部翻成表單態。 */
    form?: BravaisSeamForm | null;
    notice?: BravaisSeamNotice | null;
};

/** 批次模式（目錄樹面板開著）下牆與鍵盤的動作：點卡片只切換選中，絕不進入資料夾。 */
export type BravaisHomeBatch = {
    toggle: (itemKey: string) => void;
    selectAll: () => void;
    play: (enqueue: boolean) => void;
    /** Delete：先翻成確認態。 */
    requestRemove: () => void;
};

/** 首頁層的擴充套件（BravaisLayer.home）。 */
export type BravaisHomeLayer = {
    panel?: BravaisDirectoryPanel | null;
    batch?: BravaisHomeBatch | null;
    /** 歌單類磁貼右上角的眼睛按鈕（directory-toggle-hidden）。 */
    onToggleHidden?: (itemKey: string) => void;
    /** F6 / Shift+F6：切到下一個 / 上一個可用頁籤（沒得切時返回 false）。 */
    cycleTab?: (delta: 1 | -1) => boolean;
};
