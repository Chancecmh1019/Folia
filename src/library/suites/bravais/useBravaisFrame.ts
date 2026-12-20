import { useCallback, useRef, type RefObject } from 'react';
import { formatWorldTransform, type WallView, type WallViewCenter } from '../../../components/wall/wallView';
import { computeBravaisFrame, posterSafeArea, seamTiltInsets, seamTransforms, wallHintRowSpan, wallHintSpan, withTilt } from './bravaisFrame';

// src/library/suites/bravais/useBravaisFrame.ts
// stage 每幀要寫的那幾樣（相機、縫的錨點與動畫中的開口、縫內容的排版寬度、是否摺疊）放在一個可變的 ref 裡，
// 相機與縫的動畫只改它再調 renderFrame：直接寫兩個世界層的 transform、縫的位置與寬度、縫內容的透明度、
// 邊緣標籤的顯隱與側別、空牆說明的區間，不經過 React（frontend-runtime-guardrails：拖動、補間期間沒有逐幀 setState）。
// 橫向的縫（anchorY）寫的是縫的 translateY 與高度，另記橫條是否張開落定（data-bravais-seam-settled，落定時不裁內容）
// 與它在視口的上半還是下半（data-bravais-seam-half，選單往另一邊彈）。
// 整層傾斜著時（幀裡此刻的角度不是 0，豎的縫）縫上掛 data-bravais-seam-tilted：縫上下多出一截出血、蓋住轉過去之後露出來
// 的角（bravais.css）——回正途中也留著，轉到 0 才撤，紙條兩頭不露楔形。縫裡畫著資訊條 / 書脊 / 首頁窄縫時
// （seamFollowsTilt），內容上下再縮排到轉過去之後仍在視口裡（seamTiltInsets，寫成 --bravais-seam-tilt-top / -bottom）：
// 跟著此刻的角度走、取整到畫素，轉過去 / 回正時內容順著收放，不在起止處跳一下；面板、表單、搜尋框不縮排（它們落定時
// 不傾斜，回正那一小段不值得讓列表逐幀重排）。海報有自己常駐的出血與安全區（bravaisPoster.css、posterSafeArea）。

export type BravaisFrameState = {
    view: WallView | null;
    center: WallViewCenter;
    anchorX: number | null;
    /** 橫向的縫的錨點（塊行邊界的世界 y）；與 anchorX 至多一個不是 null（useBravaisSeam 的 setAnchor）。 */
    anchorY: number | null;
    openWidth: number;
    /** 開口正在補間去的寬度（不補間時等於 openWidth）：開口張開途中給聚焦卡的相機讓位按張開後的縫算。 */
    targetOpenWidth: number;
    contentWidth: number;
    hidden: boolean;
    /** 歌手海報：開口貼著視口邊也不收窄（bravaisFrame 的 poster）。 */
    poster: boolean;
    /** 整層此刻的傾斜角（度；補間中逐幀變）。 */
    tiltDeg: number;
    /** 傾斜正在補間去的角度（不補間時等於 tiltDeg）：聚焦卡的相機讓位按轉到位之後的樣子算（useBravaisFocus）。 */
    tiltTargetDeg: number;
    /** 縫裡此刻畫著的是會跟著整層傾斜的內容（資訊條、書脊、首頁窄縫；不是面板、表單、搜尋框、海報）：內容隨角度縮排。 */
    seamFollowsTilt: boolean;
    /** 傾斜沒在補間：縫的旋轉畫進軌道那一層（字清楚），補間中整塊交給合成器轉（bravaisFrame 的 seamTransforms）。 */
    tiltSettled: boolean;
    /** 傾斜著換錨點時兩半牆墊的那一段（螢幕 px，補間到 0；bravaisFrame 的 liftY / reanchorLift）。 */
    tiltLiftY: number;
};

