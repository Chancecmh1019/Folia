import type { RevealRect } from '../../../components/wall/revealRect';
import { getViewLineX, type WallViewCenter } from '../../../components/wall/wallView';
import { computeBravaisFrame, rotateAround, seamEdgeFor, seamPlanEdge, type BravaisFrameInput } from './bravaisFrame';

// src/library/suites/bravais/bravaisTiltReveal.ts
// 整層傾斜著時（歌手頁 / 專輯頁的海報，以及 BRAVAIS_TILT_DEG 裡給了角度的首頁、集合頁）鍵盤焦點與聚焦卡的相機讓位。
// 普通的 resolveRevealCenter 按沒傾斜的螢幕算，而傾斜時整層繞縫的右緣轉；海報本身也是牆上的一道縫（跟著相機走，貼著視口
// 左邊，往右挪就被擠窄）。這裡按真正畫出來的樣子（computeBravaisFrame 的兩半牆偏移與傾斜）量磁貼在螢幕上的外接框，求讓它
// 完整可見的最小相機移動；能讓縫保持整條張開時優先那樣（往回走時縫重新張開），放不下才擠窄它——和拖動時一樣。

type TiltedRevealInput = {
    rect: RevealRect;
    /** 此刻的幀輸入（含檢視中心、錨點、開口、傾斜）；只換 center 重算。 */
    frame: BravaisFrameInput;
    /** 縫張開後的寬度（螢幕 px；開口補間中按張開後的算）。 */
    seamWidth: number;
    /** 磁貼四周留的螢幕邊距。 */
    pad: number;
    /** 磁貼底邊要高過的距離（播放條安全區）。 */
    bottomInset: number;
};

type Box = { left: number; right: number; top: number; bottom: number };

const ITERATIONS = 8;
const TOLERANCE_PX = 0.5;

/** 世界矩形按此刻的幀畫到螢幕上（含兩半牆的讓位與傾斜）後的外接框。 */
export const tiltedScreenBox = (rect: RevealRect, frame: BravaisFrameInput): Box => {
    const drawn = computeBravaisFrame(frame);
    const half = frame.anchorX !== null && rect.x + rect.width / 2 < frame.anchorX ? drawn.left : drawn.right;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [x, y] of [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y + rect.height]]) {
        const corner = rotateAround(x * drawn.scale + half.x, y * drawn.scale + half.y, drawn.tilt, drawn.tilt.deg);
        xs.push(corner.x);
        ys.push(corner.y);
    }
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

/** 外接框要挪多少（螢幕 px）才落進 [low, high]；比區間還大時居中。 */
const shiftInto = (start: number, end: number, low: number, high: number) => {
    if (end - start > high - low) return (low + high) / 2 - (start + end) / 2;
    if (start < low) return low - start;
    if (end > high) return high - end;
    return 0;
};

/**
 * 從 center 出發，按畫出來的外接框反覆修正：橫向相機移動在螢幕上是純橫移（傾斜的支點跟著縫一起走），縱向移動沿傾斜後的
 * 豎直方向走、順帶一點橫移，下一輪再補；縫被擠窄時支點也會動，所以迭代到不用再挪為止。lockX 時只上下挪。
 */
const solve = (input: TiltedRevealInput, center: WallViewCenter, lockX: boolean) => {
    const { rect, frame, pad, bottomInset } = input;
    const view = frame.view;
    const cos = Math.cos(((frame.tiltDeg ?? 0) * Math.PI) / 180);
    let current = center;
    let fits = false;
    for (let step = 0; step < ITERATIONS; step += 1) {
        const box = tiltedScreenBox(rect, { ...frame, center: current });
        const neededX = shiftInto(box.left, box.right, pad, view.width - pad);
        const shiftX = lockX ? 0 : neededX;
        const shiftY = shiftInto(box.top, box.bottom, pad, view.height - bottomInset);
        fits = Math.abs(neededX) < TOLERANCE_PX && Math.abs(shiftY) < TOLERANCE_PX;
        if (Math.abs(shiftX) < TOLERANCE_PX && Math.abs(shiftY) < TOLERANCE_PX) break;
        current = {
            x: current.x - shiftX / view.scale,
            y: current.y - shiftY / (view.scale * Math.max(cos, 0.1)),
        };
    }
    return { center: current, fits };
};

/**
 * 整層傾斜著時讓 rect 完整可見的檢視中心，從 frame.center 出發挪得最少；已經可見時原樣返回。要把磁貼放到螢幕中間（定位）
 * 時，呼叫方把 frame.center 換成沒傾斜時算出的居中位置，這裡再按傾斜後的樣子修正。
 */
export const resolveTiltedRevealCenter = (input: TiltedRevealInput): WallViewCenter => {
    const { frame, seamWidth } = input;
    const free = solve(input, frame.center, false).center;
    if (frame.anchorX === null) return free;
    // 縫整條張開的相機範圍（海報貼著視口邊不收窄，邊距 0；其餘的縫留 SEAM_EDGE_MARGIN，傾斜著再多留一段，轉過去的
    // 上端 / 下端不橫著出屏，與排開口時一樣）：能在這裡看全磁貼就停在這裡。
    const view = frame.view;
    const lineX = getViewLineX(view);
    const need = seamWidth / 2 + seamPlanEdge({ view, openWidth: seamWidth, tiltDeg: frame.poster ? 0 : frame.tiltDeg ?? 0, edge: seamEdgeFor(Boolean(frame.poster)) });
    const openLow = frame.anchorX - (view.width - need - lineX) / view.scale;
    const openHigh = frame.anchorX + (lineX - need) / view.scale;
    const openX = Math.min(openHigh, Math.max(openLow, free.x));
    if (Math.abs(openX - free.x) < TOLERANCE_PX / view.scale) return free;
    const open = solve(input, { x: openX, y: free.y }, true);
    return open.fits ? open.center : free;
};
