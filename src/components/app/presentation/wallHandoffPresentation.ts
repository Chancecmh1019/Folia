import type { WallHandoffSession } from '../../../stores/useWallHandoffStore';

// src/components/app/presentation/wallHandoffPresentation.ts
// 翻牌交接（資料庫牆 ↔ Lattice，useWallHandoffStore）期間 App 的兩個掛載點與 visualizer 怎麼擺（純計算）：
// - 進 Lattice：首頁層留著、保持完全顯示（不跑自己的 0.25s 淡出），Lattice 疊在上面落下來；會話結束時首頁層才解除安裝。
// - 回資料庫牆：Lattice 留到翻牌放完（waiting / flipping），首頁層不跑自己的淡入（下面的牆要在 Lattice 變透明之前畫實）。
// - visualizer：進 Lattice 時窗關上之前一直墊著（closing；淡入淡出交叉時整段都墊著），回資料庫牆時首頁牆一報「有窗」就裝上，
//   趕在窗開啟之前。實色檔（沒有窗）不碰它，照舊由遮擋規則決定。
// 兩邊的層在交接期間都不接指標（交接由動畫決定，翻完才交給接手的那一面）。

export type WallHandoffPresentation = {
    /** 首頁層因為交接留著（進 Lattice）。 */
    keepsHome: boolean;
    /** Lattice 因為交接留著（回資料庫牆，翻牌放完之前）。 */
    keepsLattice: boolean;
    /** 交接期間：兩層的整層淡入淡出關掉（首頁層 opacity 直接到位，Lattice 解除安裝時不淡出）、都不接指標。 */
    active: boolean;
    /** 交接要求 visualizer 掛著（窗還開著 / 馬上要開）。 */
    keepsVisualizer: boolean;
    /** 降低動態效果的淡入淡出交叉：Lattice 掛上時從 0 淡入（進），或淡到 0 再解除安裝（出）。 */
    latticeOpacity: { initial: number | false; animate: number } | null;
    /** 淡入淡出交叉的時長（秒）。 */
    fadeSeconds: number;
};

export const resolveWallHandoffPresentation = (session: WallHandoffSession | null): WallHandoffPresentation => {
    if (!session) {
        return { keepsHome: false, keepsLattice: false, active: false, keepsVisualizer: false, latticeOpacity: null, fadeSeconds: 0 };
    }
    const toLattice = session.direction === 'to-lattice';
    const fade = session.mode === 'fade';
    const keepsVisualizer = session.seeThrough === true && (
        toLattice ? session.phase === 'closing' || fade : true
    );
    let latticeOpacity: WallHandoffPresentation['latticeOpacity'] = null;
    if (fade) {
        // 進：掛上時透明，等 Lattice 量好（closing 結束）才淡入；出：首頁牆畫好（waiting 結束）才淡出。
        latticeOpacity = toLattice
            ? { initial: 0, animate: session.phase === 'closing' ? 0 : 1 }
            : { initial: false, animate: session.phase === 'waiting' ? 1 : 0 };
    }
    return {
        keepsHome: toLattice,
        keepsLattice: !toLattice && (session.phase === 'waiting' || session.phase === 'flipping'),
        active: true,
        keepsVisualizer,
        latticeOpacity,
        fadeSeconds: session.timing.fadeMs / 1000,
    };
};