export type BravaisFrameRefs = {
    left: RefObject<HTMLDivElement | null>;
    right: RefObject<HTMLDivElement | null>;
    seam: RefObject<HTMLDivElement | null>;
    /** 縫外面的軌道（BravaisSeam）：縫的平移寫在它上面，它自己成合成層。 */
    seamTrack: RefObject<HTMLDivElement | null>;
    seamContent: RefObject<HTMLDivElement | null>;
    tab: RefObject<HTMLButtonElement | null>;
    /** 空牆說明（BravaisWallHint）：只在它顯示著時寫（data-bravais-wall-hint="shown"）。 */
    hint: RefObject<HTMLDivElement | null>;
};

export const useBravaisFrame = (refs: BravaisFrameRefs) => {
    const stateRef = useRef<BravaisFrameState>({
        view: null,
        center: { x: 0, y: 0 },
        anchorX: null,
        anchorY: null,
        openWidth: 0,
        targetOpenWidth: 0,
        contentWidth: 0,
        hidden: false,
        poster: false,
        tiltDeg: 0,
        tiltTargetDeg: 0,
        seamFollowsTilt: false,
        tiltSettled: true,
        tiltLiftY: 0,
    });
    /** 上一次寫給軌道與縫的 transform（連同寫給的節點）：只在變了時寫（讀回的 style.transform 會被瀏覽器規範化，不能拿來比）。 */
    const writtenRef = useRef<{ trackNode: HTMLElement | null; track: string; seamNode: HTMLElement | null; seam: string; insetsNode: HTMLElement | null; insets: string }>({
        trackNode: null, track: '', seamNode: null, seam: '', insetsNode: null, insets: '',
    });

    const renderFrame = useCallback(() => {
        const state = stateRef.current;
        if (!state.view) return;
        const frame = computeBravaisFrame({
            center: state.center,
            view: state.view,
            anchorX: state.anchorX,
            anchorY: state.anchorY,
            openWidth: state.openWidth,
            contentWidth: state.contentWidth,
            hidden: state.hidden,
            poster: state.poster,
            tiltDeg: state.tiltDeg,
            liftY: state.tiltLiftY,
        });
        const { left, right, seam, seamTrack, seamContent, tab, hint } = refs;
        if (left.current) left.current.style.transform = withTilt(formatWorldTransform(frame.left.x, frame.left.y, frame.scale), frame.tilt);
        if (right.current) right.current.style.transform = withTilt(formatWorldTransform(frame.right.x, frame.right.y, frame.scale), frame.tilt);
        const seamElement = seam.current;
        if (seamElement) {
            // 另一個方向上的尺寸交還給樣式表（豎的縫滿高、橫的滿寬；樣式按縫上的 data-bravais-seam-axis，見 BravaisSeam）。
            if (frame.seam.axis === 'y') {
                seamElement.style.height = `${frame.seam.width}px`;
                if (seamElement.style.width) seamElement.style.width = '';
                // 橫條張開到排版高度（不在開合途中、沒被視口邊擠窄）時不裁內容，選單可以伸出橫條；選單往視口寬的那邊彈。
                const settled = frame.seam.visible && frame.seam.width >= state.contentWidth - 0.5;
                if (settled !== (seamElement.dataset.bravaisSeamSettled !== undefined)) {
                    if (settled) seamElement.dataset.bravaisSeamSettled = '';
                    else delete seamElement.dataset.bravaisSeamSettled;
                }
                const half = frame.seam.y < state.view.height / 2 ? 'top' : 'bottom';
                if (seamElement.dataset.bravaisSeamHalf !== half) seamElement.dataset.bravaisSeamHalf = half;
            } else {
                if (seamElement.dataset.bravaisSeamSettled !== undefined) delete seamElement.dataset.bravaisSeamSettled;
                if (seamElement.style.height) seamElement.style.height = '';
                seamElement.style.width = `${frame.seam.width}px`;
            }
            // 縫與兩半牆同一層：傾斜時一起轉（軌道與縫的 transform-origin 都對準螢幕原點，見 bravais.css）。平移寫在軌道上，
            // 旋轉落定後寫在縫上（seamTransforms）；只在變了時寫，拖動中縫的那段不變就不重畫。
            const transforms = seamTransforms(frame, { tiltSettled: state.tiltSettled, devicePixelRatio: window.devicePixelRatio });
            const written = writtenRef.current;
            const track = seamTrack.current;
            if (track && (written.trackNode !== track || written.track !== transforms.track)) {
                track.style.transform = transforms.track;
                written.trackNode = track;
                written.track = transforms.track;
            }
            if (written.seamNode !== seamElement || written.seam !== transforms.seam) {
                seamElement.style.transform = transforms.seam;
                written.seamNode = seamElement;
                written.seam = transforms.seam;
            }
            const visibility = frame.seam.visible ? 'visible' : 'hidden';
            if (seamElement.style.visibility !== visibility) seamElement.style.visibility = visibility;
            // 傾斜著的豎縫上下多出一截出血（樣式按這個屬性給，海報除外：它的出血常駐）。
            const tilted = frame.seam.axis === 'x' && Math.abs(frame.tilt.deg) >= 0.001;
            if (tilted !== (seamElement.dataset.bravaisSeamTilted !== undefined)) {
                if (tilted) seamElement.dataset.bravaisSeamTilted = '';
                else delete seamElement.dataset.bravaisSeamTilted;
            }
        }
        const contentElement = seamContent.current;
        if (contentElement) {
            contentElement.style.opacity = String(frame.contentOpacity);
            // 海報跟著傾斜時四個角會轉出螢幕：內容縮排安全區（posterSafeArea，按落定的海報寬度算，拖動時不變）。
            const safe = state.poster
                ? posterSafeArea({ width: state.targetOpenWidth, height: state.view.height, deg: frame.tilt.deg })
                : { scale: 1, offsetY: 0 };
            contentElement.style.setProperty('--bravais-poster-safe-scale', safe.scale.toFixed(4));
            contentElement.style.setProperty('--bravais-poster-safe-y', `${safe.offsetY.toFixed(1)}px`);
            // 傾斜的資訊條 / 書脊 / 首頁窄縫：內容上下縮排（按這套內容的排版寬度與此刻的角度算，取整到畫素；拖動時不變，
            // 只在變了時寫——傾斜補間中每變一個畫素寫一次）。
            const insets = state.seamFollowsTilt && frame.seam.axis === 'x'
                ? seamTiltInsets({ width: state.contentWidth, height: state.view.height, deg: frame.tilt.deg })
                : { top: 0, bottom: 0 };
            const insetsKey = `${Math.round(insets.top)}px ${Math.round(insets.bottom)}px`;
            const written = writtenRef.current;
            if (written.insetsNode !== contentElement || written.insets !== insetsKey) {
                contentElement.style.setProperty('--bravais-seam-tilt-top', `${Math.round(insets.top)}px`);
                contentElement.style.setProperty('--bravais-seam-tilt-bottom', `${Math.round(insets.bottom)}px`);
                written.insetsNode = contentElement;
                written.insets = insetsKey;
            }
        }
        const tabElement = tab.current;
        if (tabElement) {
            const display = frame.tab.visible ? '' : 'none';
            if (tabElement.style.display !== display) tabElement.style.display = display;
            if (tabElement.dataset.side !== frame.tab.side) tabElement.dataset.side = frame.tab.side;
        }
        const hintElement = hint.current;
        if (hintElement && hintElement.dataset.bravaisWallHint === 'shown') {
            // 取整到畫素：拖動時文字只在區間真的變寬 / 變窄一畫素時重排。
            const span = wallHintSpan(frame, state.view.width);
            const row = wallHintRowSpan(frame, state.view.height);
            const hintLeft = `${Math.round(span.left)}px`;
            const hintWidth = `${Math.round(span.width)}px`;
            const hintTop = `${Math.round(row.top)}px`;
            const hintHeight = `${Math.round(row.height)}px`;
            if (hintElement.style.left !== hintLeft) hintElement.style.left = hintLeft;
            if (hintElement.style.width !== hintWidth) hintElement.style.width = hintWidth;
            if (hintElement.style.top !== hintTop) hintElement.style.top = hintTop;
            if (hintElement.style.height !== hintHeight) hintElement.style.height = hintHeight;
        }
    }, [refs]);

    return { stateRef, renderFrame };
};
