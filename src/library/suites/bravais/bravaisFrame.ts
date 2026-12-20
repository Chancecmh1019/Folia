import { SEAM_EDGE_MARGIN, getSeamGeometry, getSeamGeometryY, getSeamSplitOffsets, nearestSeamBoundaryX, type SeamAxis } from '../../../components/wall/seamPlan';
import { cameraFromViewCenter, getViewLineX, type WallView, type WallViewCenter } from '../../../components/wall/wallView';
import { BRAVAIS_METRICS } from './bravaisConstants';

// src/library/suites/bravais/bravaisFrame.ts
// 每一幀要寫到 DOM 上的幾何（純計算）：牆的左右兩半各自的 transform、縫的螢幕位置與寬度、縫內容的透明度、
// 邊緣標籤在不在、在哪一側。縫開在塊邊界上，沒有磁貼跨過它，所以牆按錨點分成左右兩個世界層，各自平移讓出
// 半個開口（加半個 GAP），不需要裁剪。stage 在相機移動、縫開合時呼叫它，只寫 transform / 尺寸，不經過 React。
// 資訊條橫向時錨點是塊行邊界的世界 y（anchorY）：牆分上下兩半（仍叫 left / right，left 是上半），各自上下讓開，縫是
// 一道橫跨視口的橫條；邊緣標籤仍在左右側邊（橫條貼著上下邊收起時標籤在左邊）。海報總是豎的，傾斜只跟著豎的縫。
// 傾斜（tiltDeg）不分頁面：首頁、集合頁與海報都是同一段旋轉，轉多少由 bravaisTilt 按縫裡的內容定。

export type BravaisFrameInput = {
    center: WallViewCenter;
    view: WallView;
    /** 縫錨點的世界 x；沒有層時為 null（牆合攏，沒有縫）。 */
    anchorX: number | null;
    /** 橫向的縫的錨點（塊行邊界的世界 y）；與 anchorX 至多一個不是 null。 */
    anchorY?: number | null;
    /** 此刻（動畫中）的目標開口寬度，螢幕 px。 */
    openWidth: number;
    /** 縫裡此刻渲染的那套內容的排版寬度（翻轉不重排：不跟目標寬度走）。 */
    contentWidth: number;
    /** 摺疊等級（hidden）：標籤換成懸浮按鈕，常駐。 */
    hidden: boolean;
    /**
     * 歌手海報：仍是牆上裂開的開口（與資訊條同一層），只是貼著視口邊也不收窄（邊距為 0），相機把它帶到最左邊
     * （planPosterOpening）。
     */
    poster?: boolean;
    /** 整層（兩半牆與縫）此刻的傾斜角（度；各種頁面轉多少見 BRAVAIS_TILT_DEG）。 */
    tiltDeg?: number;
    /**
     * 兩半牆沿紙自己的豎向多挪的一段（螢幕 px，轉之前的座標；縫不跟著挪）：傾斜著換錨點時支點瞬間換了位置，牆會順著紙的
     * 豎向跳一截，這一段把它墊回去、再補間到 0（reanchorLift、useBravaisSeam）。平常是 0。
     */
    liftY?: number;
};

export type BravaisFrame = {
    left: { x: number; y: number };
    right: { x: number; y: number };
    scale: number;
    /** 縫的方向：'x' 豎的（x 是中線的螢幕 x），'y' 橫的（y 是中線的螢幕 y）；width 都是開口（橫條是高度）。 */
    seam: { axis: SeamAxis; x: number; y: number; width: number; visible: boolean };
    /** 縫內容的透明度：開口比排版寬度窄時隨之淡出。 */
    contentOpacity: number;
    /** 邊緣標籤：自動出屏收起（collapsed）或手動摺疊（hidden）時出現。 */
    tab: { visible: boolean; side: 'left' | 'right' };
    /** 兩個世界層與縫共同的傾斜（螢幕座標裡繞 pivot 轉）；deg 為 0 時不轉。 */
    tilt: { deg: number; pivotX: number; pivotY: number };
};

/** 內容透明度：原型的 (開口 / 排版寬度 − .35) / .65，開到三成五以下就看不見。 */
const contentOpacityFor = (width: number, contentWidth: number) => (
    Math.max(0, Math.min(1, (width / Math.max(contentWidth, 1) - 0.35) / 0.65))
);

