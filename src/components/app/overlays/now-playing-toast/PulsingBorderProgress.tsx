import React, { useLayoutEffect, useRef } from 'react';
import { ShaderMount } from '@paper-design/shaders-react';
import type { PaperShaderElement } from '@paper-design/shaders';
import type { MotionValue } from 'framer-motion';
import { buildProgressBorderUniforms, pulsingBorderProgressFragmentShader } from './pulsingBorderProgressShader';
import { canMountPaperShader } from '../../../../utils/paperShaderContext';
import { updatePaperShaderUniforms } from '../../../../utils/paperShaderUniforms';
// src/components/app/overlays/now-playing-toast/PulsingBorderProgress.tsx

/**
 * 帶進度的發光描邊。原型見 exp/ps-borderPgrs 分支的 dev/probes/pulsingBorderProgress.probe.tsx。
 *
 * 圓環和圓角矩形是同一個著色器：描邊路徑由 width/height/pad/cornerRadius 決定，
 * 正方形畫布 + 預設圓角就是圓環，卡片尺寸 + 指定圓角就是卡片邊框。
 * 進度直接寫 u_progress，不進 React state，也不做 DOM 遮罩。
 */

export interface BorderTuning {
    speed: number;
    thickness: number;
    softness: number;
    intensity: number;
    bloom: number;
    spots: number;
    spotSize: number;
    pulse: number;
    smoke: number;
    /** 端點羽化，佔周長的比例；和描邊寬度同量級時端點是圓頭 */
    fade: number;
    /** 端點高光強度 */
    head: number;
    /** 已完成段常亮底色的不透明度 */
    base: number;
    /** 未完成軌道的不透明度 */
    track: number;
}

export const DEFAULT_BORDER_TUNING: BorderTuning = {
    speed: 1,
    thickness: 0.015,
    softness: 0.7,
    intensity: 0.35,
    bloom: 0.6,
    spots: 3,
    spotSize: 0.35,
    pulse: 0.25,
    smoke: 0.55,
    fade: 0.02,
    head: 0.55,
    base: 0.4,
    track: 0.14,
};

export const DEFAULT_BORDER_COLORS = ['#0dc1fd', '#d915ef', '#ff8a3d'];

interface PulsingBorderProgressProps {
    /** 0-100 */
    progress: MotionValue<number>;
    /** 畫布尺寸（px），含輝光留白 */
    width: number;
    height: number;
    /** 描邊到畫布邊緣的留白（px），給輝光留位置 */
    pad?: number;
    /** 描邊圓角（px），預設取最短邊的一半，即圓 / 膠囊 */
    cornerRadius?: number;
    colors?: string[];
    /** 軌道顏色，淺色宿主上用黑，深色宿主上用白 */
    trackColor?: string;
    /** 已完成段底色，預設跟第一個光斑顏色走 */
    baseColor?: string;
    tuning?: Partial<BorderTuning>;
    /** 畫布相對 CSS 尺寸的最小渲染倍率，預設 2（超取樣換抗鋸齒）；吃不消時降到 1 */
    minPixelRatio?: number;
    maxPixelCount?: number;
    className?: string;
    style?: React.CSSProperties;
}

const clampProgress = (value: number) => Math.min(1, Math.max(0, value / 100));

/** 描邊路徑的周長（px），用來把「進度變化」換算成「端點走了幾個畫素」 */
const strokePerimeter = (width: number, height: number, pad: number, radius: number) => {
    const rx = Math.max(width / 2 - pad - radius, 0);
    const ry = Math.max(height / 2 - pad - radius, 0);
    return Math.max(1, 4 * (rx + ry) + 2 * Math.PI * radius);
};

const PulsingBorderProgress: React.FC<PulsingBorderProgressProps> = ({
    progress,
    width,
    height,
    pad = 24,
    cornerRadius,
    colors = DEFAULT_BORDER_COLORS,
    trackColor = '#ffffff',
    baseColor,
    tuning,
    minPixelRatio,
    maxPixelCount,
    className,
    style,
}) => {
    const elementRef = useRef<PaperShaderElement>(null);
    const latestProgress = useRef(clampProgress(progress.get()));
    const sentProgress = useRef(latestProgress.current);
    const merged = { ...DEFAULT_BORDER_TUNING, ...tuning };

    // 描邊半寬 = min(halfSize) - pad，圓角按它歸一化成著色器要的 0-1
    const strokeHalfSpan = Math.max(1, Math.min(width, height) / 2 - pad);
    const radiusPx = cornerRadius ?? strokeHalfSpan;
    const perimeterPx = strokePerimeter(width, height, pad, radiusPx);

    // 進度只寫 uniform，不進 React。setUniforms 會立刻重繪一幀，而著色器自己還在 rAF 裡畫，
    // 所以攢夠「端點移動半個畫素」再寫，避免動畫期間每幀多畫一整張畫布。
    // 著色器在跑（speed 不為 0）時只寫值、由它自己的 rAF 畫，不再走 setUniforms；停著的著色器沒有幀迴圈，仍立即重繪。
    const animating = merged.speed !== 0;
    useLayoutEffect(() => {
        const threshold = 0.5 / perimeterPx;
        const apply = (value: number) => {
            const next = clampProgress(value);
            latestProgress.current = next;
            const settled = next <= 0 || next >= 1;
            if (!settled && Math.abs(next - sentProgress.current) < threshold) return;
            sentProgress.current = next;
            const mount = elementRef.current?.paperShaderMount;
            if (mount) updatePaperShaderUniforms(mount, { u_progress: next }, animating);
        };
        sentProgress.current = clampProgress(progress.get());
        apply(progress.get());
        return progress.on('change', apply);
    }, [progress, perimeterPx, animating]);

    const uniforms = buildProgressBorderUniforms({
        colors,
        colorBack: '#00000000',
        colorTrack: trackColor,
        trackOpacity: merged.track,
        colorBase: baseColor ?? colors[0],
        baseOpacity: merged.base,
        roundness: Math.min(1, Math.max(0, radiusPx / strokeHalfSpan)),
        thickness: merged.thickness,
        marginX: pad / width,
        marginY: pad / height,
        softness: merged.softness,
        intensity: merged.intensity,
        bloom: merged.bloom,
        spots: merged.spots,
        spotSize: merged.spotSize,
        pulse: merged.pulse,
        smoke: merged.smoke,
        smokeSize: 0,
        progress: latestProgress.current,
        progressFade: merged.fade,
        progressHead: merged.head,
    });

    if (!canMountPaperShader()) return null;
    return (
        <ShaderMount
            ref={elementRef}
            className={className}
            fragmentShader={pulsingBorderProgressFragmentShader}
            uniforms={uniforms}
            speed={merged.speed}
            minPixelRatio={minPixelRatio}
            maxPixelCount={maxPixelCount}
            width={width}
            height={height}
            style={{ width, height, ...style }}
        />
    );
};

export default PulsingBorderProgress;
