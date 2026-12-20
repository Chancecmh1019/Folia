// src/library/suites/grid/transitions/gridMorphContract.ts
// 卡片與「移形換影」（suites/grid/transitions 裡的 CollectionMorphOverlay 等）之間的 DOM 契約。
//
// 轉場靠 `getBoundingClientRect()` 直接讀真實元素，而不是把矩形沿 React 樹傳下去 —— 這樣
// 封面用的是使用者正在看的那張 <img>，兩邊不會有時序或佈局漂移。代價是這套握手完全建立在
// 屬性名上：任何一側單獨改名都不會報錯，只會讓轉場靜默失效（沒有 morph，沒有報錯）。所以
// 名字集中在這裡，生產方（Grid3DSlider / GridView / ArtistGridView / 探索頁的卡片 / 佇列拼貼
// 放大的圖塊）和消費方（morph 探針）都從這一份取。suite 以外的卡片（探索頁、佇列拼貼）掛的那五個屬性定義在
// components/collectionFlight（suite 以外不能 import suite），這裡原樣轉出。

export {
    CARD_TITLE_ATTR,
    LATTICE_TILE_ATTR,
    LATTICE_WALL_ATTR,
    MORPH_SHADE_ATTR,
    MORPH_SOURCE_ATTR,
} from '../../../../components/collectionFlight';

/** 首頁 3D 滑條卡片的序號（Grid3DSlider 寫入）。 */
export const GRID3D_CARD_INDEX_ATTR = 'data-grid3d-index';

/** 詳情網格卡片的穩定 id（GridView / ArtistGridView 寫入）。 */
export const GRID_CARD_ITEM_ID_ATTR = 'data-folia-grid-item-id';

/** Where a cover flying into a page lands: the box that holds the page's own picture at that
 * place (GridView's stand-in card, ArtistGridView's round picture). One a page, with no
 * entrance of its own: at its place and size in the commit that mounts it. */
export const MORPH_TARGET_ATTR = 'data-folia-morph-target';

/** The box a card draws around its picture and title: its background, border and shadow
 * (PolaroidCard, the home slider's cards, GridView's stand-in). It flies with the cover. A card
 * with none (a bare picture) has no such element. */
export const MORPH_FRAME_ATTR = 'data-folia-morph-frame';

/** 活動中的詳情網格的標記：帶這個屬性的元素（ActiveGridMarker 渲染的）的**父元素**就是
 * 當前那一層網格。出棧的舊網格在退出動畫期間仍留在 DOM 裡且帶同樣的卡片屬性，靠它可以只量
 * 新網格。 */
export const ACTIVE_GRID_ATTR = 'data-folia-active-grid';

/** 正在退出的那一層的標記：同一個標記元素在它那一層開始退出時換成這個屬性。返回時散開的
 * 就是這一層的卡片。 */
export const LEAVING_GRID_ATTR = 'data-folia-leaving-grid';

/** 歌手頁 intro cluster（圓形頭像與簡介卡）的標記：它們不是可搬運的卡片。 */
export const ARTIST_INTRO_ATTR = 'data-folia-morph-intro';

/** 帶這個屬性值的元素要當作 intro cluster 排除。 */
export const ARTIST_INTRO_VALUE_AVATAR = 'avatar';
export const ARTIST_INTRO_VALUE_BIO = 'bio';
