import type { Point } from './canvasLayout';

// src/components/app/scratchpad/scratchpadTilt.ts
// 展開整頁那張傾斜的紙（設計稿 F：整張紙向右下轉，設計稿 6°、實裝 4°）上，螢幕座標與紙上某個元素自己的座標之間的換算。
// 紙整個轉了 deg 度、元素本身不再另轉時，元素外接框（getBoundingClientRect）的中心正是它自己的中心轉過去的位置，
// 所以只要這個元素的外接框和它自己的寬高（offsetWidth / offsetHeight）就能換算，不用管紙繞哪一點轉、裡面滾了多少。
// 不傾斜（deg 為 0）時就是減去外接框的左上角。

/**
 * 展開整頁那張紙轉幾度（使用者 2026-11-06 從設計稿的 6° 改小）。紙怎麼轉（ScratchpadSheet）與指標怎麼換算（三頁的畫布、總覽）
 * 都讀這一個：兩邊對不上時，越往下（內容越長、離外接框中心越遠）框選越偏——播放佇列一千多首時偏出幾百畫素。
 */
export const SCRATCHPAD_TILT_DEG = 4;

/** 繞原點轉 deg 度（螢幕座標系：y 朝下，正的角度順時針）。 */
export const rotatePoint = (point: Point, deg: number): Point => {
    if (deg === 0) return point;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
};

/** 換算要用到的那一點：元素的外接框與它自己的寬高。 */
export type TiltBox = Pick<HTMLElement, 'getBoundingClientRect' | 'offsetWidth' | 'offsetHeight'>;

/** 螢幕上的一點落在元素自己座標裡的哪兒（左上角是 0, 0）。 */
export const clientToLocal = (element: TiltBox, client: Point, deg: number): Point => {
    const rect = element.getBoundingClientRect();
    if (deg === 0) return { x: client.x - rect.left, y: client.y - rect.top };
    const turned = rotatePoint({ x: client.x - (rect.left + rect.width / 2), y: client.y - (rect.top + rect.height / 2) }, -deg);
    return { x: turned.x + element.offsetWidth / 2, y: turned.y + element.offsetHeight / 2 };
};

/** 元素自己座標裡的一點在螢幕上的哪兒。 */
export const localToClient = (element: TiltBox, local: Point, deg: number): Point => {
    const rect = element.getBoundingClientRect();
    if (deg === 0) return { x: local.x + rect.left, y: local.y + rect.top };
    const turned = rotatePoint({ x: local.x - element.offsetWidth / 2, y: local.y - element.offsetHeight / 2 }, deg);
    return { x: turned.x + rect.left + rect.width / 2, y: turned.y + rect.top + rect.height / 2 };
};
