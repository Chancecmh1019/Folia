import type { BravaisLayerEntries, BravaisLayerWall, BravaisSeamAlbum, BravaisSeamArtist, BravaisSeamArtistSongs, BravaisSeamCollection, BravaisSeamFilter } from './bravaisSeamModels';
import type { BravaisHomeLayer, BravaisHomeSeam } from './bravaisHomeModels';
import type { LibraryHomeSpecialKind } from '../../core/home/homeSpecialCards';
import type { BravaisLayerShape } from './bravaisWallShape';

// src/library/suites/bravais/bravaisLayer.ts
// bravais 的層描述（設計稿 §8.1）：surface 把 core binding 的資料投影成它，推進 bravaisStageStore，stage 只讀它畫牆。
// 層描述裡只有已投影的展示資料和回撥——沒有資源物件、沒有控制器：stage 不知道資料從哪來，也不直接改任何東西。
// 回撥的引數一律是條目 key（BravaisItem.key），surface 自己把 key 映射回曲目 / 卡片。

/** 磁貼上的內容種類（設計稿 §6；'wall' 留白由 stage 自己畫，不出現在條目裡）。 */
/** tag：首頁 Folia「標籤」頁籤的卡（速記簿「時刻」裡打的標籤）。 */
export type BravaisItemKind = 'track' | 'playlist' | 'album' | 'artist' | 'folder' | 'feed' | 'tag';

/** 專輯牆上曲目封面的畫法（bravaisAlbumWall）：整面牆拼成一張封面，或從封面上切下來的碎片。 */
export type BravaisCoverArt = { mode: 'mosaic' | 'shard'; url: string };

/** 牆上一張磁貼的內容。 */
export type BravaisItem = {
    /** 層內唯一的 key：集合是條目鍵（core 的 entryKey），首頁卡片是 `card:<id>`。翻牌按它判斷「內容變了沒有」。 */
    key: string;
    kind: BravaisItemKind;
    title: string;
    subtitle: string;
    /** 副標題的懸停說明（換過來源的行）；沒有就不給。 */
    subtitleHint?: string;
    coverUrl?: string;
    /** coverUrl 是专辑借给这首歌的（它自己没封面，#1507）：专辑墙把它当作没封面的歌，切专辑封面画。 */
    albumCoverLent?: boolean;
    /** 专辑墙（has-album-wall）上这首的封面画法；没有就照常画整张封面。 */
    coverArt?: BravaisCoverArt;
    /** 徽標文字：集合層是條目序號（01、02…），首頁與歌手頁是種類（歌單 / 專輯…），集合帶曲目數（「歌單 · 124」）。 */
    badge: string;
    /**
     * 徽標是歌曲的序號（formatEntryBadge 給的，集合頁與歌手頁的歌曲）而不是種類文字。「只顯示正在播放的序號」（#930）
     * 按它藏起其他歌曲的序號，不從徽標文字猜。
     */
    badgeIsIndex?: boolean;
    /**
     * 集合的曲目數（已翻譯的「N 首」，設計稿 §7.7）：只有集合（專輯 / 歌單 / 資料夾 / 每日推薦）有，而且只在曲目數已知時給；
     * 它進磁貼的可訪問名，標籤上寫的是「種類 · N」；給了它，副標題裡就不再重複曲目數。
     */
    trackCountLabel?: string;
    /** 歌曲的播放鍵（getPlaybackSongKey）：與正在播放的那首比較。 */
    playbackKey?: string;
    /** 聚焦卡上的專輯 / 歌手鍊接與時長（只有歌曲有）。 */
    album?: string;
    artists?: readonly string[];
    durationLabel?: string;
    /** The official playback page for a listener’s private upload. */
    uploadPageUrl?: string;
    /** 不可播放（灰顯）。 */
    unavailable?: boolean;
    /** B9 首頁：歌單類卡片可隱藏（右上角眼睛按鈕）；hidden 是它此刻在隱藏表裡（管理隱藏視圖裡顯示）。 */
    hideable?: boolean;
    hidden?: boolean;
    /** 集合頁的刪除模式：右上角常駐 X（移出這張歌單）；點磁貼不展開聚焦卡。 */
    removable?: boolean;
    /** B9 首頁：批次模式裡被選中（帶勾、不灰）。 */
    selected?: boolean;
    /** B9 首頁：灰度 + 半透明（批次模式裡沒選中的、管理隱藏視圖裡已隱藏的）。 */
    dimmed?: boolean;
    /** B9 首頁：點了直接播放、不進新層（私人 FM）：stage 不記起點。 */
    direct?: boolean;
    /**
     * 首頁的特殊集合（我喜歡的音樂、私人 FM、全部歌曲…，判定在 core 的 resolveLibraryHomeSpecial）：左上角的型別標籤
     * 換成強調色底 + 小圖示（BravaisTile）。普通卡片沒有。
     */
    special?: LibraryHomeSpecialKind;
};

