// src/types/ponder.ts
// 「思索」教程系統的跨層合同：目標註冊、場景 DSL、編譯產物。
//
// 放在 types 而不是 components/ponder 下，是因為 store（離散會話狀態）、utils（錨點解析與
// 時間線編譯）、hooks（懸停與長按狀態機）和元件層都要引用同一批型別；任何一邊單獨持有都會
// 讓另外三邊反向依賴它。
//
// 這裡只有型別和字面量常量，沒有 DOM、沒有 animejs —— vitest 跑在 node 環境（vitest.config.ts:17），
// 依賴這份合同的純函式必須能在沒有 window 的情況下被單測。

/** 可教學區域。新增一個 target 要同時在這裡登記 id，登入檔才認。 */
/**
 * 可教學區域，按**使用者會單獨指著問的那個東西**劃分。
 *
 * 大多數時候那就是一個元件整體：使用者對著看得見的一整條控制條大致比劃著按 G，
 * 指望他先精確命中右邊某個 20px 的槽位再按，等於這條教程沒人看得到 ——
 * 所以底部控制條是一個目標、裡面分章節，而不是「高度」「槽位」「隨機」「音量」四個。
 *
 * 但元件本身就是一排選項卡、或者角上擺著幾顆互不相干的按鈕時，那一格、那一顆才是
 * 被指的東西。控制面板的四個標籤頁和封面四角那四顆隱藏按鈕屬於這一類：合進 side-panel
 * 的話，想問「佇列頁是什麼」得先看完從封面講起的六章。判據是「指標停在那兒時，
 * 使用者想知道的是什麼」，不是 DOM 的粗細。
 */
export type PonderTargetId =
    | 'panel-slide'
    | 'player-bar'
    | 'grid-page'
    | 'grid-view-page'
    | 'local-grid-map-page'
    | 'player-page'
    | 'lattice-page'
    | 'help-page'
    | 'settings-page'
    | 'command-palette'
    | 'side-panel'
    // 控制面板裡各自成立的那幾處：封面四角那四顆隱藏按鈕，以及四個標籤頁。
    // 它們是「按元件劃分」的下一層 —— 一格標籤、一顆角上的按鈕本身就是使用者會單獨
    // 指著問的那個東西，合進 side-panel 的話，問一頁要先看完六章。
    | 'panel-cover-actions'
    | 'panel-cover-tab'
    | 'panel-source-tab'
    | 'panel-controls-tab'
    | 'panel-queue-tab'
    | 'panel-account-tab'
    | 'lattice-chrome'
    | 'lyrics-animation-settings'
    | 'theme-settings'
    | 'grid3d-card-style'
    | 'grid-view-card-settings'
    | 'lattice-style-settings'
    | 'grid-action-button'
    | 'grid-view-edit-mode'
    | 'local-folder-actions'
    | 'local-metadata-match'
    | 'local-track-sorting'
    | 'local-grid-controls'
    | 'online-collection-actions'
    | 'local-grid-map-directory-tree'
    // 從 help-page 拆出來的詳細教程：入門頁只留四章概覽，細節各自成目標。
    | 'ponder-basics'
    | 'folia-transport'
    | 'folia-shortcuts'
    | 'folia-desktop'
    | 'queue-command-surface'
    | 'transition-settings'
    | 'local-library-watch'
    | 'queue-settings'
    | 'lyrics-settings'
    | 'grid-palette-hotkey'
    // 設定裡剩下那幾處「介面上沒寫、但改錯了會一直彆扭」的：修飾鍵固定成 Alt 的自定義
    // 快捷鍵、和最近用過分屬兩套機制的固定命令、與來源頁同一個值的音訊增益，以及
    // 只備份視覺那一套、卻叫「備份與匯入」的那一組。
    //
    // 後面三個是藏在對話方塊和整屏編輯器裡的：均衡器拖一根推子就會靜默換槽並覆寫、
    // 調參臺預覽上那三塊看不見的熱區、以及 Theme Park 整屏編輯器本身。
    | 'custom-shortcut-settings'
    | 'pinned-commands'
    | 'replay-gain-settings'
    | 'import-export-settings'
    | 'audio-equalizer'
    | 'vis-playground'
    | 'theme-park'
    | 'lyric-style'
    // 歌詞匯出：命令面板裡那一頁批次匯出。面板上那顆單曲匯出按鈕歸 panel-source-tab 講。
    | 'lyric-export'
    // 隨機播放在哪：沒有隨機模式，只有打亂佇列，以及它的四個入口。連點迴圈按鈕的提示送人來這裡。
    | 'queue-shuffle'
    // bravais 資料庫：牆（頁面教程，bravais 的首頁 / 集合 / 歌手頁都對映到它；平移、翻牌、磁貼、聚焦卡、透光）與中間那道縫（資訊條）各是一篇，互為 related。
    | 'bravais-wall'
    | 'bravais-seam'
    // 登入：主頁的登入按鈕、右下角那一枚，和它們開啟的登入視窗。
    | 'sign-in'
    // 匹配歌詞的視窗：面板來源頁的「匹配歌詞」開啟它。
    | 'lyric-match'
    // 速記簿：左緣滑出的歌曲暫存區（收進來、按來源分組處理、展開成畫布）。
    | 'scratchpad';

