import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/panel/sidePanel.geometry.ts
// sidePanel.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 右側展開的控制面板，座標系是面板自身。
 *
 * 真實面板寬 360，從上到下是：這首歌、當前這一頁的內容、最底下一排標籤。
 * 封面頁上「這首歌」就是整塊面板：大封面、歌名歌手專輯、一行動作，沒有別的內容；
 * 換到別的頁，它收成頂上 48 高的一行，中間才是那一頁的內容。
 *
 * 真實面板的高度跟著內容走（封面頁 512，控制頁 599）；這裡畫成一個固定的 360 × 540
 * （見 sidePanelAnchor 的 aspect），下面的數是把真實尺寸按這個框換算來的：內邊距 12。
 */
export const SIDE_PANEL_GEOMETRY = {
    /** 封面頁：大封面，下面歌名、歌手、專輯三行，再下面一行動作。 */
    cover: { left: 0.033, right: 0.033, top: 0.022, square: true },
    credits: { left: 0.045, right: 0.045, top: 0.672, height: 0.085 },
    actions: { left: 0.033, right: 0.033, top: 0.80, height: 0.06 },
    /** 別的頁：頂上那一行（小封面、歌名歌手、喜歡），下面是這一頁的內容。 */
    header: { left: 0.033, right: 0.033, top: 0.022, height: 0.089 },
    body: { left: 0.033, right: 0.033, top: 0.15, bottom: 0.111 },
    /** 最底下那排標籤，每一頁都在。 */
    tabs: { left: 0.033, right: 0.033, bottom: 0.022, height: 0.067 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 最底下那排標籤裡的每一格，座標系是這一排（SIDE_PANEL_GEOMETRY.tabs），次序就是畫的次序。
 *
 * 畫的是當前這首有來源時的那一排，五格：本地、Navidrome 和線上歌曲都會在封面後面多出來源那一格，
 * 平時看到的就是它。真實的那一排按名字的長短分寬度，所以「播放列表」那一格最寬。
 * 私人 FM 開啟時第四格的名字換成「電臺」，位置不動。
 */
export const SIDE_PANEL_TAB_CELLS = {
    cover: { left: 0.01, top: 0.1, width: 0.17, height: 0.8 },
    source: { left: 0.19, top: 0.1, width: 0.17, height: 0.8 },
    controls: { left: 0.37, top: 0.1, width: 0.17, height: 0.8 },
    queue: { left: 0.55, top: 0.1, width: 0.26, height: 0.8 },
    account: { left: 0.82, top: 0.1, width: 0.17, height: 0.8 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 封面頁那一行動作，座標系是這一行（SIDE_PANEL_GEOMETRY.actions）。
 *
 * 左邊是喜歡、加入歌單，和寫著「播放自哪裡」的那一枚；右端是回到首頁和設定。
 * 五件各是一個獨立動作，所以各自一個錨點。
 */
export const SIDE_PANEL_COVER_ACTIONS = {
    like: { left: 0, top: 0, width: 0.095, height: 1 },
    addToPlaylist: { left: 0.113, top: 0, width: 0.095, height: 1 },
    playingFrom: { left: 0.226, top: 0, width: 0.36, height: 1 },
    home: { right: 0.113, top: 0, width: 0.095, height: 1 },
    settings: { right: 0, top: 0, width: 0.095, height: 1 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 來源那一頁裡的幾塊，座標系是當前標籤頁內容區（body）。
 *
 * 本地、Navidrome、線上歌詞三頁共用這一組，從上到下：歌詞、時間軸偏移、兩顆按鈕
 * （匹配歌詞、匯入 / 匯出歌詞）、音訊增益，最底下是這首歌的來歷。
 */
export const SIDE_PANEL_SOURCE_PAGE = {
    lyrics: { left: 0, right: 0, top: 0.01, height: 0.09 },
    offset: { left: 0, right: 0, top: 0.13, height: 0.09 },
    matchButton: { left: 0, top: 0.26, width: 0.485, height: 0.09 },
    fileButton: { right: 0, top: 0.26, width: 0.485, height: 0.09 },
    gain: { left: 0, right: 0, top: 0.42, height: 0.12 },
    info: { left: 0, right: 0, top: 0.60, height: 0.14 },
    /** 按下「匯入 / 匯出歌詞」之後彈出的歌詞檔案視窗：匯入、匯出這一首、批次匯出三段。 */
    fileDialog: { left: 0.02, right: 0.02, top: 0.08, height: 0.72 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 控制頁裡那幾塊，座標系是當前標籤頁內容區（body）。
 *
 * 歌詞樣式、背景型別那兩行的中間那塊要單獨量：真實介面裡它是一顆按鈕 —— 點下去彈出
 * 一格可選的圖，而兩端那對箭頭只換到相鄰的一個。所以骨架裡它必須是一塊能被指住的區域。
 */
export const SIDE_PANEL_CONTROLS_PAGE = {
    volume: { left: 0, right: 0, top: 0.013, height: 0.061 },
    /** 三格：迴圈、智慧過渡、音訊效果器。 */
    soundTiles: { left: 0, right: 0, top: 0.103, height: 0.138 },
    /**
     * 一整行：上面是箭頭和中間那顆按鈕，下面是這個模式其餘的小控制元件。畫的是兩行都有其餘小控制元件的時候
     * （流光有分詞開關，隱現有混合和疊加層）；一個模式沒有的話，真實介面裡那一行收起。
     */
    modeRowVisualizer: { left: 0, right: 0, top: 0.286, height: 0.183 },
    modeRowBackground: { left: 0, right: 0, top: 0.478, height: 0.183 },
    transparent: { left: 0, right: 0, top: 0.677, height: 0.06 },
    /** 主題來源那一行，以及最底下寫著當前主題名的那一行。 */
    themeSource: { left: 0, right: 0, top: 0.808, height: 0.069 },
    themeName: { left: 0, right: 0, top: 0.91, height: 0.06 },
    /**
     * 中間那顆按鈕的範圍：左右各讓開一個箭頭，歌詞樣式那行右邊還讓開動畫強度那一枚。
     * 下拉的小箭頭跟在模式名後面，在它裡面。
     */
    modeName: { left: 0.095, right: 0.238, top: 0.295, height: 0.096 },
    modeNameBackground: { left: 0.095, right: 0.095, top: 0.487, height: 0.096 },
    /** 歌詞樣式的動畫強度：按鈕右邊、右箭頭之前的那一枚。 */
    modeAside: { right: 0.095, top: 0.312, width: 0.131, height: 0.061 },
    /** 其餘的小控制元件（分詞開關、莫奈的佈局、取色開關……）在按鈕下面一行，和按鈕裡的小圖左對齊。 */
    modeParams: { left: 0.113, right: 0.095, top: 0.404, height: 0.061 },
    modeParamsBackground: { left: 0.113, right: 0.095, top: 0.596, height: 0.061 },
    /**
     * 點開之後彈出來的那一格圖，底部一條通往完整設定的出口。
     *
     * 起點壓在那顆按鈕**下面**：蓋住被點開的那顆按鈕的話，「點的是這裡、掉下來的是它」
     * 就沒了 —— 高亮也會落在一塊看不見的元素上。真實介面裡它也正好蓋住按鈕下面那行小控制元件。
     */
    modeList: { left: 0.02, right: 0.02, top: 0.40, bottom: 0.02 },
    modeListFooter: { left: 0.05, right: 0.05, bottom: 0.04, height: 0.085 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 佇列頁頂上那一行右端的兩顆，座標系是 body：鋪成海報牆、打亂。
 * 單獨量出來，是給「佇列面板上也能打亂」那一章指過去。
 */
export const SIDE_PANEL_QUEUE_PAGE = {
    lattice: { right: 0.115, top: 0, width: 0.095, height: 0.08 },
    shuffle: { right: 0, top: 0, width: 0.095, height: 0.08 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 電臺頁裡那幾塊，座標系是 body。
 *
 * 私人 FM 開啟時，佇列那一格整格換成它：頂上一顆寫著模式的按鈕，下面一行是
 * 左端丟棄、中間上一首 / 播放 / 下一首、右端喜歡。沒有佇列，也就沒有「接下來是什麼」。
 */
export const SIDE_PANEL_FM_PAGE = {
    modeChip: { left: 0, right: 0, top: 0.02, height: 0.10 },
    discard: { left: 0, top: 0.20, width: 0.12, height: 0.10 },
    transport: { left: 0.2, right: 0.2, top: 0.185, height: 0.13 },
    like: { right: 0, top: 0.20, width: 0.12, height: 0.10 },
} satisfies Record<string, PonderRelativeRect>;
