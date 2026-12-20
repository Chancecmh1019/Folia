// src/components/wall/wallPanMotion.ts
// 牆面平移的運動引數與滾輪輸入的判別，Lattice 佇列牆與 bravais 牆共用一份（useWallPointerPan 讀它）。
// - 拖動鬆手的慣性：framer `inertia`（指數衰減，時間常數 WALL_PAN_INERTIA.timeConstant）。
// - 滑鼠滾輪：一格一格的離散大步長，累加進「待走的位移」，相機每幀按同一類指數曲線追上去（時間常數更短，一格在
//   約 0.25s 內基本走完）；連續滾動時位移疊加，速度與剩餘距離成正比，所以不會越積越慢。
// - 觸控板：自帶連續的小增量與系統慣性，每個增量照舊當幀直接寫進相機（再平滑一次只會發飄、拖後）。

/** 拖動鬆手後的慣性（framer `inertia`）。速度上限、投射係數與時間常數。 */
export const WALL_PAN_INERTIA = {
    /** 松手速度（px/s）低于它不滑行。 */
    minSpeed: 40,
    maxSpeed: 4000,
    power: 0.3,
    timeConstant: 280,
    restDelta: 0.5,
    /** 最後一次移動距鬆手超過這麼久（ms）算停住了再鬆手，不滑行。 */
    staleReleaseMs: 80,
} as const;

/** 滑鼠滾輪的平滑與判別引數。 */
export const WALL_WHEEL_SMOOTHING = {
    /** 追目標的指數時間常數（ms）：每過一個時間常數剩餘位移縮到 1/e；一格 100px 約 240ms 走完 95%。 */
    timeConstantMs: 80,
    /** 剩餘位移（px）小於它就直接落到目標並停下。 */
    restDistancePx: 0.5,
    /** 單幀時長上限（ms）：標籤頁切回來等長間隔不讓相機一幀跳完。 */
    maxFrameMs: 50,
    /** deltaMode = 1（按行）時一行的畫素數。 */
    lineHeightPx: 16,
    /**
     * 畫素模式下單軸增量不小於它才可能是滾輪的一格。Chromium 一格約 100px（Windows / macOS 非連續滾輪）、
     * 約 53px（Linux）；觸控板每個事件多是個位數到幾十畫素。
     */
    minNotchPx: 50,
    /** 兩個滾輪事件間隔超過它（ms）算新的一次手勢，重新判別。觸控板（含系統慣性）事件間隔約一幀。 */
    gestureGapMs: 120,
} as const;

export type WallWheelSource = 'wheel' | 'trackpad';

type WheelSample = Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY' | 'timeStamp'>;

/**
 * 滾輪來源的判別器（每面牆一個，帶一次手勢的記憶）：
 * 1. deltaMode 為行 / 頁：滑鼠滾輪（Firefox 等按行報告的滾輪）。
 * 2. 畫素模式下兩軸同時有增量，或單軸增量小於 minNotchPx：觸控板（滾輪的一格只沿一個軸，且步長大）。
 * 3. 同一次手勢（相鄰事件間隔不超過 gestureGapMs）裡一旦出現過觸控板式的事件，整次手勢都按觸控板算：
 *    觸控板快速一劃、系統慣性的峰值也會有單軸大增量，不能半路改成平滑。
 * 4. 其餘（單軸、步長不小於 minNotchPx）：滑鼠滾輪。
 * 高解析度滾輪（無級滾輪、Windows 上每格小於 120 單位）報的是小增量，按觸控板直接跟手，本身就是細分的。
 */
export const createWallWheelClassifier = () => {
    let lastTime = Number.NEGATIVE_INFINITY;
    let gesture: WallWheelSource | null = null;
    return (event: WheelSample): WallWheelSource => {
        const sameGesture = event.timeStamp - lastTime <= WALL_WHEEL_SMOOTHING.gestureGapMs;
        lastTime = event.timeStamp;
        if (!sameGesture) gesture = null;
        if (event.deltaMode !== 0) {
            gesture = 'wheel';
            return gesture;
        }
        const x = Math.abs(event.deltaX);
        const y = Math.abs(event.deltaY);
        const singleAxis = (x === 0) !== (y === 0);
        if (!singleAxis || Math.max(x, y) < WALL_WHEEL_SMOOTHING.minNotchPx || gesture === 'trackpad') {
            gesture = 'trackpad';
            return gesture;
        }
        gesture = 'wheel';
        return gesture;
    };
};

/** 把一次滾輪事件換成相機要走的螢幕位移（px）：按行 / 頁換算；Shift + 豎向滾輪改走橫向。 */
export const wallWheelDelta = (event: Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY' | 'shiftKey'>, viewportHeight: number) => {
    const unit = event.deltaMode === 1 ? WALL_WHEEL_SMOOTHING.lineHeightPx : event.deltaMode === 2 ? viewportHeight : 1;
    const horizontalFromShift = event.shiftKey && !event.deltaX;
    return {
        dx: (horizontalFromShift ? event.deltaY : event.deltaX) * unit,
        dy: (horizontalFromShift ? 0 : event.deltaY) * unit,
    };
};

/**
 * 平滑滾輪的一幀：剩餘位移 pending 經過 dtMs 後這一幀該走多少（指數趨近，剩餘不到 restDistancePx 時一次走完）。
 * 返回這一幀的位移與之後的剩餘；剩餘為 0 時動畫結束。
 */
export const stepWallWheel = (pending: { x: number; y: number }, dtMs: number) => {
    const dt = Math.min(Math.max(dtMs, 0), WALL_WHEEL_SMOOTHING.maxFrameMs);
    const factor = 1 - Math.exp(-dt / WALL_WHEEL_SMOOTHING.timeConstantMs);
    let step = { x: pending.x * factor, y: pending.y * factor };
    const after = { x: pending.x - step.x, y: pending.y - step.y };
    if (Math.hypot(after.x, after.y) < WALL_WHEEL_SMOOTHING.restDistancePx) {
        step = { ...pending };
        return { step, pending: { x: 0, y: 0 } };
    }
    return { step, pending: after };
};