export const computeBravaisFrame = ({ center, view, anchorX, anchorY = null, openWidth, contentWidth, hidden, poster = false, tiltDeg = 0, liftY = 0 }: BravaisFrameInput): BravaisFrame => {
    const camera = cameraFromViewCenter(center, view);
    if (anchorX === null && anchorY !== null) {
        const geometry = getSeamGeometryY({ anchorY, cameraY: center.y, openWidth, view });
        const offsets = getSeamSplitOffsets(geometry.width, view.scale, BRAVAIS_METRICS);
        return {
            left: { x: camera.x, y: camera.y + offsets.left },
            right: { x: camera.x, y: camera.y + offsets.right },
            scale: view.scale,
            seam: { axis: 'y', x: view.width / 2, y: geometry.screenY, width: geometry.width, visible: geometry.width >= 1 },
            contentOpacity: contentOpacityFor(geometry.width, Math.max(contentWidth, 1)),
            tab: { visible: hidden || geometry.collapsed, side: 'left' },
            tilt: { deg: 0, pivotX: 0, pivotY: 0 },
        };
    }
    if (anchorX === null) {
        return {
            left: { x: camera.x, y: camera.y },
            right: { x: camera.x, y: camera.y },
            scale: view.scale,
            seam: { axis: 'x', x: view.width / 2, y: view.height / 2, width: 0, visible: false },
            contentOpacity: 0,
            tab: { visible: false, side: 'left' },
            tilt: { deg: 0, pivotX: 0, pivotY: 0 },
        };
    }
    const geometry = getSeamGeometry({ anchorX, cameraX: center.x, openWidth, view, edge: seamEdgeFor(poster) });
    const offsets = getSeamSplitOffsets(geometry.width, view.scale, BRAVAIS_METRICS);
    const layoutWidth = Math.max(contentWidth, 1);
    return {
        left: { x: camera.x + offsets.left, y: camera.y + liftY },
        right: { x: camera.x + offsets.right, y: camera.y + liftY },
        scale: view.scale,
        seam: { axis: 'x', x: geometry.screenX, y: view.height / 2, width: geometry.width, visible: geometry.width >= 1 },
        // 原型：(開口 / 排版寬度 − .35) / .65，開到三成五以下就看不見。
        contentOpacity: contentOpacityFor(geometry.width, layoutWidth),
        tab: { visible: hidden || geometry.collapsed, side: geometry.side },
        // 傾斜繞縫的右緣、視口半高轉：兩半牆與縫一起轉，是同一張紙。
        tilt: { deg: tiltDeg, pivotX: geometry.screenX + geometry.width / 2, pivotY: view.height / 2 },
    };
};

/**
 * 空牆說明（BravaisWallHint）佔的橫向區間（螢幕 px）：縫兩側較寬的那一邊，一樣寬時取右邊；縫不在屏上（沒有層、
 * 合攏、摺疊）時是整個視口。縫隨牆移動、開合，這個區間每幀跟著變（useBravaisFrame 寫到說明的 left / width 上）。
 */
export const wallHintSpan = (frame: BravaisFrame, viewWidth: number): { left: number; width: number } => {
    if (!frame.seam.visible || frame.seam.axis !== 'x') return { left: 0, width: viewWidth };
    const seamLeft = Math.min(viewWidth, Math.max(0, frame.seam.x - frame.seam.width / 2));
    const seamRight = Math.min(viewWidth, Math.max(0, frame.seam.x + frame.seam.width / 2));
    const rightRoom = viewWidth - seamRight;
    return rightRoom >= seamLeft ? { left: seamRight, width: rightRoom } : { left: 0, width: seamLeft };
};

/** 空牆說明佔的縱向區間：橫向的縫上下較高的那一邊（一樣高時取下邊）；豎的縫或縫不在屏上時是整個視口高。 */
export const wallHintRowSpan = (frame: BravaisFrame, viewHeight: number): { top: number; height: number } => {
    if (!frame.seam.visible || frame.seam.axis !== 'y') return { top: 0, height: viewHeight };
    const seamTop = Math.min(viewHeight, Math.max(0, frame.seam.y - frame.seam.width / 2));
    const seamBottom = Math.min(viewHeight, Math.max(0, frame.seam.y + frame.seam.width / 2));
    const below = viewHeight - seamBottom;
    return below >= seamTop ? { top: seamBottom, height: below } : { top: 0, height: seamTop };
};

