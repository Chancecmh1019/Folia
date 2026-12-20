import { memo, useEffect, useRef } from 'react';
import { spectrum } from '../../../../stores/motionSignals';

// src/components/app/lattice/radio/RadioSpectrum.tsx
// 電臺牆左上角發射點外面的一圈圓形頻譜：一圈徑向短條，長短跟著播放器分析器的頻譜（motionSignals.spectrum，
// 播放迴圈每幀寫）。只畫在一塊 canvas 上，不進 React state；播放時自己跑 requestAnimationFrame，
// 暫停後短條縮回去、縮完就停；降低動態效果時只畫一圈靜止的短刻度。低頻在下半圈（上半圈伸出畫面外）。

const BAR_COUNT = 36;
/** 短條內端所在的圓（相對畫布邊長）。 */
const INNER_RADIUS = 0.17;
/** 靜止時的短條長度與最長時多出來的長度（相對畫布邊長）。 */
const REST_LENGTH = 0.02;
const REACH = 0.25;
/** 每幀向目標靠攏的比例：起得快、落得慢一點，不至於閃。 */
const RISE = 0.45;
const FALL = 0.12;
/** 畫布的畫素比上限：都是細線，再高只是多傳畫素（3 倍屏上畫布是 2 倍時的 2.25 倍大）。 */
const MAX_PIXEL_RATIO = 2;

/** 第 i 根短條讀的頻譜位置（0 = 低頻，1 = 高頻）：左右對稱，低頻在正下方，高頻在正上方。 */
const barFrequency = (index: number) => {
    return Math.abs(1 - (index / BAR_COUNT) * 2);
};

const readTargets = (targets: Float32Array, playing: boolean) => {
    const data = spectrum.get();
    if (!playing || data.length === 0) {
        targets.fill(0);
        return;
    }
    // 跳過最低的幾個 bin（直流和次聲），只用到頻譜的前 45%：再往上幾乎總是空的。
    const low = 4;
    const high = Math.max(low + 1, Math.floor(data.length * 0.45));
    for (let index = 0; index < BAR_COUNT; index += 1) {
        // 低頻佔得多一些（接近對數刻度）。
        const position = barFrequency(index) ** 1.6;
        const bin = Math.min(high - 1, low + Math.floor(position * (high - low)));
        const value = (data[bin] + data[Math.min(high - 1, bin + 1)]) / 510;
        // 壓一下中間值，安靜處更稀疏，不至於一圈都頂滿。
        targets[index] = value ** 1.7;
    }
};

function RadioSpectrum({ playing, reducedMotion }: { playing: boolean; reducedMotion: boolean }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // 跨過播放 / 暫停的切換留著：暫停時從當時的長度縮回去，而不是一下子歸零。
    const levelsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;
        const levels = levelsRef.current;
        const targets = new Float32Array(BAR_COUNT);
        let size = 0;
        let ratio = 1;
        let ink = '';
        let frame = 0;
        let raf = 0;

        const measure = () => {
            const box = canvas.getBoundingClientRect();
            ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
            size = Math.min(box.width, box.height);
            canvas.width = Math.max(1, Math.round(box.width * ratio));
            canvas.height = Math.max(1, Math.round(box.height * ratio));
            // 顏色來自主題（RadioWall.css 給畫布的 color）：尺寸變時、以及播放中每隔一陣重讀一次。
            ink = getComputedStyle(canvas).color;
        };

        const draw = () => {
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
            if (size === 0) return;
            const center = size / 2;
            const inner = size * INNER_RADIUS;
            context.strokeStyle = ink;
            context.lineCap = 'round';
            context.lineWidth = Math.max(1.5, size * 0.008);
            for (let index = 0; index < BAR_COUNT; index += 1) {
                const level = levels[index];
                const angle = (index / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
                const length = size * (REST_LENGTH + REACH * level);
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);
                context.globalAlpha = 0.35 + 0.55 * level;
                context.beginPath();
                context.moveTo(center + cos * inner, center + sin * inner);
                context.lineTo(center + cos * (inner + length), center + sin * (inner + length));
                context.stroke();
            }
            context.globalAlpha = 1;
        };

        const tick = () => {
            raf = 0;
            frame += 1;
            if (frame % 120 === 0) ink = getComputedStyle(canvas).color;
            readTargets(targets, playing);
            let moving = false;
            for (let index = 0; index < BAR_COUNT; index += 1) {
                const delta = targets[index] - levels[index];
                levels[index] += delta * (delta > 0 ? RISE : FALL);
                if (Math.abs(delta) > 0.002) moving = true;
            }
            // 短條都沒動（分析器沒有資料：音訊跨域、還沒接上）時不重畫同一幀：每畫一次畫布都要整塊重新交給合成器。
            if (moving || frame % 120 === 0) draw();
            // 暫停後縮回靜止長度就停，不空轉。
            if (playing || moving) raf = requestAnimationFrame(tick);
        };

        measure();
        const observer = new ResizeObserver(() => {
            measure();
            draw();
        });
        observer.observe(canvas);
        if (reducedMotion) draw();
        else raf = requestAnimationFrame(tick);
        return () => {
            if (raf) cancelAnimationFrame(raf);
            observer.disconnect();
        };
    }, [playing, reducedMotion]);

    return <canvas ref={canvasRef} className="lattice-radio-spectrum" />;
}

export default memo(RadioSpectrum);
