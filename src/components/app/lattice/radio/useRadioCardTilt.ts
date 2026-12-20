import { useMotionValue, useSpring } from 'framer-motion';
import type { PointerEvent } from 'react';

// src/components/app/lattice/radio/useRadioCardTilt.ts
// 電臺牆卡片的傾斜按壓（Metro 的 tilt）：指標在卡上時，卡朝指標所在的那一點往裡壓一點——那一點下沉、對邊翹起，
// 整張略微縮小；按下時壓得更深。只寫 motion value（經彈簧平滑），不進 React state；觸屏不傾斜。
// 指標在卡上的控制元件（按鈕、進度條）上時卡保持原樣不動：按下時卡一變形，小按鈕就從指標底下挪開，鬆開時點不中，
// 拖進度條時卡也會跟著晃。

const SPRING = { stiffness: 320, damping: 26, mass: 0.6 };

export type RadioCardTiltOptions = {
    /** 最大傾角（度）。 */
    maxDeg: number;
    /** 懸停時的縮放與按下時的縮放。 */
    hoverScale: number;
    pressScale: number;
    disabled: boolean;
};

export function useRadioCardTilt({ maxDeg, hoverScale, pressScale, disabled }: RadioCardTiltOptions) {
    const rotateXTarget = useMotionValue(0);
    const rotateYTarget = useMotionValue(0);
    const scaleTarget = useMotionValue(1);
    const rotateX = useSpring(rotateXTarget, SPRING);
    const rotateY = useSpring(rotateYTarget, SPRING);
    const scale = useSpring(scaleTarget, SPRING);

    const reset = () => {
        rotateXTarget.set(0);
        rotateYTarget.set(0);
        scaleTarget.set(1);
    };

    // 指標在卡上的位置換成 -1..1：右邊（nx > 0）往裡壓是 rotateY 為正，下邊（ny > 0）往裡壓是 rotateX 為負。
    const tiltTo = (event: PointerEvent<HTMLElement>, pressed: boolean) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return;
        const nx = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1));
        // 按下只再壓深一點：壓太深時卡的邊緣會縮出指標底下，按在邊上的那一下就落空了。
        const depth = pressed ? 1.25 : 1;
        rotateYTarget.set(nx * maxDeg * depth);
        rotateXTarget.set(-ny * maxDeg * depth);
        scaleTarget.set(pressed ? pressScale : hoverScale);
    };

    const skip = (event: PointerEvent<HTMLElement>) => disabled
        || event.pointerType === 'touch'
        || (event.target instanceof Element && event.target.closest('button, input, [role="slider"]') !== null);

    return {
        style: { rotateX, rotateY, scale },
        handlers: {
            onPointerMove: (event: PointerEvent<HTMLElement>) => {
                if (skip(event)) return;
                tiltTo(event, event.buttons !== 0);
            },
            onPointerDown: (event: PointerEvent<HTMLElement>) => {
                if (skip(event)) return;
                tiltTo(event, true);
            },
            onPointerUp: (event: PointerEvent<HTMLElement>) => {
                if (skip(event)) return;
                tiltTo(event, false);
            },
            onPointerLeave: reset,
            onPointerCancel: reset,
        },
    };
}
