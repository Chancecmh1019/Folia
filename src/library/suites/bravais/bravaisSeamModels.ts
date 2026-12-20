import type { BravaisFormState } from './bravaisFormModel';
import type { DailyStyleGroup, DailyStyleSelection } from '../../../types/onlineMusic';
import type { LucideIcon } from 'lucide-react';

// src/library/suites/bravais/bravaisSeamModels.ts
// B7 集合頁掛在層描述上的擴充套件型別（設計稿 §10.2 / §10.6）：縫裡的收藏星標、補頁進度、狀態行、結果提示、過濾輸入位（每面牆都有）、
// 每日推薦的日期步進、「⋯ 更多」與表單態；牆的內容規則（迴圈週期、有限拼貼的規劃條目數、過濾身份）；列表面板與
// 聚焦卡「⋯」要的條目動作。都是已翻譯的文案與身份穩定的回撥，stage 只讀、只調。

/** 縫底狀態行的語氣：載入、錯誤、空、過濾無結果的文案與圖示都不同（錯誤與空不能混在一起）。 */
export type BravaisSeamTone = 'loading' | 'error' | 'empty' | 'no-match';

export type BravaisSeamStatus = {
    tone: BravaisSeamTone;
    text: string;
    /** 錯誤態的「重試」（reload）、過濾無結果的「清除過濾」。 */
    action?: { id: 'retry' | 'clear-filter'; label: string; run: () => void };
};

/** 後設資料行的補頁進度：進行中只顯示已載 / 總數；中斷時整行是「續傳」按鈕。 */
export type BravaisSeamSync = {
    state: 'syncing' | 'interrupted';
    label: string;
    title?: string;
    onResume?: () => void;
};

/** 動作結果（判別式翻譯後的文案），在縫底顯示幾秒；seq 區分兩次相同的提示。 */
export type BravaisSeamNotice = { seq: number; text: string; tone: 'info' | 'error' };

export type BravaisSeamSubscribe = {
    subscribed: boolean;
    pending: boolean;
    /** 「收藏歌單 / 取消收藏」等按鈕標題（同時是 title 與讀屏名）。 */
    title: string;
    onToggle: () => void;
};

/** 每日推薦的日期步進：‹ 日期 ›，再加一個「重新整理今天」。 */
export type BravaisSeamDaily = {
    label: string;
    ariaLabel: string;
    disabled: boolean;
    onPrevious?: () => void;
    onNext?: () => void;
    refreshLabel: string;
    onRefresh?: () => void;
    /** 預設推薦 / 風格推薦的切換（#938，平臺有風格推薦才給）。 */
    modes?: {
        ariaLabel: string;
        items: readonly { id: 'default' | 'style'; label: string; active: boolean; run: () => void }[];
    };
    /** 正在看風格推薦：日期步進換成選中的風格，點它翻出風格選擇。 */
    style?: { label: string; title: string; onOpen: () => void };
    /** 「偏好設定」（平臺聲明瞭每日推薦的偏好入口才給）：放在「預設推薦 / 風格推薦」的位置，開啟命令面板裡的偏好面板。 */
    preferences?: { label: string; onOpen: () => void };
};

/**
 * 縫裡的過濾輸入位（設計稿 §7.6）：每面牆都有。過濾詞是這一層的 core 會話 query（query / setQuery 直接讀寫它），
 * 輸入位是縫自己畫的（BravaisSeamFilterField）；打字、匹配數、清除都經這裡。
 */
export type BravaisSeamFilter = {
    query: string;
    /** 「過濾當前頁」佔位（同時是輸入框的讀屏名）。 */
    placeholder: string;
    /** 「匹配 / 總數」（有過濾詞時顯示）。 */
    matchLabel: string;
    clearLabel: string;
    setQuery: (query: string) => void;
};

/**
 * 「⋯ 更多」裡的一項（集合級的動作）。方案 C：給了 `priority`（越小越先）與 `icon` 的項，按鈕行下面的動作格放得下時
 * 直接成一格圖示按鈕（讀屏名與懸停提示是 label），放不下才留在「⋯」裡；沒給 priority 的（刪除、摺疊）永遠在「⋯」裡。
 */
export type BravaisSeamMenuItem = {
    id: string;
    label: string;
    disabled?: boolean;
    danger?: boolean;
    icon?: LucideIcon;
    priority?: number;
    /** 進行中：格子裡的圖示轉圈（重新拉取這類）。 */
    busy?: boolean;
    run: () => void;
};

