import { animate } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import {
    BRAVAIS_SEAM_TWEEN_S,
    BRAVAIS_TILT_EASE,
    BRAVAIS_TILT_IN_DELAY_S,
    BRAVAIS_TILT_IN_S,
    BRAVAIS_TILT_OUT_S,
} from './bravaisConstants';
import type { BravaisFrameState } from './useBravaisFrame';

// src/library/suites/bravais/useBravaisTilt.ts
// 整層傾斜到給定的角度（首頁、集合頁與歌手 / 專輯海報共用；轉多少由 bravaisTilt 的 resolveBravaisTiltDeg 按縫裡的內容定）：
// 兩半牆與縫是同一張紙，一起繞縫的右緣、視口半高轉——海報仍是牆上裂開的那一列，不是蓋在牆上的一層。角度換了（換層、
// 換等級、開合面板與表單、過濾、摺疊）就補間過去，回到 0 就是回正。
// 傾斜只是兩個世界層與縫的 transform 前面多一段旋轉（bravaisFrame 的 withTilt），每幀寫幀狀態再 renderFrame，不經過 React。
// 節奏：張開時裂縫先走一小段再開始轉，轉得比開口與相機慢一點、兩頭都平，三者差不多一起落定（不是一下子甩過去）；
// 回正短一些，跟著縫合上走。
// 傾斜著拖動、滾動沿著紙自己的方向走（滾輪往下，整張紙順著傾斜的豎向走），縫這一列不會被拖到一邊。
// 裁剪按反轉回去的視口算（useBravaisCamera 的 getVisibleWorldBounds / bravaisFrame 的 getTiltReach）：支點跟著縫走，
// 縫拖遠了視口會整塊偏開，光靠 BRAVAIS_OVERSCAN 的多渲染範圍兜不住。轉的途中可見範圍跟著變，快到已裁剪範圍的邊緣時補裁剪（checkCull）。
// 降低動態效果（lattice）時不傾斜（目標角度是 0），已經轉著的直接回正。

export const useBravaisTilt = ({
    frameRef,
    renderFrame,
    checkCull,
    deg,
    seamFollowsTilt,
    quickOut = false,
    reducedMotion,
}: {
    frameRef: MutableRefObject<BravaisFrameState>;
    renderFrame: () => void;
    checkCull: (force?: boolean) => void;
    /** 整層該轉到的角度（度；0 = 回正）。 */
    deg: number;
    /** 縫裡此刻畫著的是會跟著整層傾斜的內容（資訊條、書脊、首頁窄縫）：內容隨角度縮排（useBravaisFrame）。 */
    seamFollowsTilt: boolean;
    /** 回正要趕上縫合上（翻牌交接：縫一合上就量磁貼的位置，那時牆得已經回正）：回正的時長換成開口補間的時長。 */
    quickOut?: boolean;
    reducedMotion: boolean;
}) => {
    // 內容縮排跟著畫著的內容走：與內容換上來同一次提交裡寫（先於繪製）。
    useLayoutEffect(() => {
        frameRef.current.seamFollowsTilt = seamFollowsTilt;
        renderFrame();
    }, [frameRef, renderFrame, seamFollowsTilt]);
    const animationRef = useRef<{ stop: () => void } | null>(null);
    useEffect(() => {
        const to = deg;
        const from = frameRef.current.tiltDeg;
        animationRef.current?.stop();
        animationRef.current = null;
        frameRef.current.tiltTargetDeg = to;
        // 補間中縫整塊交給合成器轉，落定後旋轉才畫進軌道那一層（字清楚，見 bravaisFrame 的 seamTransforms）。
        const settle = () => {
            frameRef.current.tiltSettled = true;
            renderFrame();
        };
        if (Math.abs(to - from) < 0.01) {
            if (!frameRef.current.tiltSettled) settle();
            return;
        }
        if (reducedMotion) {
            frameRef.current.tiltDeg = to;
            frameRef.current.tiltSettled = true;
            renderFrame();
            checkCull(true);
            return;
        }
        const turningIn = Math.abs(to) > Math.abs(from);
        frameRef.current.tiltSettled = false;
        animationRef.current = animate(from, to, {
            duration: turningIn ? BRAVAIS_TILT_IN_S : quickOut ? BRAVAIS_SEAM_TWEEN_S : BRAVAIS_TILT_OUT_S,
            delay: turningIn ? BRAVAIS_TILT_IN_DELAY_S : 0,
            ease: [...BRAVAIS_TILT_EASE],
            onUpdate: value => {
                frameRef.current.tiltDeg = value;
                renderFrame();
                // 轉的途中可見範圍跟著變（支點在遠處時視口整塊掃過去）：快到已裁剪範圍的邊緣時補一次裁剪，不等落定。
                checkCull();
            },
            onComplete: () => {
                animationRef.current = null;
                settle();
                checkCull(true);
            },
        });
    }, [checkCull, deg, frameRef, quickOut, reducedMotion, renderFrame]);
    useEffect(() => () => animationRef.current?.stop(), []);
};
