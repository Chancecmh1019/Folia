import {
    COLLECTION_MORPH_MIN_RECT_WIDTH,
    type CollectionMorphCard,
    type CollectionMorphFrame,
    type CollectionMorphRect,
    type CollectionMorphTitle,
} from './morphGeometry';
import {
    ACTIVE_GRID_ATTR,
    ARTIST_INTRO_ATTR,
    CARD_TITLE_ATTR,
    GRID3D_CARD_INDEX_ATTR,
    GRID_CARD_ITEM_ID_ATTR,
    LATTICE_TILE_ATTR,
    LATTICE_WALL_ATTR,
    LEAVING_GRID_ATTR,
    MORPH_FRAME_ATTR,
    MORPH_SHADE_ATTR,
    MORPH_SOURCE_ATTR,
    MORPH_TARGET_ATTR,
} from './gridMorphContract';
import { settleStandInHandover } from './standInHandover';

// src/library/suites/grid/transitions/morphProbes.ts
// The morph's measuring tape: every rectangle the transition flies is read here,
// straight off the real DOM, and every attribute name it reads comes from
// gridMorphContract.ts (the single handshake shared with the grid components).
//
// Deliberately store-free. This module only measures and (optionally) reports
// clicks, with one exception: before the centred card is measured, a stand-in that is
// handing over to it is brought to the end of that (probeCentredCard). The store owns
// state and the overlay owns lifecycle, so there is no
// import cycle and the probes stay testable in isolation. The capture-phase
// click listener lives behind attachMorphCapture so it is attached by a React
// effect and disposed with it, instead of running as a module side effect on
// every HMR reload.

/** 採集結果：卡片量好了，但還不屬於任何一次導航（導航快照由呼叫方在任何 React
 * onClick 生效之前補上，見 attachMorphCapture 的 capture 階段語義）。 */
export interface CollectionMorphCapture extends CollectionMorphCard {
    sourceKey: string | null;
}

export type MorphCaptureHandler = (capture: CollectionMorphCapture) => void;

/** A card on the page: what a flight needs of it, and the elements that draw it. */
export interface MeasuredCard extends CollectionMorphCard {
    /** The element that draws the picture; null for a box that holds none yet. */
    picture: HTMLElement | null;
    /** The whole card: what is hidden while a carrier stands for it. */
    card: HTMLElement;
}

/** The card alone, without the elements it was read off. */
export const cardOf = ({ picture: _picture, card: _card, ...measured }: MeasuredCard): CollectionMorphCard => measured;

export const rectOfElement = (el: Element | null): CollectionMorphRect | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
};

// How many elements above a picture are asked for the corners it is cut to.
const CLIP_SEARCH_DEPTH = 4;

/**
 * The corner radius a picture is drawn with, in screen pixels. The corners are seldom the
 * picture's own: a box around it has the radius and cuts it (`overflow: hidden`), sometimes
 * with a border between, which takes its width off the radius the picture is left with. A
 * card drawn scaled (the centred card of a grid) has its radius scaled with it.
 */
const drawnRadiusOf = (picture: HTMLElement, root: Element, rect: CollectionMorphRect): number => {
    let element: HTMLElement | null = picture;
    for (let depth = 0; element && depth <= CLIP_SEARCH_DEPTH; depth += 1) {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const scale = element.offsetWidth > 0 ? box.width / element.offsetWidth : 1;
        const stated = style.borderTopLeftRadius;
        const radius = (stated.endsWith('%') ? (Number.parseFloat(stated) / 100) * element.offsetWidth : Number.parseFloat(stated)) * scale;
        if (radius > 0 && (element === picture || style.overflowX !== 'visible')) {
            const inset = Math.max(0, rect.x - box.left);
            return Math.max(0, Math.min(radius - inset, rect.width / 2, rect.height / 2));
        }
        if (element === root) break;
        element = element.parentElement;
    }
    return 0;
};