/** 表單態裡要渲染的東西（狀態在 bravaisFormModel，文案與回撥由 surface 給）。 */
export type BravaisSeamForm = {
    state: BravaisFormState;
    /** B9：同一種形態的不同表單（首頁面板裡的建歌單 / 移除所選 / 移除根），掛在 data-bravais-form-id 上。 */
    formId?: string;
    /** 來源動作進行中：提交按鈕停用、顯示進行中。 */
    pending: boolean;
    labels: {
        title: string;
        message?: string;
        submit: string;
        cancel: string;
        placeholder?: string;
        createLabel?: string;
        empty?: string;
    };
    /** pick-playlist 的候選（可寫的 Navidrome 歌單）。 */
    playlists?: readonly { id: string; name: string }[];
    /**
     * pick-daily-style 的風格分組與正在看的風格。分組還沒取到時是空的，顯示 labels.empty；沒取到（failed）時顯示
     * failedLabel 和重試。
     */
    dailyStyle?: {
        groups: readonly DailyStyleGroup[];
        selection: DailyStyleSelection | null;
        failed: boolean;
        failedLabel: string;
        retryLabel: string;
        onRetry: () => void;
    };
    onPickDailyStyle?: (selection: DailyStyleSelection) => void;
    onSubmit: (value: string) => void;
    onPick?: (playlistId: string) => void;
    onStartCreate?: () => void;
    onCancel: () => void;
};

/** 後設資料行上的「重新拉取」。 */
export type BravaisSeamReload = {
    label: string;
    disabled: boolean;
    pending: boolean;
    run: () => void;
};

/** 集合層在縫裡的那一部分（首頁沒有）。 */
export type BravaisSeamCollection = {
    /**
     * 集合的描述（歌單簡介、專輯介紹……；core 的 resolveCollectionDescription，與網格資訊面板同一份），完整資訊條裡
     * 標題下方、可展開（BravaisSeamBlurb）；沒有就不給、不佔位。
     */
    description?: string;
    subscribe?: BravaisSeamSubscribe;
    sync?: BravaisSeamSync;
    status?: BravaisSeamStatus;
    notice?: BravaisSeamNotice | null;
    daily?: BravaisSeamDaily;
    /**
     * 重新拉取：不進「⋯ 更多」，畫成後設資料行（「N 首」）本身的按鈕，計數後面一個重新整理圖示；讀首頁時轉圈、停用。
     * 只有在線集合有（core 的 reload 能力 ∩ suite 宣告）。
     */
    reload?: BravaisSeamReload;
    menu: readonly BravaisSeamMenuItem[];
    moreLabel: string;
    /** 開啟列表面板（只有支援面板的層有）。 */
    listLabel?: string;
    form?: BravaisSeamForm | null;
};

/** 牆的內容規則。 */
export type BravaisLayerWall = {
    /**
     * 無限拼貼的迴圈週期按多少條算。後臺補頁期間給上游總數：週期不隨每一頁變，新頁只填進原本空著的 slot（只有新 slot
     * 翻牌）；不給就是條目數。
     */
    periodCount?: number;
    /** 有限拼貼規劃世界用的條目數（全量；過濾只改有內容的 rank 數）。 */
    planCount?: number;
    /** 過濾身份（提交了的過濾詞）：變了就按「縫的兩側邊緣」為起點翻牌。 */
    filterKey?: string;
    /** 首屏載入中：空畫框輕微呼吸。 */
    loading?: boolean;
    /**
     * 牆上沒有內容時畫在牆面上的說明（背景字，BravaisWallHint）：首頁的來源因為還沒連線上平臺、還沒匯入本地資料夾而空著時
     * 由來源給（bravaisWallHint）；層裡有條目時 stage 不畫它。
     */
    hint?: BravaisWallHint;
};

/** 空牆上的說明：一行大字標題，下面一段怎麼開始的說明（可以沒有）。文案都是已翻譯的。 */
export type BravaisWallHint = {
    title: string;
    body?: string;
};

/** 列表面板工具行的排序（本地資料夾才有）。 */
export type BravaisListSort = {
    field: string;
    fields: readonly { value: string; label: string }[];
    direction: 'asc' | 'desc';
    directionLabel: string;
    setField: (field: string) => void;
    toggleDirection: () => void;
};

/**
 * 集合頁的刪除模式（useBravaisDeleteMode）：只在模式開著時有。文案都是已翻譯的；canUndo / canRedo 決定按鈕可不可按。
 * 列表行與磁貼上的 X 調 remove（條目 key），面板上的「完成」調 exit（整批寫入）。
 */
