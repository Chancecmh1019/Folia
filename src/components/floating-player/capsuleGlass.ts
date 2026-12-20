import type { CSSProperties } from 'react';
import { panelEdgeColor } from '../panelTab/shell/panelTheme';

// src/components/floating-player/capsuleGlass.ts
// 進度條膠囊周圍那幾樣浮在歌詞上的東西共用的一層玻璃：換按鈕的浮層、上方的浮動命令、
// 「放到進度條上？」提議條。底色和模糊照展開的進度條膠囊（FloatingPlayerControls 的 glassBgExpanded），
// 邊沿是播放頁面板那條 1px 線，投影同一檔；膠囊自己保留原來的描邊。
// 形狀（膠囊還是圓角塊）各自定，這裡只管表面。

/** 表面的底色和模糊，和展開的進度條膠囊同一檔。 */
export const capsuleGlassClass = (isDaylight: boolean) => (
    `backdrop-blur-xl ${isDaylight ? 'bg-white/60' : 'bg-black/40'}`
);

/** 投影和邊沿：邊沿畫在陰影裡，和播放頁面板一樣不佔佈局。文字跟歌曲主題色。 */
export const capsuleGlassStyle = (isDaylight: boolean): CSSProperties => ({
    boxShadow: `0 25px 50px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px ${panelEdgeColor(isDaylight)}`,
    color: 'var(--text-primary)',
});