/**
 * 導航頁把目標按這個分組。
 *
 * 存在的理由是入門教程不能無限長：總覽只說一段，剩下的靠導航頁把人送到具體那一條。
 * 分組寫在目標自己身上而不是導航頁裡維護一張表 —— 表和登入檔必然走散，
 * 新加的目標會靜悄悄地不出現在導航頁上。
 */
export type PonderTargetCategory = 'basics' | 'playback' | 'browsing' | 'appearance' | 'desktop';

export const PONDER_TARGET_CATEGORIES: readonly PonderTargetCategory[] = [
    'basics', 'playback', 'browsing', 'appearance', 'desktop',
];

/** 懸停提示的三檔可見性。 */
export type PonderHintVisibility = 'always' | 'unseen' | 'off';

export const PONDER_HINT_VISIBILITY_VALUES: readonly PonderHintVisibility[] = ['always', 'unseen', 'off'];

export const isPonderHintVisibility = (value: unknown): value is PonderHintVisibility => (
    typeof value === 'string' && (PONDER_HINT_VISIBILITY_VALUES as readonly string[]).includes(value)
);

/**
 * 視口座標下的矩形，單位 px。骨架層畫的每個框最終都是它。
 *
 * radius 是從真實元素上量來的 border-radius 原樣字串：圓形按鈕要得到圓形骨架，
 * 靠的是量而不是靠場景指令碼去描述形狀 —— 描述一遍就會和真實元件走散。
 */
export type PonderRect = {
    left: number;
    top: number;
    width: number;
    height: number;
    radius?: string;
};

/** 按視口比例表達的矩形，給進入時不在 DOM 裡的元素用。anchorX/anchorY 決定 left/top 是邊還是中心。 */
export type PonderViewportRect = {
    left: number;
    top: number;
    width: number;
    height: number;
    /**
     * 高寬比（height ÷ width，畫素）。給出它時高度由寬度算，`height` 只作兜底。
     *
     * 存在的理由：寬按視口寬算、高按視口高算，同一個 surface 的形狀就隨視窗比例變。
     * 裡面還擺著按**寬度**定尺寸的方塊（控制面板頂上那張正方形封面）而其餘各塊按
     * **高度**的百分比定位時，這兩套單位會在寬屏上錯開 —— 16:9 下封面會直接壓到
     * 標籤排上。鎖死比例之後，一份百分比在任何視窗下都成立。
     */
    aspect?: number;
    anchorX?: 'left' | 'center' | 'right';
    anchorY?: 'top' | 'center' | 'bottom';
};

/** 錨在某個骨架框上的一個點：歸一化座標 + 畫素偏移。游標和按鍵提示的落點都用它。 */
export type PonderAnchorPoint = {
    anchor: string;
    /** 0..1，預設 0.5 */
    x?: number;
    /** 0..1，預設 0.5 */
    y?: number;
    offset?: { x?: number; y?: number };
};