export type BravaisDeleteMode = {
    title: string;
    /** 「已移出 N 首」，還沒移出時是一句提示。 */
    status: string;
    doneLabel: string;
    undoLabel: string;
    redoLabel: string;
    /** X 的可訪問名（帶歌名）。 */
    removeLabel: (title: string) => string;
    canUndo: boolean;
    canRedo: boolean;
    remove: (key: string) => void;
    undo: () => void;
    redo: () => void;
    exit: () => void;
};

/** 聚焦卡「⋯」裡的一項。 */
export type BravaisEntryMenuItem = { id: string; label: string; danger?: boolean };

export type BravaisLayerEntries = {
    /** 有列表面板（歌單 / 專輯 / 資料夾）。 */
    hasPanel: boolean;
    panelTitle: string;
    listCrumb: string;
    sort?: BravaisListSort;
    /** 某一項的「⋯」選單（空陣列就不顯示「⋯」）。 */
    menuFor?: (key: string) => readonly BravaisEntryMenuItem[];
    onMenuAction?: (key: string, actionId: string) => void;
    /** Esc 階梯的「過濾詞」一級：有過濾詞時先清掉它。 */
    hasQuery: boolean;
    clearQuery?: () => void;
    /** 表單態開著：Esc 先撤銷它。 */
    hasForm: boolean;
    cancelForm?: () => void;
    /** B9 首頁：管理隱藏檢視開著（檢視模式，不是導航）：Esc 在面板之後、過濾詞之前退出它。 */
    hasViewMode?: boolean;
    exitViewMode?: () => void;
    /** 集合頁的刪除模式開著：Esc 在面板之前退出它（並寫入）。 */
    deleteMode?: BravaisDeleteMode;
    /** 列表面板底部「移除歌曲」的入口（刪除模式可用且沒開著時才有；與縫「⋯」裡的那一項同一個開關）。 */
    enterDeleteMode?: { label: string; disabled: boolean; enter: () => void };
};

/** B8 歌手頁在縫裡的資訊塊（設計稿 §10.4「縫承載 ArtistGridView 的資訊」）：都是已翻譯的展示文字。 */
/**
 * 歌手的「全部歌曲」那一層（#918，線上集合 artist_songs）：完整等級照樣畫成歌手頁那種傾斜海報，做一點變體——
 * 大字是歌手名、旁邊的小詞是「全部歌曲」，熱門三首換成一個超大的歌曲數（BravaisSeamPoster）。
 */
export type BravaisSeamArtistSongs = {
    /** 歌手名（海報大字）。 */
    name: string;
    /** 歌手頭像（定妝照）。 */
    coverUrl?: string;
    /** 歌手的歌曲總數（平臺給的；補頁期間就是終點）。 */
    trackCount: number;
};

export type BravaisSeamArtist = {
    coverUrl?: string;
    /** 別名（「又名 …」已拼好）；沒有就不顯示。 */
    aliases?: string;
    description?: string;
    /** 「N 首 · M 張專輯」。 */
    stats?: string;
    /** 頭像的替代文字（歌手名）。 */
    name: string;
};

/** 專輯頁海報上的一個專輯歌手：targetId 有值時名字可以點，開啟那位歌手的頁（交給宿主的 onOpenArtist）。 */
export type BravaisSeamAlbumArtist = {
    name: string;
    targetId?: number | string;
    /** 線上平臺給的目錄引用，原樣交給宿主。 */
    catalogRef?: unknown;
};

/**
 * 專輯頁的海報（左邊釘住的凝彩海報）要的資訊：封面、歌手、「專輯 · 年份」標籤、元資訊行（首數、總時長、流派）。
 * 只有專輯型別的集合有（歌單、每日推薦、資料夾仍是原來的豎縫）；簡介在 collection.description 裡。
 */
export type BravaisSeamAlbum = {
    coverUrl?: string;
    artists: readonly BravaisSeamAlbumArtist[];
    /** 開啟一個專輯歌手的歌手頁；只有聲明瞭 open-artist 時才有，且只對帶 targetId 的歌手呼叫。 */
    onOpenArtist?: (artist: BravaisSeamAlbumArtist) => void;
    /** 「專輯 · 2024」（沒有年份時只有「專輯」）。 */
    kicker: string;
    /** 首數、總時長、流派，已經排好的幾段。 */
    facts: readonly string[];
};