/** 首頁縫裡的頁籤（只有首頁層有）。 */
export type BravaisSeamTab = {
    key: string;
    label: string;
    active: boolean;
    disabled: boolean;
    /** 頁籤的 title（不可用的原因）；不給就是 label。 */
    title?: string;
};

/** 縫裡畫什麼（設計稿 §5「內容」）。文案都是已翻譯的。 */
export type BravaisSeamModel = {
    /** 豎排主標題。 */
    title: string;
    /** 麵包屑最後一級（首頁為「書庫」）。 */
    crumb: string;
    /** 後設資料行：曲目數、來源等。 */
    meta: string;
    /** 狀態行（載入中、錯誤、空、本頁籤還沒有牆面）；沒有就不顯示。 */
    status?: string;
    tabs?: readonly BravaisSeamTab[];
    onSelectTab?: (key: string) => void;
    /** 播放 / 加入當前範圍；沒宣告或不可用時不給。 */
    onPlayScope?: () => void;
    /** 隨機播放當前範圍（core 的 shuffle-scope）：給了，「播放全部」就切成兩半，右邊一格是它（BravaisSeamPlayScope）。 */
    onShuffleScope?: () => void;
    onEnqueueScope?: () => void;
    /** 歌手頁：開啟這位歌手的「全部歌曲」（#918，傾斜資訊條上的按鈕）；沒宣告或不可用時不給。 */
    onOpenAllSongs?: () => void;
    /**
     * 這面牆的「當前頁過濾」輸入位（設計稿 §7.6）：首頁各頁籤、集合、歌手頁、目錄面板都有；suite 沒宣告過濾時不給。
     * 完整資訊條、面板與首頁窄縫把它畫成縫自己的輸入框（BravaisSeamFilterField）。
     */
    filter?: BravaisSeamFilter;
    /** B7 集合頁：收藏星標、補頁進度、狀態與結果提示、日期步進、「⋯ 更多」、表單態（見 bravaisSeamModels）。 */
    collection?: BravaisSeamCollection;
    /** B9 首頁：二級切換、工具按鈕、「⋯」、管理隱藏、掃描進度、搜尋、賬戶位（見 bravaisHomeModels）。 */
    home?: BravaisHomeSeam;
    /** B8 歌手頁：頭像、別名、簡介與統計（ArtistGridView 的資訊）。 */
    artist?: BravaisSeamArtist;
    /** 歌手的「全部歌曲」那一層：畫成歌手海報的變體（見 bravaisSeamModels 的 BravaisSeamArtistSongs）。 */
    artistSongs?: BravaisSeamArtistSongs;
    /** 專輯頁：封面、歌手、年份與元資訊（左邊釘住的專輯海報，見 bravaisAlbumModel）。只有專輯型別的集合有。 */
    album?: BravaisSeamAlbum;
    /** B8：播放 / 加入當前範圍的按鈕文案（歌手頁是「播放熱門」「加入熱門歌曲」）；不給就是「播放全部」「加入佇列」。 */
    scopeLabels?: { play: string; enqueue: string };
};

export type BravaisLayerSurface = 'home' | 'collection' | 'artist';

/**
 * 「定位正在播放」（app/playing-song-locator）裡這一層被問時要的：問它用的頁鍵（與網格的集合頁同一個），列表此刻全不全，
 * 過濾開著時怎麼清掉。回答由 stage 做（useBravaisLocate）。
 */