/** 縫貼著視口邊時從多遠開始收窄：海報貼邊不收（它就該佔滿左邊），其餘沿用牆的邊距。 */
export const seamEdgeFor = (poster: boolean) => (poster ? 0 : SEAM_EDGE_MARGIN);

/**
 * 歌手海報的相機：裂開的那條塊邊界（錨點）放到螢幕上 width / 2 的位置，縫的左緣正好貼著視口左邊，左半面牆整個
 * 推出畫面，右半面從縫的右緣（加半個 GAP）開始。preferX 給出時沿用那條塊邊界（從點中的磁貼旁裂開，相機把它帶過去），
 * 否則取此刻落在那個位置附近的塊邊界。
 */
export const planPosterOpening = ({ center, view, width, preferX }: {
    center: WallViewCenter;
    view: WallView;
    width: number;
    preferX?: number;
}): { anchorX: number; center: WallViewCenter } => {
    const offset = (width / 2 - getViewLineX(view)) / view.scale;
    const anchorX = preferX ?? nearestSeamBoundaryX(center.x + offset, BRAVAIS_METRICS);
    return { anchorX, center: { x: anchorX - offset, y: center.y } };
};

const SAFE_MARGIN_PX = 14;

/**
 * 海報跟著整層傾斜時，它的四個角會轉出螢幕（左上的麵包屑、左下的按鈕被切掉）。海報內容按這個比例縮小、貼著縫的
 * 右緣、上下挪 offsetY，讓四個角都落在螢幕裡（留 SAFE_MARGIN_PX）。算的是海報落定的樣子（縫的左緣貼著視口左邊、
 * 繞右緣半高轉），與此刻的平移無關，所以拖動時不會忽大忽小；傾斜補間時隨角度一起變。不傾斜時是 1 / 0。
 */
export const posterSafeArea = ({ width, height, deg }: { width: number; height: number; deg: number }) => {
    if (Math.abs(deg) < 0.01 || width <= 0 || height <= 0) return { scale: 1, offsetY: 0 };
    const radians = deg * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const half = height / 2;
    // 縮放 scale、上緣在 t 時，四個角相對轉軸（縫右緣、半高）的位置：rx ∈ {−scale·width, 0}，ry ∈ {t − half, t + scale·height − half}。
    // 螢幕上 x = width + rx·cos − ry·sin，y = half + rx·sin + ry·cos，都是 t 的一次式：每個角給 t 一個上下界。
    const rangeFor = (scale: number) => {
        let low = -Infinity;
        let high = Infinity;
        const bound = (coefficient: number, constant: number, min: number, max: number) => {
            // min ≤ constant + coefficient·t ≤ max
            if (Math.abs(coefficient) < 1e-9) {
                if (constant < min || constant > max) low = Infinity;
                return;
            }
            const a = (min - constant) / coefficient;
            const b = (max - constant) / coefficient;
            low = Math.max(low, Math.min(a, b));
            high = Math.min(high, Math.max(a, b));
        };
        for (const rx of [-scale * width, 0]) {
            for (const extra of [0, scale * height]) {
                // ry = t + extra − half
                const base = extra - half;
                bound(-sin, width + rx * cos - base * sin, SAFE_MARGIN_PX, Infinity);
                bound(cos, half + rx * sin + base * cos, SAFE_MARGIN_PX, height - SAFE_MARGIN_PX);
            }
        }
        return { low, high };
    };
    let lo = 0.5;
    let hi = 1;
    if (rangeFor(1).low <= rangeFor(1).high) lo = 1;
    else {
        for (let step = 0; step < 24; step += 1) {
            const mid = (lo + hi) / 2;
            const range = rangeFor(mid);
            if (range.low <= range.high) lo = mid; else hi = mid;
        }
    }
    const range = rangeFor(lo);
    const centred = (1 - lo) * height / 2;
    const offsetY = Number.isFinite(range.low) ? Math.min(Math.max(centred, range.low), range.high) : centred;
    return { scale: lo, offsetY };
};

