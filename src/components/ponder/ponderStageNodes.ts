// src/components/ponder/ponderStageNodes.ts
// 教程層各子層把自己的 DOM 節點登記到這裡，時間線直接對著這些節點寫屬性。
//
// 走一個可變的登記表而不是一層層傳 ref，是因為時間線要按 step.id / 錨點名去找演員，
// 而演員分散在骨架層、字幕層、游標層裡；這張表是它們之間唯一的接觸面。

export type PonderSurfaceStateNode = { node: HTMLElement; replaces: boolean | string };

export type PonderStageNodes = {
    /** 游標本體，時間線對它寫 x/y。 */
    cursor: HTMLElement | null;
    /** 按下時擴散的那個圈。 */
    cursorRing: HTMLElement | null;
    /** 字幕：一個 caption 步驟一個節點，預渲染在 opacity 0。 */
    captions: Map<string, HTMLElement>;
    /** 按鍵膠片：一個 keypress 步驟一個節點。 */
    keyChips: Map<string, HTMLElement>;
    /** 骨架框本身，按錨點名索引。startsHidden 的框由 reveal 步驟對著它寫 opacity。 */
    boxes: Map<string, HTMLElement>;
    /** 骨架框的高亮填充，按錨點名索引。 */
    highlights: Map<string, HTMLElement>;
    /** 聚焦框：畫面上唯一的那個描邊框，時間線對它寫位置、大小、圓角和透明度。 */
    frame: HTMLElement | null;
    /** 聚焦框上的名字標籤，按錨點名索引；框走到哪個錨點，就亮哪一個。 */
    frameTags: Map<string, HTMLElement>;
    /**
     * synthetic surface 的操作結果層，先按錨點名、再按 state 名索引。
     * replaces 決定時間線揭開它的時候要不要把上一層淡出，見 PonderSurfaceStateLayer。
     */
    surfaceStates: Map<string, Map<string, PonderSurfaceStateNode>>;
    /** 時間線上當前這一章的填充，時間線每幀寫它的 scaleX。 */
    progressFill: HTMLElement | null;
    /** 當前這一章的關鍵幀點，按序號索引；走過的靠 data-done 屬性標記。 */
    ticks: (HTMLElement | null)[];
};

export const createPonderStageNodes = (): PonderStageNodes => ({
    cursor: null,
    cursorRing: null,
    captions: new Map(),
    keyChips: new Map(),
    boxes: new Map(),
    highlights: new Map(),
    frame: null,
    frameTags: new Map(),
    surfaceStates: new Map(),
    progressFill: null,
    ticks: [],
});