/**
 * 一個骨架框的來源。
 *
 * `dom` 是「按真實 DOM 矩形生成骨架」那條決定的落點：進入瞬間量一次，之後不再訂閱。
 * `derived` 給那些量不到、但幾何完全由另一個框確定的東西（滑軌寬度寫死、判定線在按鈕左 36px）；
 * 推導比查詢穩，還不受目標元素顯隱狀態影響。
 * `synthetic` 給進入時根本不在場的元素（尚未開啟的命令面板、音量面板）。
 */
/**
 * 骨架框畫成什麼樣。純色塊讀起來像色塊，不像介面 —— 角色決定它的邊框、內部紋理和標籤位置。
 */
export type PonderAnchorRole =
    /** 一個面板/容器，畫成帶標題欄和幾行佔位內容的面。 */
    | 'surface'
    /** 一個可按的控制元件，畫成圓角實心小塊。 */
    | 'control'
    /** 一條軌道/滑槽，畫成細長的膠囊。 */
    | 'rail'
    /** 一條判定線/刻度，畫成一根豎線，不畫框。 */
    | 'marker'
    /**
     * 只有幾何、不畫任何東西的區域。
     *
     * synthetic surface 已經把真實介面的輪廓畫出來了，再給裡面每個區域套一個描邊框，
     * 就是把同一個東西畫兩遍 —— 框和標籤互相壓著，反而看不出介面長什麼樣。
     * region 只提供高亮填充和指向線的落點，框本身不可見。
     */
    | 'region';

/** surface 骨架裡面的介面型別；只畫結構，不復制真實介面的業務狀態。 */
export type PonderSurfaceKind =
    /**
     * 只有面板外框，裡面什麼都不畫。模組的面板預設用它：模組畫不出自己介面的骨架，
     * 與其套一個像命令面板的佔位，不如留白，讓骨架框和字幕去講。
     */
    | 'plain'
    | 'palette'
    | 'picker'
    | 'queue'
    | 'volume'
    | 'grid-page'
    | 'grid-view-page'
    | 'local-grid-map'
    | 'player-page'
    | 'lattice-page'
    | 'settings-page'
    | 'player-bar'
    /** 指標停在膠囊上時浮在它上方的那一排快捷操作。 */
    | 'capsule-quick-actions'
    /** 從膠囊原地長出來的命令視窗：輸入行在底，結果在上。 */
    | 'capsule-palette'
    /** 右鍵或按住槽位時在它正上方彈出的那塊換按鈕的浮層。 */
    | 'slot-picker'
    /** 入門教程的示意圖：思索自己是怎麼用的，不對應任何一個真實頁面。 */
    | 'ponder-onboarding'
    | 'bottom-ui-settings'
    | 'side-panel'
    | 'lattice-chrome'
    | 'lyrics-animation-settings'
    | 'theme-settings'
    | 'grid3d-card-style'
    | 'grid-view-card-settings'
    | 'lattice-style-settings'
    | 'grid-action-button'
    | 'grid-view-cards'
    | 'local-folder-actions'
    | 'local-track-list'
    | 'local-grid-controls'
    | 'online-collection-actions'
    | 'desktop-features'
    | 'queue-command'
    | 'transition-settings'
    | 'library-watch-settings'
    | 'queue-settings'
    | 'lyrics-source-settings'
    | 'grid-hotkey-settings'
    | 'custom-shortcut-settings'
    | 'pinned-commands-settings'
    | 'replay-gain-settings'
    | 'import-export-settings'
    | 'audio-equalizer'
    | 'vis-playground'
    | 'theme-park'
    /** 歌詞樣式：調參臺的佈局，預覽和右欄各自可換，背景和歌詞也各自可換。 */
    | 'lyric-style'
    /** 命令面板裡的批次匯出歌詞頁：輸入行、三節多選卡（範圍 / 格式 / 命名），底邊一條操作欄。 */
    | 'lyric-export'
    /** bravais 的牆：縫在正中、左右兩半的磁貼牆，以及平移、翻牌、聚焦卡、透光、進 Lattice 的結果層。 */
    | 'bravais-wall'
    /** bravais 首頁：牆中間 120px 的窄縫（頁籤、二級切換、直達、賬戶、工具格）。 */
    | 'bravais-seam-home'
    /** bravais 集合 / 歌手頁：300px 的完整資訊條，以及書脊、摺疊、列表面板幾檔。 */
    | 'bravais-seam-strip'
    /** 沒有人登入時的主頁，和蓋在它上面的登入視窗。 */
    | 'sign-in'
    /** 匹配歌詞的視窗：左邊來源、搜尋和結果，右邊選中的那一條和它的歌詞。 */
    | 'lyric-match'
    /** 速記簿：一面資料庫磁貼牆和左緣的把手，以及滑出的抽屜、展開成的畫布。 */
    | 'scratchpad';