/** 螢幕上的一點繞支點轉 deg 度（與 CSS 的 rotate 同向：y 軸朝下，正 = 順時針）；傾斜的各處換算共用這一個。 */
export const rotateAround = (x: number, y: number, pivot: { pivotX: number; pivotY: number }, deg: number) => {
    const radians = (deg * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const dx = x - pivot.pivotX;
    const dy = y - pivot.pivotY;
    return { x: pivot.pivotX + dx * cos - dy * sin, y: pivot.pivotY + dx * sin + dy * cos };
};

/**
 * 傾斜著把縫的錨點換到 nextAnchorX（相機不動）時，兩半牆要墊的那一段（螢幕 px，computeBravaisFrame 的 liftY）。支點跟著縫，
 * 錨點一換支點橫著挪了 Δ，整面牆隨之平移 (I − R)·(Δ, 0)：順著紙的豎向是 −Δ·sin，垂直於它只有 Δ·(1 − cos)（4° 時是 Δ 的
 * 0.24%，不管）。墊上 Δ·sin 牆就留在原地，再由呼叫方補間到 0（牆順著紙滑過去，不是跳過去）。沒傾斜、沒有豎的縫時是 0。
 */
export const reanchorLift = (input: BravaisFrameInput, nextAnchorX: number | null): number => {
    const before = tiltPivotX(input);
    const after = tiltPivotX({ ...input, anchorX: nextAnchorX });
    return before === null || after === null ? 0 : liftForPivotShift(after - before, input.tiltDeg ?? 0);
};

/** 傾斜的支點此刻在螢幕上的 x（縫的右緣）；沒傾斜、沒有豎的縫時是 null。 */
export const tiltPivotX = (input: BravaisFrameInput): number | null => {
    if (Math.abs(input.tiltDeg ?? 0) < 0.001 || input.anchorX === null || (input.anchorY ?? null) !== null) return null;
    return computeBravaisFrame(input).tilt.pivotX;
};

/** 支點橫著挪了 shift（螢幕 px）時兩半牆要墊的那一段（見 reanchorLift）。 */
export const liftForPivotShift = (shift: number, deg: number) => shift * Math.sin((deg * Math.PI) / 180);

/**
 * 傾斜的縫（不是海報）離視口左右邊要多留的距離（螢幕 px）：縫繞右緣、視口半高轉過去之後，上端往一邊、下端往另一邊各橫移
 * 約 高度 / 2 × |sin|；排開口（useBravaisSeam 的 planOpening）與讓位（bravaisTiltReveal）時把它加在 SEAM_EDGE_MARGIN 上，
 * 縫落定時麵包屑與底下的按鈕不橫著出屏。拖動不受它限制（縫照舊貼著邊才收窄）。
 */
export const tiltEdgeRoom = (viewHeight: number, deg: number) => (
    Math.abs(deg) < 0.001 ? 0 : (viewHeight / 2) * Math.abs(Math.sin((deg * Math.PI) / 180))
);

/**
 * 排一道 openWidth 寬的縫時離視口左右邊留多少：平常的邊距，傾斜著再加 tiltEdgeRoom。視口窄到放不下「開口 + 兩邊都多留」
 * 時不多留（多留只會把縫擠到一邊、另一邊反被邊距擠窄），回到平常的邊距。
 */
export const seamPlanEdge = ({ view, openWidth, tiltDeg, edge }: { view: { width: number; height: number }; openWidth: number; tiltDeg: number; edge: number }) => {
    const room = tiltEdgeRoom(view.height, tiltDeg);
    return view.width >= openWidth + 2 * (edge + room) ? edge + room : edge;
};

/**
 * 傾斜的縫（資訊條、書脊、首頁窄縫；海報另有 posterSafeArea）裡，內容上下各要縮排多少（螢幕 px）：縫繞右緣、視口半高轉過去
 * 之後，內容那一列的四個角仍落在視口的上下緣之內（左下的按鈕不被切掉）。只管上下；左右靠排開口時多留的 tiltEdgeRoom。
 * 隨角度連續變化（0° 時是 0），只跟內容的排版寬度、視口高度與角度有關，拖動時不變。
 */
export const seamTiltInsets = ({ width, height, deg }: { width: number; height: number; deg: number }) => {
    if (Math.abs(deg) < 0.001 || width <= 0 || height <= 0) return { top: 0, bottom: 0 };
    const radians = (deg * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const half = height / 2;
    // 內容的角相對轉軸（縫右緣、半高）：rx ∈ {−width, 0}，轉過去後螢幕 y = half + rx·sin + ry·cos。
    // 上緣 ry = top − half 要 ≥ 0，取 rx·sin 最小的那個角；下緣 ry = half − bottom 要 ≤ height，取最大的那個。
    const lift = Math.min(0, -width * sin);
    const drop = Math.max(0, -width * sin);
    return {
        top: Math.max(0, half - (half + lift) / cos),
        bottom: Math.max(0, half - (half - drop) / cos),
    };
};

/**
 * 傾斜時視口在「沒傾斜的螢幕座標」裡的外接框，相對 [0, 寬] × [0, 高] 各邊挪了多少（px，往外為正、往裡為負）：視口四個角
 * 按傾斜反轉回去（u = R⁻¹(s − pivot) + pivot）。支點跟著縫在螢幕上走——縫被拖到視口外很遠時，反轉回去的視口整塊平移開
 * （偏移隨支點離視口的距離增長），一邊往外、對邊往裡；裁剪要跟著挪，不然渲染的那片牆全在螢幕外。
 */
export const getTiltReach = (view: { width: number; height: number }, tilt: BravaisFrame['tilt']) => {
    if (Math.abs(tilt.deg) < 0.001) return { left: 0, right: 0, top: 0, bottom: 0 };
    const corners = [[0, 0], [view.width, 0], [0, view.height], [view.width, view.height]].map(([x, y]) => (
        rotateAround(x, y, tilt, -tilt.deg)
    ));
    const xs = corners.map(corner => corner.x);
    const ys = corners.map(corner => corner.y);
    return {
        left: -Math.min(...xs),
        right: Math.max(...xs) - view.width,
        top: -Math.min(...ys),
        bottom: Math.max(...ys) - view.height,
    };
};

/** 世界層的 transform 前面加上繞螢幕點的傾斜（世界層的 transform-origin 是 0 0，與螢幕原點重合）。 */
export const withTilt = (transform: string, tilt: BravaisFrame['tilt']) => (
    Math.abs(tilt.deg) < 0.001
        ? transform
        : `translate(${tilt.pivotX}px, ${tilt.pivotY}px) rotate(${tilt.deg}deg) translate(${-tilt.pivotX}px, ${-tilt.pivotY}px) ${transform}`
);

/**
 * 縫的兩層 transform：外面的軌道（.bravais-seam-track）只平移、自己成合成層，縫本身只在傾斜落定後帶一段 2D 旋轉。
 * 合成層被合成器整塊轉過去時，裡面的字是先按沒轉的樣子光柵化、再當圖片旋轉重取樣的，會發糊；旋轉寫在不成層的縫上，
 * 字就帶著旋轉直接畫進軌道那一層（清楚）。代價是旋轉角變化時要重畫縫，所以傾斜補間期間（tiltSettled 為 false）
 * 仍整塊交給合成器轉，落定後才換過來。落定時軌道的平移取整到裝置畫素：沒轉的合成層停在半畫素上同樣會糊。
 * 兩種寫法在螢幕上是同一個幾何：繞 p 轉再平移 x0 = 先平移 x0、再在縫自己的座標裡繞 p − x0 轉。轉軸在縫自己的座標裡
 * 是縫的右緣（寬度）、視口半高，拖動時不變，縫的 transform 也就不變、不重畫；取整丟掉的那不到半個裝置畫素不補回來
 * （補回來轉軸就跟著拖動逐幀變了），縫相對兩半牆最多差這麼一點。
 */
export const seamTransforms = (frame: BravaisFrame, { tiltSettled, devicePixelRatio }: { tiltSettled: boolean; devicePixelRatio: number }) => {
    const { seam, tilt } = frame;
    if (seam.axis === 'y') return { track: `translate3d(0, ${seam.y - seam.width / 2}px, 0)`, seam: '' };
    const left = seam.x - seam.width / 2;
    if (Math.abs(tilt.deg) < 0.001) return { track: `translate3d(${left}px, 0, 0)`, seam: '' };
    if (!tiltSettled) return { track: withTilt(`translate3d(${left}px, 0, 0)`, tilt), seam: '' };
    const ratio = devicePixelRatio > 0 ? devicePixelRatio : 1;
    const round = (value: number) => Math.round(value * 100) / 100;
    const pivotX = round(tilt.pivotX - left);
    const pivotY = round(tilt.pivotY);
    return {
        track: `translate3d(${Math.round(left * ratio) / ratio}px, 0, 0)`,
        seam: `translate(${pivotX}px, ${pivotY}px) rotate(${tilt.deg}deg) translate(${-pivotX}px, ${-pivotY}px)`,
    };
};