const frameOf = (element: HTMLElement | null): CollectionMorphFrame | null => {
    const rect = rectOfElement(element);
    if (!element || !rect) {
        return null;
    }
    const style = getComputedStyle(element);
    return {
        rect,
        radius: drawnRadiusOf(element, element, rect),
        background: style.backgroundColor,
        border: `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
        shadow: style.boxShadow,
        // The theme's text colour is a variable on the app's root element, which the carrier
        // (under <body>) is not inside: it is read here, off the card, as a value.
        edge: style.getPropertyValue('--text-primary').trim() || style.color,
    };
};

// What makes a line of text look as it does, by React's style name and by CSS's.
const TITLE_STYLES: Array<[string, string]> = [
    ['fontFamily', 'font-family'], ['fontSize', 'font-size'], ['fontWeight', 'font-weight'], ['fontStyle', 'font-style'],
    ['letterSpacing', 'letter-spacing'], ['lineHeight', 'line-height'], ['color', 'color'], ['textAlign', 'text-align'],
    ['textShadow', 'text-shadow'], ['textTransform', 'text-transform'], ['whiteSpace', 'white-space'],
    ['wordBreak', 'word-break'], ['overflowWrap', 'overflow-wrap'], ['textOverflow', 'text-overflow'],
    ['WebkitLineClamp', '-webkit-line-clamp'], ['opacity', 'opacity'],
];

const titleOf = (element: HTMLElement | null): CollectionMorphTitle | null => {
    const rect = rectOfElement(element);
    const text = element?.textContent?.trim() ?? '';
    if (!element || !rect || !text) {
        return null;
    }
    const computed = getComputedStyle(element);
    return {
        rect,
        text,
        width: element.offsetWidth,
        height: element.offsetHeight,
        fontSize: Number.parseFloat(computed.fontSize) || 14,
        style: Object.fromEntries(TITLE_STYLES.map(([name, property]) => [name, computed.getPropertyValue(property)])),
    };
};

/**
 * The layer a card draws over its picture, where it marks one (MORPH_SHADE_ATTR): the background
 * that element is drawn with, with the card's own colours in it as values. The carrier, which is
 * outside the card, draws the same layer from it.
 */
const shadeOf = (card: HTMLElement): string | null => {
    const layer = card.querySelector<HTMLElement>(`[${MORPH_SHADE_ATTR}]`);
    return layer ? getComputedStyle(layer).background || null : null;
};

/**
 * The card at `root`: its picture, and its frame and title where it has them. `root` is the card
 * itself, or a box of it that holds the picture (a landing place); the frame is looked for around
 * it and inside it, the title inside whichever is the outer. Null where there is no picture,
 * unless `evenBare`: the box itself then stands for the picture (an artist that has none).
 */
export const measureCard = (root: Element | null, evenBare = false): MeasuredCard | null => {
    if (!(root instanceof HTMLElement)) {
        return null;
    }
    const picture = root instanceof HTMLImageElement ? root : root.querySelector<HTMLImageElement>('img');
    const rect = rectOfElement(picture) ?? (evenBare ? rectOfElement(root) : null);
    if (!rect) {
        return null;
    }
    const frame = root.closest<HTMLElement>(`[${MORPH_FRAME_ATTR}]`) ?? root.querySelector<HTMLElement>(`[${MORPH_FRAME_ATTR}]`);
    const card = frame?.contains(root) ? frame : root;
    return {
        rect,
        radius: drawnRadiusOf(picture ?? root, root, rect),
        url: picture ? picture.currentSrc || picture.getAttribute('src') || null : null,
        proportions: picture && picture.naturalWidth > 0 && picture.naturalHeight > 0 ? picture.naturalWidth / picture.naturalHeight : 0,
        frame: frameOf(frame),
        title: titleOf(card.querySelector<HTMLElement>(`[${CARD_TITLE_ATTR}]`)),
        shade: shadeOf(card),
        picture,
        card,
    };
};

const markedRoot = (attribute: string): HTMLElement | null => (
    typeof document === 'undefined' ? null : document.querySelector(`[${attribute}]`)?.parentElement ?? null
);

/**
 * 當前活動的詳情網格根。出棧的舊網格在退出動畫期間仍留在 DOM 裡，並且帶著同樣的
 * 卡片屬性；不限定範圍就會量到舊網格的卡片。GridView / ArtistGridView 在自己的根節點裡放了
 * 一個 ActiveGridMarker：它（按 framer 的 useIsPresent()）只在還沒開始退出的那一層裡帶著
 * 這個屬性，所以同一時刻只可能有一個，它的父元素就是當前那一層。標記缺失時
 * 退回整篇文件，保證轉場不會因為標記丟失而整個失效。沒有 document（單測、非瀏覽器上下文）時
 * 返回 null。
 */
export const activeGridRoot = (): ParentNode | null => {
    if (typeof document === 'undefined') {
        return null;
    }
    return markedRoot(ACTIVE_GRID_ATTR) ?? document;
};

/** The page that is leaving (its marker says so from the commit that takes it off the navigation); null where none is. */
export const leavingGridRoot = (): HTMLElement | null => markedRoot(LEAVING_GRID_ATTR);

// The source key of the poster wall's grown tile is this and the tile's id.
const LATTICE_KEY = 'lattice:';

/** The source key of the poster wall's tile with this id, grown. */
export const latticeSourceKey = (tileId: string): string => `${LATTICE_KEY}${tileId}`;

const cardSelectorForSourceKey = (sourceKey: string): string | null => {
    if (sourceKey.startsWith('grid3d:')) {
        return `[${GRID3D_CARD_INDEX_ATTR}="${CSS.escape(sourceKey.slice('grid3d:'.length))}"]`;
    }
    if (sourceKey.startsWith('item:')) {
        return `[${GRID_CARD_ITEM_ID_ATTR}="${CSS.escape(sourceKey.slice('item:'.length))}"]`;
    }
    if (sourceKey.startsWith('source:')) {
        return `[${MORPH_SOURCE_ATTR}="${CSS.escape(sourceKey.slice('source:'.length))}"]`;
    }
    if (sourceKey.startsWith(LATTICE_KEY)) {
        return `[${LATTICE_TILE_ATTR}="${CSS.escape(sourceKey.slice(LATTICE_KEY.length))}"]`;
    }
    return null;
};

/**
 * Whether the card a source key stands for, not on the page now, is still to come: the poster
 * wall's tile, while the wall is on the page. The navigation back to the wall puts it up anew,
 * and it measures itself before it draws a tile. A flight back to such a card waits for it.
 */
export const isCardToCome = (sourceKey: string | null): boolean => (
    Boolean(sourceKey?.startsWith(LATTICE_KEY))
    && typeof document !== 'undefined'
    && document.querySelector(`[${LATTICE_WALL_ATTR}]`) !== null
);

/** The card a source key stands for, where it is under `root` now (the whole page by default). */
export const findMorphCard = (sourceKey: string | null, root?: ParentNode | null): HTMLElement | null => {
    if (!sourceKey || typeof document === 'undefined') {
        return null;
    }
    const selector = cardSelectorForSourceKey(sourceKey);
    return selector ? (root ?? document).querySelector<HTMLElement>(selector) : null;
};

/**
 * Where a flight into the active page lands: the page's stand-in (GridView) or the artist's
 * picture (ArtistGridView). Both carry MORPH_TARGET_ATTR and have no entrance of their own: each
 * is at its place and size in the commit that mounts it, which is the commit that mounts its
 * page. The artist's picture is in a card that moves with the grid, and on a page that is come
 * back to it is a landing place only once the artist has been read.
 * Where the box holds no picture yet (an artist without one), the box itself is the landing.
 */
export const probeMorphTarget = (): MeasuredCard | null => (
    measureCard(activeGridRoot()?.querySelector(`[${MORPH_TARGET_ATTR}]`) ?? null, true)
);

/**
 * The card at the middle of the page under `root`: the page's landing place while it still shows
 * a picture (the stand-in of a page whose cards have not come; the artist's picture, where it is
 * marked as a landing place), else the card nearest the middle of the window, which is the one
 * the grid is centred on.
 */
export const centredCardOf = (root: ParentNode): MeasuredCard | null => {
    const landing = measureCard(root.querySelector(`[${MORPH_TARGET_ATTR}]`));
    if (landing) {
        return landing;
    }
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    let nearest: HTMLElement | null = null;
    let nearestDistSq = Infinity;
    for (const el of root.querySelectorAll<HTMLElement>(`[${GRID_CARD_ITEM_ID_ATTR}]`)) {
        const rect = rectOfElement(el);
        if (!rect) {
            continue;
        }
        const distSq = (rect.x + rect.width / 2 - cx) ** 2 + (rect.y + rect.height / 2 - cy) ** 2;
        if (distSq < nearestDistSq) {
            nearestDistSq = distSq;
            nearest = el;
        }
    }
    return measureCard(nearest);
};

/**
 * The card a flight back starts from: the one at the middle of the active page. A handover of
 * that page's stand-in that is under way is ended first, which changes the page.
 */
export const probeCentredCard = (): MeasuredCard | null => {
    // A stand-in that is turning over into the centred card: measured in mid-turn, either is a sliver.
    settleStandInHandover();
    const root = activeGridRoot();
    return root ? centredCardOf(root) : null;
};

/**
 * The card a source key stands for, as it is drawn now; null when the card is not on the page,
 * or is drawn too small to fly to (COLLECTION_MORPH_MIN_RECT_WIDTH).
 */
export const measureSourceCard = (sourceKey: string | null): MeasuredCard | null => {
    const card = findMorphCard(sourceKey);
    if (!card || card.getBoundingClientRect().width < COLLECTION_MORPH_MIN_RECT_WIDTH) {
        return null;
    }
    return measureCard(card);
};

// Resolves the clicked card straight off its DOM: the rectangles are exact and the
// picture is the same <img> the user was looking at — no second network fetch.
export const captureClickedCard = (card: HTMLElement): CollectionMorphCapture | null => {
    if (card.getBoundingClientRect().width < COLLECTION_MORPH_MIN_RECT_WIDTH) {
        return null;
    }
    const measured = measureCard(card);
    if (!measured) {
        return null;
    }
    const sourceKey = card.dataset.grid3dIndex !== undefined
        ? `grid3d:${card.dataset.grid3dIndex}`
        : card.dataset.foliaGridItemId !== undefined
            ? `item:${card.dataset.foliaGridItemId}`
            : card.dataset.foliaMorphSource !== undefined
                ? `source:${card.dataset.foliaMorphSource}`
                : card.dataset.foliaLatticeTile !== undefined
                    ? `${LATTICE_KEY}${card.dataset.foliaLatticeTile}`
                    : null;
    return { ...cardOf(measured), sourceKey };
};

/**
 * 記錄「使用者點了哪張卡片」。返回解除安裝函式，所以它掛在 React effect 裡，而不是模組載入時
 * 就註冊一個永遠不撤銷的 document 監聽（那種寫法在每次 HMR 都會多留一個）。
 *
 * 監聽必須是 capture 階段：payload 裡的導航快照要反映**點選之前**的狀態，而 React 的
 * onClick 會在這個監聽之後才更新導航 store。卡片點選只是居中/播放時導航簽名不變，overlay
 * 的觀察視窗會把這份採集丟掉，所以這裡不需要額外判斷意圖。
 */
export const attachMorphCapture = (handler: MorphCaptureHandler): (() => void) => {
    if (typeof document === 'undefined') {
        return () => {};
    }
    const onClick = (event: MouseEvent) => {
        const target = event.target;
        if (!(target instanceof Element)) {
            return;
        }
        const card = target.closest<HTMLElement>(`[${GRID3D_CARD_INDEX_ATTR}], [${GRID_CARD_ITEM_ID_ATTR}], [${MORPH_SOURCE_ATTR}]`);
        if (!card) {
            return;
        }
        // 歌手頁的頭像與簡介卡不是可搬運的卡片：簡介彈窗不改變導航，頭像有自己的落點。
        if (card.closest(`[${ARTIST_INTRO_ATTR}]`)) {
            return;
        }
        const capture = captureClickedCard(card);
        if (!capture) {
            return;
        }
        handler(capture);
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
};