/**
 * 以來源矩形為 0..1 座標系的相對矩形。
 *
 * 語義刻意和 CSS 的 inset + aspect-square 對齊：合成介面用 relativeRectStyle 把同一條記錄
 * 翻成定位樣式，target 用它宣告錨點。兩邊各寫一遍百分比必然走散，高亮就會落在真實元素旁邊。
 *
 * 水平方向給 left/right/width 中的兩個，垂直方向給 top/bottom/height 中的兩個；
 * square 表示高度按寬度推成畫素意義上的正方形，對應 CSS `aspect-square`。
 */
export type PonderRelativeRect = {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
    width?: number;
    height?: number;
    square?: boolean;
    /**
     * 高度 = 畫素寬度 × aspect，對應 CSS `aspect-ratio: 1 / aspect`。square 是 aspect 為 1 的特例。
     * 和一個 square 元素同高時用它：height 是按來源矩形的高度算的，寬高比一變兩者就對不齊。
     */
    aspect?: number;
};

type PonderAnchorCommon = {
    /** 骨架上給這個框標的名字。不給就不標。 */
    labelKey?: string;
    /** 預設 'control'。 */
    role?: PonderAnchorRole;
    /**
     * 標籤放哪。預設 surface 放框內左上，其餘放框上方。
     * 互相巢狀的框（按鈕和包著它的滑軌）必須顯式錯開，否則兩個標籤會疊在一起。
     */
    labelPlacement?: 'above' | 'below' | 'inside';
    /** role=surface 時用更接近真實 DOM 的骨架，避免所有面板都長成同一塊佔位文本。 */
    surfaceKind?: PonderSurfaceKind;
    /**
     * 這個框一開始不在場，要等一個 reveal 步驟把它放出來。
     *
     * 命令面板、設定裡的選擇器、音量面板這些都是某個動作的**結果**：一進場就擺在螢幕上，
     * 字幕再說「按 S 開啟命令面板」就成了旁白，演的和說的對不上。
     */
    startsHidden?: boolean;
    /**
     * 骨架框的圓角，原樣交給 CSS。
     *
     * dom 錨點是從真實元素上量的，synthetic 錨點沒有可量的物件 —— 底部控制條是一條膠囊，
     * 不寫出來就會被畫成一個圓角矩形。
     */
    radius?: string;
};

export type PonderAnchorSource = PonderAnchorCommon & (
    | { kind: 'dom'; selector: string; fallback?: PonderViewportRect }
    | { kind: 'synthetic'; rect: PonderViewportRect }
    | {
          kind: 'relative';
          from: string;
          /** 以來源矩形為 0..1 座標系；頁面 surface 內的真實區域都用它標註。 */
          rect: PonderRelativeRect;
      }
    | {
          kind: 'derived';
          from: string;
          /** 四邊各自外擴的 px，可為負。 */
          expand?: { left?: number; right?: number; top?: number; bottom?: number };
          /** 給了 at + size 就只取 from 上的一個點，再按 size 畫框。 */
          at?: PonderAnchorPoint;
          size?: { width: number; height: number };
      }
);

