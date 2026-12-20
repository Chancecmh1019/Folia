import { memo, useEffect, useRef, type RefObject } from 'react';
import type { MotionValue } from 'framer-motion';
import { bass } from '../../../../stores/motionSignals';
import { RADIO_WAVE_TURN_DEG, radioUpperRings, radioWaveCenter, type RadioMetrics } from './radioWallModel';

// src/components/app/lattice/radio/RadioOrbits.tsx
// 電臺牆上半屏的動態裝飾，畫在一塊 canvas 上（只佔視窗上半）：
// - 訊號包：一小截帶漸隱尾巴的弧，沿上部軌道（radioUpperRings）慢慢滑過去，相鄰兩道方向相反；跟著同心圓一起隨卡牌
//   的軌道轉（讀 rail，和 SVG 那一層同一個轉角）。
// - 發射點的電波：從左上角發射點一圈圈往外擴散、變淡，跟著低頻（motionSignals.bass）的起伏發出，太久沒發時補一圈。
// - 發射點外的兩道小軌道，上面幾顆衛星點慢慢繞；其中一顆用強調色。
// 只在播放時跑 requestAnimationFrame，最多 60 幀；暫停、降低動態效果時停在一幀上，瀏覽（軌道轉動）時重畫這一幀。
// 不進 React state；顏色讀 CSS（墨色、強調色），尺寸變時重量。

/**
 * 最多 60 幀：按 16.7ms 一格排好每一幀該在什麼時候畫，到點前 FRAME_SLACK_MS 以內來的那一幀就畫。60Hz 的屏每幀都畫
 * （幀間隔有抖動，卡著整 16.7ms 判會時不時跳過一幀，看著一頓一頓的），高刷屏平均下來也是 60 幀。
 */
const FRAME_INTERVAL_MS = 1000 / 60;
const FRAME_SLACK_MS = 4;
/** 播放中每畫這麼多幀重讀一次墨色、強調色（隨封面換主題色時跟上，不必等暫停或改視窗大小）。 */
const COLOR_REFRESH_FRAMES = 120;
/** 畫布的畫素比上限：都是細線和小點，再高只是多傳畫素。 */
const MAX_PIXEL_RATIO = 1.5;

/** 訊號包：每道軌道幾個，弧長（px），速度（px/s，按軌道遞增）。 */
const PACKETS_PER_RING = 2;
const PACKET_LENGTH_PX = 64;
const PACKET_SPEED_PX = [16, 24, 20] as const;
/**
 * 尾巴從尾到頭的不透明度（乘在墨色自己的透明度上）：一整段弧沿著它連續漸變，越往後越淡，頭上最亮。
 * 不分段畫：分幾段各取一個透明度時亮度一檔一檔地跳，段與段的圓頭接縫處還疊出亮點，看著一節一節的。
 */
const PACKET_TAIL_STOPS = [[0, 0], [0.35, 0.1], [0.7, 0.3], [1, 0.58]] as const;

/** 發射點的電波：從發射點半徑的幾倍擴到幾倍、用多久（s）；兩圈至少隔多久，最多多久補一圈（ms）。 */
const RIPPLE_FROM = 0.33;
const RIPPLE_TO = 1.65;
const RIPPLE_SECONDS = 2.6;
const RIPPLE_MIN_GAP_MS = 700;
const RIPPLE_IDLE_GAP_MS = 3200;
/** 低頻比它最近的平均高出這麼多、而且至少這麼響，才算一下鼓點。 */
const RIPPLE_BASS_RISE = 1.3;
const RIPPLE_BASS_FLOOR = 0.35;
const MAX_RIPPLES = 6;

/** 衛星軌道：半徑（發射點半徑的倍數）、繞一圈的秒數、衛星的起始角（度），以及哪一顆是強調色。 */
const SATELLITE_ORBITS = [
    { scale: 1.22, period: 38, dots: [40], accent: 0 },
    { scale: 1.5, period: 64, dots: [160, 340], accent: -1 },
] as const;

type Transmitter = { x: number; y: number; r: number };

type RadioOrbitsProps = {
    metrics: RadioMetrics;
    /** 卡牌的軌道位置（RadioWall）：訊號包和同心圓一起按它轉。 */
    rail: MotionValue<number>;
    playing: boolean;
    reducedMotion: boolean;
    /** 發射點那一塊（RadioBackdrop）：它用 vw / vh 擺，位置大小在這裡量出來。 */
    transmitterRef: RefObject<HTMLDivElement | null>;
};

