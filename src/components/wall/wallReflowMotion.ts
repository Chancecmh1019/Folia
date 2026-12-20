import { calcGeneratorDuration, spring } from 'framer-motion';

// src/components/wall/wallReflowMotion.ts
// 塊內讓位（點開一張卡、6×6 就地展開，塊裡其餘磁貼換位）的運動引數，Lattice 與 bravais 共用一份。
// Lattice 的海報是 framer 元素，x / y / 寬高直接走這條彈簧；bravais 的磁貼外框走 CSS 過渡（只有聚焦塊的 12 張帶），
// 所以把同一條彈簧的歸一化進度曲線取樣成 CSS `linear()` 緩動，時長取 framer 把整塊寬度的位移走到靜止的時刻。
// 彈簧是線性系統：位移多大，進度曲線都同一條，只是 framer 收尾（差 ≤0.5、速度 ≤2/s 時跳到終點）的時刻隨位移略有先後
// ——塊內任何位移都不超過塊寬，所以在這個時長內兩邊每一幀的位置相同（差在半個世界單位以內）。

/**
 * 讓位彈簧（mass 1）：Lattice 海報的 x / y / 寬高都走它，展開的那張與讓位的那些同參、同時起步、不錯開，收回同參。
 * 阻尼比 34 / (2·√300) ≈ 0.98，幾乎臨界阻尼：從靜止起步時單調趨近目標，不過沖、不回彈。
 */
export const WALL_REFLOW_SPRING = { type: 'spring', stiffness: 300, damping: 34 } as const;

/** 展開卡上控制元件行的出現（Lattice 的 `.lattice-poster-controls`）：卡片起步後 140ms 起、240ms 內從下方 12px 淡入。 */
export const WALL_REFLOW_CONTROLS_REVEAL = { delayMs: 140, durationMs: 240, risePx: 12 } as const;

/** 取樣 linear() 緩動的間隔（毫秒）：4ms 時折線與彈簧的差在 816 單位（塊內常見的最大位移）上不到半個單位。 */
const CURVE_STEP_MS = 4;

const reflowGenerator = (distance: number) => spring({
    stiffness: WALL_REFLOW_SPRING.stiffness,
    damping: WALL_REFLOW_SPRING.damping,
    keyframes: [0, distance],
});

/** framer 用這條彈簧把位移 distance（世界單位）走到靜止的毫秒數——與 Lattice 上這段動畫收尾的時刻相同。 */
export const wallReflowSettleMs = (distance: number) => calcGeneratorDuration(reflowGenerator(Math.max(Math.abs(distance), 1)), 1);

/** 一條按彈簧取樣的讓位曲線：時長、CSS `linear()` 緩動，以及按同一組點插值的 JS 緩動（逐幀推算位置時用，與 CSS 逐點一致）。 */
export type WallReflowCurve = {
    durationMs: number;
    css: string;
    ease: (progress: number) => number;
};

/**
 * 以位移 distance 走到靜止的時長為準，把彈簧的歸一化進度均勻取樣成折線（首點 0、末點 1）。給 CSS 過渡用：
 * `transition: <prop> ${durationMs}ms ${css}`；JS 側按 `ease` 推算同一條過渡此刻的進度。
 */
export const createWallReflowCurve = (distance: number): WallReflowCurve => {
    const span = Math.max(Math.abs(distance), 1);
    const durationMs = wallReflowSettleMs(span);
    const generator = reflowGenerator(span);
    const count = Math.max(Math.round(durationMs / CURVE_STEP_MS), 2) + 1;
    const points = Array.from({ length: count }, (_, index) => {
        if (index === count - 1) return 1;
        return Math.round((generator.next((durationMs * index) / (count - 1)).value / span) * 1e5) / 1e5;
    });
    const ease = (progress: number) => {
        if (progress <= 0) return points[0]!;
        if (progress >= 1) return 1;
        const position = progress * (count - 1);
        const index = Math.floor(position);
        const from = points[index]!;
        return from + (points[index + 1]! - from) * (position - index);
    };
    return { durationMs, css: `linear(${points.join(', ')})`, ease };
};
