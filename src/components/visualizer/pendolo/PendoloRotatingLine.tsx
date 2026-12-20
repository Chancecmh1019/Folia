import React from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { resolvePendoloRotatingLineOpacity } from './pendoloTimeline';
import { resolvePendoloLineWave, resolvePendoloLitOpacity } from './pendoloBeatFx';

// src/components/visualizer/pendolo/PendoloRotatingLine.tsx

/** 輪心視角下弧線上的句子轉過這個角度（度）開始淡出，到 PENDOLO_STAND_HIDE_DEG 完全看不見。 */
const PENDOLO_STAND_FADE_DEG = 65;
const PENDOLO_STAND_HIDE_DEG = 75;
const resolvePendoloStandEdgeFade = (angleDeg: number) => Math.max(
    0,
    Math.min(1, (PENDOLO_STAND_HIDE_DEG - Math.abs(angleDeg)) / (PENDOLO_STAND_HIDE_DEG - PENDOLO_STAND_FADE_DEG)),
);

export interface PendoloStandUp {
    /** 句子在平面內要轉的角度（抵掉軌道的轉角，字的橫向朝相機的右手）。 */
    rotationDeg: MotionValue<number>;
    /** 繞底邊立起來的角度（rotateX，度）：-90 垂直於錶盤，按相機俯角少轉一點，字面正對相機。 */
    tiltDeg: number;
}

interface PendoloRotatingLineProps {
    /** The rail's on-screen rotation (deg); mirrored, it is the wheel's rotation negated. */
    wheelRotationDeg: MotionValue<number>;
    /** 歌詞左右映象：句子以右端掛在錨點上，往左排；可見弧的判斷按沒映象時的轉角算。 */
    mirrored?: boolean;
    /** 映象時用 right 定位要知道軌道的寬度（就是視口寬）。 */
    railWidth?: number;
    baseAngleDeg: number;
    baseOpacity: number;
    left: number;
    top: number;
    /** The wheel hub and 智慧動感模式's shockwave lens (usePendoloBeatFx); all 0 leaves the line as is. */
    hubX?: number;
    hubY?: number;
    waveRadius?: MotionValue<number>;
    waveBand?: MotionValue<number>;
    waveStrength?: MotionValue<number>;
    /** Where the lens travels out from, screen CSS px from the hub (set under drum hits; else 0). */
    waveX?: MotionValue<number>;
    waveY?: MotionValue<number>;
    /**
     * 輪心視角：句子繞自己的底邊立起來、正對相機，中點對著自己在弧線上的錨點。沒有時句子平躺在錶盤上，
     * 和原來一樣。
     */
    standUp?: PendoloStandUp;
    fontFamily: string;
    fontWeight: number;
    canSeek: boolean;
    onClick: React.MouseEventHandler<HTMLDivElement>;
    children: React.ReactNode;
}

/** Keeps lyrics hidden outside the unwrapped visible arc while the wheel preserves its full rotation. */
const PendoloRotatingLine: React.FC<PendoloRotatingLineProps> = ({
    wheelRotationDeg,
    mirrored = false,
    railWidth = 0,
    baseAngleDeg,
    baseOpacity,
    left,
    top,
    hubX = 0,
    hubY = 0,
    waveRadius,
    waveBand,
    waveStrength,
    waveX,
    waveY,
    standUp,
    fontFamily,
    fontWeight,
    canSeek,
    onClick,
    children,
}) => {
    // Without the lens values the line keeps its original single-input transform. The rail rotates
    // about the hub, so the line's distance and radial direction in rail space are its real ones.
    // A lens off the hub is in screen space and the rail is rotated, so its origin is turned into
    // rail space by the wheel's rotation first.
    const lensInputs = waveRadius && waveBand && waveStrength
        ? (waveX && waveY ? [waveRadius, waveBand, waveStrength, waveX, waveY, wheelRotationDeg] : [waveRadius, waveBand, waveStrength])
        : null;
    const resolveLens = (values: number[]) => {
        let originX = 0;
        let originY = 0;
        if (values.length > 3 && (values[3] !== 0 || values[4] !== 0)) {
            const turn = (-values[5] * Math.PI) / 180;
            originX = values[3] * Math.cos(turn) - values[4] * Math.sin(turn);
            originY = values[3] * Math.sin(turn) + values[4] * Math.cos(turn);
        }
        return resolvePendoloLineWave(left - hubX - originX, top - hubY - originY, values[0], values[1], values[2]);
    };
    const opacity = useTransform(
        lensInputs ? [wheelRotationDeg, ...lensInputs] : [wheelRotationDeg],
        ([rotationDeg, ...lens]: number[]) => {
            const unmirrored = mirrored ? -rotationDeg : rotationDeg;
            let base = resolvePendoloRotatingLineOpacity(baseAngleDeg, unmirrored, baseOpacity);
            // 立起來時弧線兩端的句子貼近相機平面，透視會把它們放得很大（DOM 沒有近平面裁剪）：轉過一定角度就淡掉
            if (standUp) base *= resolvePendoloStandEdgeFade(baseAngleDeg + unmirrored);
            return lens.length ? resolvePendoloLitOpacity(base, resolveLens(lens).light) : base;
        },
    );
    // 輪心視角下淡到看不見的句子被透視放大、擋在兩側，不能再接點選（不立起來時不碰，和原來一樣）
    const standPointerEvents = useTransform(opacity, value => (value < 0.01 ? 'none' : 'auto'));
    const x = useTransform(lensInputs ?? [wheelRotationDeg], (values: number[]) => (lensInputs ? resolveLens(values).x : 0));
    const y = useTransform(lensInputs ?? [wheelRotationDeg], (values: number[]) => (lensInputs ? resolveLens(values).y : 0));

    return (
        <motion.div
            className={`absolute pointer-events-auto ${canSeek ? 'cursor-pointer' : ''}`}
            style={{
                ...(mirrored ? { right: railWidth - left } : { left }),
                top,
                // 立起來時繞錨點那條線轉（盒子頂邊就是錨點所在的高度），句子才正對刻度針，不往一側偏半行字高
                transformOrigin: `${mirrored ? 'right' : 'left'} ${standUp ? 'top' : 'center'}`,
                x,
                y,
                // 先繞 X 軸立起來（字的上方朝離開錶盤、略向後仰到正對相機），再在平面內轉向相機
                ...(standUp ? { rotate: standUp.rotationDeg, rotateX: standUp.tiltDeg } : null),
                // 總是寫這一項：從輪心視角切回平放時 motion 不會清掉去掉的樣式鍵，留著 none 就點不到了
                pointerEvents: standUp ? standPointerEvents : 'auto',
                opacity,
                fontFamily,
                fontWeight,
            }}
            onClick={onClick}
        >
            {children}
        </motion.div>
    );
};

export default React.memo(PendoloRotatingLine);
