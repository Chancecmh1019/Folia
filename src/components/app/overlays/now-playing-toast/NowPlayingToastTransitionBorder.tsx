import React, { useEffect } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import PulsingBorderProgress from './PulsingBorderProgress';
import type { TransitionCue } from '../../../../services/automix/transitionCue';
import type { Theme } from '../../../../types';
import { clamp01, hexToHsl, hslToHex, normalizeHue } from '../../../../utils/themeColorMath';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';

// src/components/app/overlays/now-playing-toast/NowPlayingToastTransitionBorder.tsx
// automix 過渡的進度描邊，長在 now playing 卡片的邊框上。
//
// 這是 AutomixTransitionAnimation（螢幕正中那個圓環）的替代形態：卡片在場時那個全屏動畫不再
// 掛載，混音的進度改畫在卡片周圍。兩者說的是同一件事——描邊從 0 走到 1 的時間就是這次混音的
// 長度，1:1，不是一個「轉一會兒」的裝飾。
//
// 不吃任何輸入（pointer-events 一路 none），也不因為點選而消失：全屏那版按任意鍵消失是因為它
// 蓋在人正在看的東西上，這一版只佔卡片那一圈，沒擋著誰。
//
// 「有沒有在混音」由卡片經 useTransitionBorderCue 決定並傳進來，這裡只負責畫。

/** 畫布比卡片大一圈，留給輝光，否則描邊外側會被畫布裁掉 */
const GLOW_PAD = 22;
/**
 * 描邊路徑相對卡片邊緣的外擴量（px）。
 *
 * 0 = 正好壓在卡片邊框上。之前留了 3px，結果卡片邊框和描邊之間夾著一圈暗縫，讀起來是好幾層
 * 邊框套在一起——正是要避免的那個。壓在邊上意味著描邊內側那一半被卡片背景蓋掉，看得見的是外
 * 側和輝光，也就是卡片邊框自己在發光。
 */
const STROKE_OFFSET = 0;

const ENTER_SEC = 0.45;

/**
 * 比探針上調出來的那套再淡一檔。
 *
 * 淡是壓在發光的幾項上（intensity/bloom/head），不是整層給一個 opacity：整層壓下去會把軌道
 * 和已完成段的常亮底色一起壓掉，而那兩項正是「光斑繞到別處時這段弧不至於看起來壞了」的東西
 * ——壓完的結果是描邊有一半時間是隱形的。所以底色只輕輕收一點，收的是那圈霓虹。
 * 其餘各項（thickness/softness/spots/spotSize/pulse/smoke/fade/speed）保持探針上的值。
 */
const TUNING = {
    // 比探針預設的 0.015 粗一倍：描邊壓在卡片邊框上（STROKE_OFFSET = 0），內側那一半被卡片背景
    // 蓋掉，能看見的只有外側——照原來的粗細就只剩邊緣上一絲。
    thickness: 0.032,
    intensity: 0.3,
    bloom: 0.45,
    head: 0.5,
    base: 0.72,
    track: 0.2,
};

/**
 * 光斑的色相 / 明度 / 飽和度擺幅。
 *
 * 三個光斑都用同一個主題色會糊成一條純色，繞完一圈看不出是三個東西在走；擺開得太多又變成
 * 彩虹，就不是「這個主題的顏色」了。所以只在主題色附近挪一點，讀起來是同一個顏色的層次。
 * 灰系主題色（預設回退的 #fafafa / #27272a）轉色相沒有效果，層次全靠明度那一檔撐。
 */
const SPOT_HUE_SPREAD = 16;
const SPOT_LIGHT_SPREAD = 0.07;
const SPOT_SAT_SPREAD = 0.12;