function RadioOrbits({ metrics, rail, playing, reducedMotion, transmitterRef }: RadioOrbitsProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    // 跨過播放 / 暫停留著：暫停時停在當時的那一幀，繼續時接著走，不從頭來。
    const elapsedRef = useRef(0);
    const ripplesRef = useRef<number[]>([]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;
        const center = radioWaveCenter(metrics);
        const rings = radioUpperRings(metrics);
        const ripples = ripplesRef.current;
        let width = 0;
        let height = 0;
        let ratio = 1;
        let ink = '#f7f4ee';
        let accent = '#fd5c47';
        let transmitter: Transmitter | null = null;
        let raf = 0;
        let nextFrame = 0;
        let lastTick = 0;
        let framesSinceColors = 0;
        let lastRipple = elapsedRef.current;
        let bassAverage = 0;

        // 尾巴的漸變要按透明度給色標，墨色是 CSS 算出來的任意寫法（可能是 color-mix 的結果）：在一塊 1×1 的
        // 畫布上塗一下讀回 RGBA。只在讀顏色時做（掛上、尺寸變、播放中每 COLOR_REFRESH_FRAMES 幀）。
        const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        // 尾巴漸變的色標（位置、顏色），隨墨色在 readColors 裡算好，每幀只建漸變。
        let tailStops: [number, string][] = PACKET_TAIL_STOPS.map(([at, alpha]) => [at, `rgba(247, 244, 238, ${alpha})`]);
        const readColors = () => {
            const style = getComputedStyle(canvas);
            ink = style.color || ink;
            accent = style.getPropertyValue('--radio-accent').trim() || accent;
            if (!swatch) return;
            swatch.clearRect(0, 0, 1, 1);
            swatch.fillStyle = ink;
            swatch.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
            tailStops = PACKET_TAIL_STOPS.map(([at, alpha]) => [at, `rgba(${r}, ${g}, ${b}, ${alpha * a / 255})`]);
        };

        const measure = () => {
            const box = canvas.getBoundingClientRect();
            ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
            width = box.width;
            height = box.height;
            canvas.width = Math.max(1, Math.round(width * ratio));
            canvas.height = Math.max(1, Math.round(height * ratio));
            readColors();
            const figure = transmitterRef.current;
            if (figure) {
                const rect = figure.getBoundingClientRect();
                transmitter = {
                    x: rect.left - box.left + rect.width / 2,
                    y: rect.top - box.top + rect.height / 2,
                    r: Math.min(rect.width, rect.height) / 2,
                };
            }
        };

        // 角度從圓頂量起（正數在右）換成 canvas 的角度（從 +x 起順時針）。
        const toCanvasAngle = (fromTop: number) => fromTop - Math.PI / 2;

        const drawPackets = (seconds: number, turn: number) => {
            context.lineCap = 'round';
            context.lineWidth = 2;
            rings.forEach((radius, index) => {
                // 只在視窗寬度以內那一段走，走出去從另一頭回來。
                const span = Math.asin(Math.min(1, (width / 2 + PACKET_LENGTH_PX * 2) / radius));
                const sweep = span * 2;
                const speed = (PACKET_SPEED_PX[index] ?? 18) / radius;
                const direction = index % 2 === 0 ? 1 : -1;
                const length = PACKET_LENGTH_PX / radius;
                for (let packet = 0; packet < PACKETS_PER_RING; packet += 1) {
                    const base = (packet / PACKETS_PER_RING + index * 0.37) * sweep;
                    const travelled = (((base + seconds * speed) % sweep) + sweep) % sweep;
                    const head = (direction > 0 ? travelled - span : span - travelled) + turn;
                    const tail = head - direction * length;
                    // 一段弧不長（64px，軌道半徑幾百 px 起），幾乎是直的：沿尾到頭的直線鋪漸變就夠了。
                    const gradient = context.createLinearGradient(
                        center.x + radius * Math.sin(tail), center.y - radius * Math.cos(tail),
                        center.x + radius * Math.sin(head), center.y - radius * Math.cos(head),
                    );
                    for (const [at, color] of tailStops) gradient.addColorStop(at, color);
                    context.globalAlpha = 1;
                    context.strokeStyle = gradient;
                    context.beginPath();
                    context.arc(center.x, center.y, radius, toCanvasAngle(Math.min(tail, head)), toCanvasAngle(Math.max(tail, head)));
                    context.stroke();
                    context.strokeStyle = ink;
                    context.globalAlpha = 0.75;
                    context.beginPath();
                    context.arc(center.x + radius * Math.sin(head), center.y - radius * Math.cos(head), 2.2, 0, Math.PI * 2);
                    context.fill();
                }
            });
        };

        const drawTransmitter = (seconds: number) => {
            if (!transmitter) return;
            const { x, y, r } = transmitter;
            context.lineWidth = 1;
            for (const birth of ripples) {
                const progress = (seconds - birth) / RIPPLE_SECONDS;
                if (progress < 0 || progress >= 1) continue;
                const eased = 1 - (1 - progress) ** 2;
                context.globalAlpha = 0.32 * (1 - progress) ** 1.5;
                context.beginPath();
                context.arc(x, y, r * (RIPPLE_FROM + (RIPPLE_TO - RIPPLE_FROM) * eased), 0, Math.PI * 2);
                context.stroke();
            }
            SATELLITE_ORBITS.forEach(orbit => {
                const radius = r * orbit.scale;
                context.globalAlpha = 0.12;
                context.setLineDash([2, 8]);
                context.beginPath();
                context.arc(x, y, radius, 0, Math.PI * 2);
                context.stroke();
                context.setLineDash([]);
                orbit.dots.forEach((start, dot) => {
                    const angle = start * Math.PI / 180 + (seconds / orbit.period) * Math.PI * 2;
                    const isAccent = dot === orbit.accent;
                    context.globalAlpha = isAccent ? 1 : 0.55;
                    context.fillStyle = isAccent ? accent : ink;
                    context.beginPath();
                    context.arc(x + radius * Math.cos(angle), y + radius * Math.sin(angle), isAccent ? 3.5 : 2.5, 0, Math.PI * 2);
                    context.fill();
                    context.fillStyle = ink;
                });
            });
        };

        const draw = () => {
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.clearRect(0, 0, width, height);
            if (width === 0 || height === 0) return;
            const seconds = elapsedRef.current;
            const turn = -rail.get() * RADIO_WAVE_TURN_DEG * Math.PI / 180;
            context.strokeStyle = ink;
            context.fillStyle = ink;
            drawPackets(seconds, turn);
            drawTransmitter(seconds);
            context.globalAlpha = 1;
        };

        // 跟著低頻發一圈電波：比最近的平均明顯高、而且夠響才算；太久沒發時補一圈，安靜的段落也有動靜。
        const listen = (seconds: number) => {
            const level = bass.get();
            bassAverage += (level - bassAverage) * 0.05;
            const sinceLast = (seconds - lastRipple) * 1000;
            const beat = level > RIPPLE_BASS_FLOOR && level > bassAverage * RIPPLE_BASS_RISE && sinceLast > RIPPLE_MIN_GAP_MS;
            if (beat || sinceLast > RIPPLE_IDLE_GAP_MS) {
                ripples.push(seconds);
                lastRipple = seconds;
            }
            while (ripples.length > 0 && (ripples.length > MAX_RIPPLES || seconds - ripples[0] > RIPPLE_SECONDS)) ripples.shift();
        };

        const tick = (now: number) => {
            raf = requestAnimationFrame(tick);
            if (now < nextFrame - FRAME_SLACK_MS) return;
            // 下一幀排在這一格之後；落後了（卡過、切走過）就從現在起重新排，不連畫幾幀去追。
            nextFrame = Math.max(nextFrame + FRAME_INTERVAL_MS, now + FRAME_INTERVAL_MS - FRAME_SLACK_MS);
            // 切到別的視窗回來時 rAF 停過：不把那一大段補上，免得訊號包一下子跳很遠。
            const delta = lastTick === 0 ? 0 : Math.min(0.1, (now - lastTick) / 1000);
            lastTick = now;
            elapsedRef.current += delta;
            framesSinceColors += 1;
            if (framesSinceColors >= COLOR_REFRESH_FRAMES) {
                framesSinceColors = 0;
                readColors();
            }
            listen(elapsedRef.current);
            draw();
        };

        measure();
        const observer = new ResizeObserver(() => {
            measure();
            draw();
        });
        observer.observe(canvas);
        const animates = playing && !reducedMotion;
        if (animates) raf = requestAnimationFrame(tick);
        else draw();
        // 停著的時候，瀏覽（軌道轉動）要把訊號包跟著轉過去：軌道一動就排一幀重畫（同一幀裡只畫一次）。
        let pending = 0;
        const unsubscribe = rail.on('change', () => {
            if (animates || pending) return;
            pending = requestAnimationFrame(() => {
                pending = 0;
                draw();
            });
        });
        return () => {
            cancelAnimationFrame(raf);
            cancelAnimationFrame(pending);
            unsubscribe();
            observer.disconnect();
        };
    }, [metrics, playing, rail, reducedMotion, transmitterRef]);

    return <canvas ref={canvasRef} className="lattice-radio-orbits" />;
}

export default memo(RadioOrbits);
