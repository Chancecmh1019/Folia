import { BLOCK_COLS } from '../../../components/wall/blockTemplates';
import { getPitch } from '../../../components/wall/layout';
import { createWallReflowCurve } from '../../../components/wall/wallReflowMotion';
import { BRAVAIS_METRICS } from './bravaisConstants';

// src/library/suites/bravais/bravaisReflowMotion.ts
// 聚焦卡塊內讓位的緩動與時長：和 Lattice 展開海報同一條彈簧（components/wall/wallReflowMotion，2026-10-08 起；之前是
// 帶回彈的 cubic-bezier(0.2, 0.9, 0.25, 1.08)、500ms），不過沖；時長取彈簧把整塊寬度的位移走到靜止的時刻。
// 2026-10-09 起讓位不再是外框上的 CSS 過渡，由 useBravaisReflowDriver 按這條緩動逐幀寫外框與透光底板（同一幀，
// 不會錯開）。

/** 讓位曲線：Lattice 的讓位彈簧，以一整塊的寬度（塊內任何位移都不超過它）為準取樣。 */
const REFLOW_CURVE = createWallReflowCurve(BLOCK_COLS * getPitch(BRAVAIS_METRICS) - BRAVAIS_METRICS.gap);
/** 聚焦卡塊內讓位的時長（毫秒）。 */
export const BRAVAIS_REFLOW_MS = REFLOW_CURVE.durationMs;
/** 讓位的緩動（歸一化進度 → 歸一化位移，單調、不過沖）。 */
export const bravaisReflowEase = REFLOW_CURVE.ease;