export type BravaisLayerLocate = {
    pageKey: string;
    isFiltered: boolean;
    cardsStillArriving: boolean;
    hasReadFailed: boolean;
    clearFilter: () => void;
};

/** 一層牆的描述。 */
export type BravaisLayer = {
    /** 層身份：首頁是 `home:<頁籤>`，集合是會話鍵（collectionKey）。換了就是換層。 */
    key: string;
    /** 佈局記憶與 layout.forget 用的會話鍵（首頁為 'home'）。 */
    sessionKey: string;
    surface: BravaisLayerSurface;
    /** B6 只有無限拼貼；有限拼貼（過濾、搜尋）在 B7 接上。 */
    mode: 'infinite' | 'finite';
    items: readonly BravaisItem[];
    seam: BravaisSeamModel;
    /** surface 自己的 isInteractive（首頁在集合層開啟時為 false）。 */
    isInteractive: boolean;
    /** 會話裡記著的焦點條目（進入時如果沒有起點磁貼，鍵盤焦點落在它上面）。 */
    focusedEntryKey: string | null;
    /** 正在播放的那首在這一層裡的條目 key（沒有就是 null）。 */
    nowPlayingKey: string | null;
    /** 已在播放佇列裡的條目 key（聚焦卡顯示「✓ 已在佇列」）。 */
    queuedKeys: ReadonlySet<string>;
    /** 開啟一個非歌曲條目（歌單 / 專輯卡）：push 下一層。 */
    onOpenItem?: (key: string) => void;
    onPlayItem?: (key: string) => void;
    onEnqueueItem?: (key: string) => void;
    /**
     * 歌曲卡片上懸浮才出現的兩顆（BravaisTileQuickActions）：收進速記簿、收藏到歌單（應用的歌單選擇器，含「我喜歡」）。
     * 能不能做由 surface 判定（suite 宣告 ∩ 宿主埠 ∩ 這首的來源）；不給就沒有那顆。
     */
    canCollectItem?: (key: string) => boolean;
    onCollectItem?: (key: string) => void;
    canSaveItemToPlaylist?: (key: string) => boolean;
    onSaveItemToPlaylist?: (key: string) => void;
    /** 聚焦卡上的專輯 / 歌手鍊接；能不能開啟由 surface 判定（canOpen*）。 */
    canOpenAlbum?: (key: string) => boolean;
    onOpenAlbum?: (key: string) => void;
    canOpenArtist?: (key: string, index: number) => boolean;
    onOpenArtist?: (key: string, index: number) => void;
    /** 鍵盤焦點換到了這一項（低頻、離散）：surface 記下，離開時按會話的代寫回。 */
    onFocusEntry?: (key: string | null) => void;
    /** Esc 階梯的最後一步（離開但保留）。首頁沒有。 */
    onBack?: () => void;
    /** 縫裡的返回按鈕（完成：宿主清會話、忘佈局）。首頁沒有。 */
    onDone?: () => void;
    /**
     * B11 麵包屑點選跳層（宿主的 LibraryCollectionNavigation.onPopTo）：depth = 保留的層數，按導航棧裡的位置算。
     * 呼叫方不跑 beforeBack、也不先關面板（導航層走瀏覽器歷史，越過面板記錄）。首頁沒有。
     */
    onPopTo?: (depth: number) => void;
    /** B7：牆的內容規則（無限拼貼的迴圈週期、有限拼貼的規劃條目數、過濾身份、載入呼吸）。 */
    wall?: BravaisLayerWall;
    /** B7：列表面板與條目動作（聚焦卡「⋯」、Esc 階梯的過濾詞一級）。 */
    entries?: BravaisLayerEntries;
    /** 集合頁參與「定位正在播放」；首頁、歌手頁沒有（與網格相同）。 */
    locate?: BravaisLayerLocate;
    /** B9：首頁的目錄樹面板、批次模式、眼睛按鈕與 F6 切頁籤（見 bravaisHomeModels）。 */
    home?: BravaisHomeLayer;
    /**
     * 牆的形狀（bravaisWallShape）：不給就是 wall 的塊；探索頁籤給它的 section 排法，牆按網格探索拼貼的樣子鋪。
     * 換形狀時整牆先在舊形狀上出場，再在新形狀上入場。
     */
    shape?: BravaisLayerShape;
};

