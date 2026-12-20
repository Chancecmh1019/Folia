import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/studio/lyricStyle.geometry.ts
// lyricStyle.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 歌詞樣式那張圖的預覽內部，座標系是 VIS_PLAYGROUND_GEOMETRY.preview。
 *
 * 外框（頂欄、預覽、右欄、行）直接用歌詞樣式視窗那張表：設定直達開啟的就是那個視窗，
 * 教程裡的樣子和按下按鈕之後看到的得是同一個東西。
 */
export const LYRIC_STYLE_GEOMETRY = {
    /** 一般樣式的歌詞：居中的幾行。 */
    lyrics: { left: 0.14, right: 0.14, top: 0.24, height: 0.40 },
    /** 通用底部副字幕：大多數樣式共用的那一條。莫奈等自己排版的樣式沒有它。 */
    subtitle: { left: 0.18, right: 0.18, bottom: 0.08, height: 0.12 },
    /** 莫奈：左邊一列歌詞，下面一段歌曲描述。 */
    monetRail: { left: 0.06, top: 0.12, width: 0.46, height: 0.50 },
    monetDescription: { left: 0.06, bottom: 0.10, width: 0.46, height: 0.16 },
    /** 莫奈：右邊的肖像，頂上一顆拖拽調整按鈕，底下一條音訊圖案。 */
    monetPortrait: { right: 0.07, top: 0.12, width: 0.34, bottom: 0.26 },
    monetHanger: { right: 0.21, top: 0.06, width: 0.06, square: true },
    monetAudio: { right: 0.07, bottom: 0.08, width: 0.34, height: 0.12 },
} satisfies Record<string, PonderRelativeRect>;