type PonderStepBase = {
    id: string;
    /** true = 與上一步同時開始，而不是接在它後面。字幕配動作全靠它。 */
    withPrevious?: boolean;
    /** true = 這一步的起點是一個關鍵幀，進度條上畫刻度，←/→ 跳到它。 */
    keyframe?: boolean;
};

/**
 * 場景原語。
 *
 * `drag` 和 `highlight` 是在 caption / cursor / keypress / pausePoint 四個之外加的：
 * 面板滑動和底欄拖高兩個場景的主體就是拖，而 `highlight` 是「這個框現在重要」的唯一表達方式 ——
 * 骨架框本身是靜態的，沒有它就只有游標在動、看不出在動誰。
 */
export type PonderStep =
    | (PonderStepBase & {
          kind: 'caption';
          textKey: string;
          durationMs: number;
          /**
           * 這段字幕在講哪個錨點：聚焦框落到它身上，並帶上它的名字。
           * 字幕固定在畫面下方，沒有它，一句話和畫面上五個框之間就沒有任何對應關係。
           * 框圈的是整個錨點。
           */
          pointTo?: { anchor: string };
      })
    | (PonderStepBase & {
          kind: 'cursor';
          to: PonderAnchorPoint;
          from?: PonderAnchorPoint;
          durationMs: number;
          ease?: string;
          press?: 'down' | 'up' | 'tap';
      })
    | (PonderStepBase & { kind: 'drag'; from: PonderAnchorPoint; to: PonderAnchorPoint; durationMs: number; ease?: string })
    | (PonderStepBase & { kind: 'keypress'; keys: string[]; at: PonderAnchorPoint | 'bottom'; durationMs: number })
    | (PonderStepBase & { kind: 'highlight'; anchor: string; intensity?: [number, number]; durationMs: number })
    /**
     * 把一個 startsHidden 的框放出來。
     *
     * 和 surfaceState 是一對：surfaceState 換的是某個 surface **內部**的那一屏，
     * reveal 管的是這個框本身在不在場。按下 S 之後命令面板才長出來，靠的是它。
     */
    | (PonderStepBase & {
          kind: 'reveal';
          anchor: string;
          durationMs: number;
          transition?: 'fade' | 'slide-up' | 'zoom';
      })
    /**
     * 把 synthetic surface 切到一次操作之後的結果層。
     *
     * 頁面教程不能只演「游標按了哪裡」；開啟集合、展開海報、喚出工具面板這些結果
     * 才是操作的含義。結果層預先渲染，時間線只寫 opacity/transform，不觸發 React render。
     */
    | (PonderStepBase & {
          kind: 'surfaceState';
          anchor: string;
          state: string;
          durationMs: number;
          transition?: 'fade' | 'slide-up' | 'zoom';
      })
    /** pausePoint：短暫停留後自動繼續。必然是關鍵幀，不需要顯式寫 keyframe。 */
    | (PonderStepBase & { kind: 'pause'; dwellMs?: number });

/** pausePoint 的預設停留時長。留給讀字幕，短了會逼著人倒回去重看。 */
export const PONDER_DEFAULT_DWELL_MS = 1400;

/**
 * 一章播完之後自動進入下一章的讀條時長。
 *
 * 教程是連著看的，每章結束都要伸手點一下「下一章」，連貫感就斷在每一章的末尾。
 * 讀條是明示的：條走完之前暫停、把指標移到那顆按鈕上、或者按任意鍵，都會把它取消，
 * 所以「自動」不會把正在讀字幕的人推走。
 */
export const PONDER_AUTO_ADVANCE_MS = 2000;

/**
 * 高亮填充的最大不透明度。
 *
 * DSL 裡的 intensity 是 0..1 的「有多亮」，落到畫面上要乘這個係數：直接用 1.0 畫主題色
 * 會得到一整塊純色，骨架就不再是骨架了。
 */
export const PONDER_HIGHLIGHT_MAX_OPACITY = 0.3;