/** 主題色附近的三檔，給三個光斑用。解析不出來就原色照用，不猜。 */
const buildSpotColors = (accent: string): string[] => {
    const hsl = hexToHsl(accent);
    if (!hsl) return [accent, accent, accent];
    const shift = (hue: number, light: number, sat: number) => hslToHex({
        h: normalizeHue(hsl.h + hue),
        s: clamp01(hsl.s + sat),
        l: clamp01(hsl.l + light),
    });
    return [
        shift(-SPOT_HUE_SPREAD, SPOT_LIGHT_SPREAD, -SPOT_SAT_SPREAD),
        accent,
        shift(SPOT_HUE_SPREAD, -SPOT_LIGHT_SPREAD * 0.6, SPOT_SAT_SPREAD),
    ];
};

type NowPlayingToastTransitionBorderProps = {
    /** 正在進行的混音；呼叫方保證非空時才掛載本元件 */
    cue: TransitionCue;
    /** 這次混音已經走過的毫秒數。中途接手時不為 0，描邊從對應的進度起步。 */
    startAtMs?: number;
    /** 卡片的 CSS 尺寸（px）；量出來才知道畫布要多大 */
    cardWidth: number;
    cardHeight: number;
    /** 卡片圓角（px），描邊圓角會在它外面再加 STROKE_OFFSET */
    cardRadius: number;
    isDaylight: boolean;
    theme?: Theme;
};

const NowPlayingToastTransitionBorder: React.FC<NowPlayingToastTransitionBorderProps> = ({
    cue,
    startAtMs = 0,
    cardWidth,
    cardHeight,
    cardRadius,
    isDaylight,
    theme,
}) => {
    const progress = useMotionValue(0);

    // 線性，而且必須線性：這條描邊就是這次混音的時鐘，緩動會把端點放到音訊不在的位置上。
    // 進度只寫 MotionValue 不進 state：逐幀 setState 會把整個 App 重渲染一遍，而
    // PulsingBorderProgress 是直接把它寫進 uniform 的。
    //
    // 起點和時長都按 startAtMs 折算：混音中途接手時（比如從首頁切到歌詞頁）要從當前進度接著走，
    // 從 0 重跑一遍會讓描邊和聽到的音訊差一大截。
    useEffect(() => {
        const totalMs = cue.seconds * 1000;
        const from = Math.min(100, Math.max(0, (startAtMs / totalMs) * 100));
        const remainingSec = Math.max(0, (totalMs - startAtMs) / 1000);
        progress.set(from);
        if (remainingSec <= 0) return;
        const controls = animate(progress, 100, { duration: remainingSec, ease: 'linear' });
        return () => controls.stop();
    }, [cue, startAtMs, progress]);

    const canvasWidth = cardWidth + GLOW_PAD * 2;
    const canvasHeight = cardHeight + GLOW_PAD * 2;
    const calm = useReducedMotionFor('transitionOverlay');

    // 和全屏圓環取同一個顏色和同一個回退，兩種形態說的是同一件事，不該是兩個顏色。
    const accent = theme?.accentColor || (isDaylight ? '#27272a' : '#fafafa');

    return (
        <motion.div
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.5, ease: 'easeOut' } }}
            transition={{ duration: ENTER_SEC, ease: 'easeOut' }}
            className="pointer-events-none"
            style={{ position: 'absolute', top: -GLOW_PAD, left: -GLOW_PAD, width: canvasWidth, height: canvasHeight }}
        >
            <PulsingBorderProgress
                className="pointer-events-none absolute inset-0"
                progress={progress}
                width={canvasWidth}
                height={canvasHeight}
                pad={GLOW_PAD - STROKE_OFFSET}
                cornerRadius={cardRadius + STROKE_OFFSET}
                colors={buildSpotColors(accent)}
                // 已完成段的底色走主題色本身，不跟著擺開的那一檔：這段是「走過的路」，
                // 該是這個主題的顏色，層次交給上面跑的光斑。
                baseColor={accent}
                // 軌道色得跟著宿主翻：發光描邊在白底上很容易被沖淡
                trackColor={isDaylight ? '#000000' : '#ffffff'}
                // 減弱動效時把著色器的時間停住，只留進度推進這一件必要的事
                tuning={calm ? { ...TUNING, speed: 0, pulse: 0, smoke: 0 } : TUNING}
            />
        </motion.div>
    );
};

export default NowPlayingToastTransitionBorder;