/**
 * 一章可以附帶的「直接去那兒」入口。
 *
 * 教程講完某個設定藏在哪之後，讓人自己再翻一遍設定面板是沒必要的損耗 ——
 * 尤其這些設定本來就以難找著稱，正是它們被收進教程的原因。
 *
 * anchorId 故意只宣告成 string：types 層不該反向依賴 components 層的
 * settingsAnchorModel。寫錯了由 ponderSceneAction 的單測擋住，它會去核對
 * SETTINGS_ANCHOR_DEFINITIONS 裡確實有這個錨點。
 */
export type PonderSceneAction =
    | {
          kind: 'openSettings';
          anchorId: string;
          labelKey: string;
      }
    /**
     * 開啟歌詞動畫調參臺並停在某一頁。
     *
     * 調參臺不是 SettingsAnchor —— 它是設定裡的一個整屏子檢視，四頁由 section 選，
     * 所以不能走 openSettings 的錨點。section 同樣只宣告成 string，理由同上；
     * ponderRegistry 的單測核對它是調參臺真實存在的一頁。
     */
    | {
          kind: 'openVisualizerSettings';
          section: string;
          labelKey: string;
      }
    /**
     * 在外部瀏覽器裡開啟一個地址。
     *
     * 給「更多說明看文件」這類出口：教程講得完的東西講完了，講不完的該把人送到文件去，
     * 而不是在字幕裡念一串網址讓人手抄。
     */
    | {
          kind: 'openUrl';
          url: string;
          labelKey: string;
      };

export type PonderSceneScript = {
    id: string;
    titleKey: string;
    /** 這一章講的那個設定在哪兒，給一個直接跳過去的入口。 */
    action?: PonderSceneAction;
    anchors: Record<string, PonderAnchorSource>;
    steps: PonderStep[];
    /**
     * 這一章此刻講不講得通。
     *
     * 目標是按元件劃分的，一個元件裡卻不是每件事都始終存在：進度條右邊那兩個槽位
     * 可以放十個動作中的任意兩個，「隨機其實是洗一次牌」這一章只有在真的放著隨機時
     * 才該出現 —— 否則是在講一個螢幕上根本沒有的按鈕。
     * 不給就是始終適用。進入教程時求值一次。
     */
    isAvailable?: () => boolean;
};

export type PonderTargetDefinition = {
    id: PonderTargetId;
    /** i18n key，標題欄「💡 思索 · <名稱>」和命令面板列表共用。 */
    titleKey: string;
    /** 導航頁把它排在哪一組。必填 —— 漏了就等於這個目標在導航頁上不存在。 */
    category: PonderTargetCategory;
    /** 導航頁卡片上的一句話。不給就只顯示標題。 */
    summaryKey?: string;
    /**
     * 懸停命中用的選擇器。`null` 表示這個目標在真實 DOM 裡沒有穩定落點，
     * 只能從命令面板的思索列表進入。
     */
    hoverSelector: string | null;
    /**
     * 此刻教它有沒有意義。必須和被教元件自己的啟用判斷讀同一個真源，
     * 否則會出現「面板已展開、滑動手勢本身是關的，卻還在提示教它」。
     */
    isAvailable?: () => boolean;
    /**
     * 同一個元素被多個目標的選擇器同時命中、且命中深度一樣時，取 priority 大的。
     *
     * 槽位按鈕就是這種情況：它既屬於「這兩個位置的按鈕可以換」，也屬於「隨機播放在
     * Folia 裡是另一回事」。預設 0。
     */
    priority?: number;
    /** 頁面教程可以列出本頁仍有獨立教程的元件，並讓使用者直接進入。 */
    relatedTargetIds?: PonderTargetId[];
    scenes: PonderSceneScript[];
};

/** compilePonderScene 的產物：鋪平後的時間線，不含任何動畫庫概念。 */
export type PonderTimelineEntry = { step: PonderStep; atMs: number; durationMs: number };

export type PonderKeyframe = { stepId: string; atMs: number };

export type PonderTimelinePlan = {
    totalMs: number;
    entries: PonderTimelineEntry[];
    keyframes: PonderKeyframe[];
};
