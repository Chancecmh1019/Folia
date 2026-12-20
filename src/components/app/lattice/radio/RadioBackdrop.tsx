import { memo, useRef } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { PlayerState } from '../../../../types';
import { useLatticeTransport } from '../LatticeTransportContext';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import RadioOrbits from './RadioOrbits';
import RadioSpectrum from './RadioSpectrum';
import { RADIO_WAVE_TURN_DEG, radioCardRect, radioStationRadius, radioUpperRings, radioWaveCenter, type RadioMetrics } from './radioWallModel';

// src/components/app/lattice/radio/RadioBackdrop.tsx
// 電臺牆底下的幾何構圖（只是裝飾，螢幕閱讀器跳過）。手法同搜尋頁的至上主義構圖（search.css）：墨條、斜線小方塊、
// 淡字；主題換成電波：幾道大同心圓和卡牌那一圈弧同心（卡就排在其中一道電波上），左上角一個發射點，外面一圈圓形頻譜
// （RadioSpectrum）跟著正在播放的音樂動，暫停時縮回去。正在播放那張卡上方一段調頻刻度（兩端漸隱），一根強調色的
// 指標指著正在播放的那張：左右瀏覽時卡沿弧走開，指標跟著它沿刻度滑過去，滑出刻度窗就淡掉。
// 上半屏另有幾道淡一些的軌道，訊號包沿著它們滑，發射點一圈圈往外發電波、外面有衛星繞行（RadioOrbits 的 canvas）。
// 同心圓和刻度跟著卡牌的軌道同向輕轉（卡往左走一格就逆時針轉 RADIO_WAVE_TURN_DEG）。以黑白（墨色）為主，主題色
// 只用在發射點、指標、一顆軌道點和一小段短條上，不鋪大面積的色塊。掛上時依次浮入；降低動態效果時沒有動畫。
// 轉動、指標都由軌道（MotionValue）直接驅動，轉的是常駐合成層的外層，不經過 React、也不重畫 SVG。

/** 和卡牌那一圈同心的幾道電波：半徑相對卡牌弧的半徑。 */
const WAVE_SCALES = [0.62, 0.78, 0.9, 1.12, 1.26, 1.44];

/**
 * 軌道上的點：每道電波上幾顆小點（角度從圓頂量起，度；正數在右），跟著同心圓一起轉，轉動才看得出來。
 * 只放在圓頂附近能看見的那一段；各道的角度錯開，不排成一條線。
 */
const ORBIT_DOTS: Readonly<Record<number, readonly number[]>> = {
    0: [-21, 9, 30],
    1: [-34, -14, 18],
    2: [-26, 3, 24, 38],
    3: [-38, -8, 14],
    4: [-30, -17, 27],
    5: [-24, 6, 33],
};

/** 上部軌道（radioUpperRings）上的軌道點：角度從圓頂量起（度），只放在視窗寬度以內看得見的那一小段。 */
const UPPER_RING_DOTS: readonly (readonly number[])[] = [[-9, 13], [-14, 4, 17], [-6, 11]];

/** 刻度窗：刻度外沿離正中那張卡的上沿多遠（px），視窗半寬佔視窗寬度的比例與上限。 */
const DIAL_GAP_PX = 47;
const DIAL_HALF_RATIO = 0.2;
const DIAL_HALF_MAX_PX = 300;
/** 刻度兩端各漸隱視窗全寬的這麼多（和 CSS 的遮罩一致）：換成半寬裡不漸隱的那一段。 */
const DIAL_FADE = 0.22;
const DIAL_SOLID_RATIO = 1 - DIAL_FADE * 2;
/** 小刻度的間距（沿弧，px），每四格一道長刻度。 */
const DIAL_TICK_PX = 16.65;

/** 指標：下端離正中那張卡的上沿多遠，長度佔卡上方空白的比例與上下限。 */
const NEEDLE_GAP_PX = 12;
const NEEDLE_LENGTH_RATIO = 0.55;
const NEEDLE_MIN_PX = 48;
const NEEDLE_MAX_PX = 128;

type RadioBackdropProps = {
    metrics: RadioMetrics;
    /** 卡牌的軌道位置（RadioWall）：同心圓的轉角、指標的位置都從它算。 */
    rail: MotionValue<number>;
    /** 正在播放那張在軌道上的格；沒有正在播放的（FM 還沒對上）時為 null，不畫指標。 */
    anchor: number | null;
    /** 左下角那行淡字（私人 FM 時是「私人 FM」，普通佇列是「播放佇列」）。 */
    word: string;
    /** 開啟電臺牆時那一波還沒跑完：訊號包、電波、頻譜先停在一幀上（它們本來也還在淡入），跑完再動起來。 */
    entering: boolean;
};

function RadioBackdrop({ metrics, rail, anchor, word, entering }: RadioBackdropProps) {
    const { playerState } = useLatticeTransport();
    const animates = playerState === PlayerState.PLAYING && !entering;
    const reducedMotion = useReducedMotionFor('lattice');
    const center = radioWaveCenter(metrics);
    const turn = useTransform(rail, value => -value * RADIO_WAVE_TURN_DEG);
    const origin = `${center.x}px ${center.y}px`;
    const upperRings = radioUpperRings(metrics);
    const transmitterRef = useRef<HTMLDivElement>(null);

    // 刻度：正中那張卡上方一段，刻度外沿的半徑由卡的上沿往上 DIAL_GAP_PX 定。
    const cardTop = metrics.centerY - metrics.nowSize / 2;
    const dialRadius = center.y - (cardTop - DIAL_GAP_PX) - 6;
    const dialHalf = Math.min(metrics.width * DIAL_HALF_RATIO, DIAL_HALF_MAX_PX);
    const dialLeft = metrics.centerX - dialHalf;

    // 指標繞電波圓心轉到正在播放那張卡的正上方；離刻度窗中間越遠越淡，出了窗就看不見。
    const needleBottom = cardTop - NEEDLE_GAP_PX;
    const needleLength = Math.max(NEEDLE_MIN_PX, Math.min(NEEDLE_MAX_PX, cardTop * NEEDLE_LENGTH_RATIO));
    const needleTop = needleBottom - needleLength;
    const needlePivot = center.y - needleTop;
    const nowOffsetX = (value: number) => {
        if (anchor === null) return Number.POSITIVE_INFINITY;
        const rect = radioCardRect(anchor - value, metrics);
        return rect.x + rect.width / 2 - metrics.centerX;
    };
    const needleAngle = useTransform(rail, value => {
        const dx = nowOffsetX(value);
        if (!Number.isFinite(dx)) return 0;
        return Math.asin(Math.max(-1, Math.min(1, dx / needlePivot))) * 180 / Math.PI;
    });
    const needleOpacity = useTransform(rail, value => {
        const distance = Math.abs(nowOffsetX(value));
        const solid = dialHalf * DIAL_SOLID_RATIO;
        if (distance <= solid) return 1;
        return Math.max(0, 1 - (distance - solid) / (dialHalf - solid));
    });

    return (
        <div className="lattice-radio-backdrop" data-playing={playerState === PlayerState.PLAYING || undefined} aria-hidden="true">
            {/* 轉的是包著 SVG 的這一層，不是 SVG 裡的 <g>：SVG 內部元素的 transform 不交給合成器，轉動時每幀都要把
                整幅同心圓重畫、重新光柵化一遍，正好壓在卡牌翻開放大的那一段上，翻牌就卡。 */}
            <motion.div className="lattice-radio-waves-turn" style={{ rotate: turn, transformOrigin: origin }}>
                {/* 整組一起淡入、從圓心往外略微放大（RadioWall.css 的 lattice-radio-waves-in），動的是這一層 HTML：
                    交給合成器，不重畫。不給 SVG 裡的圓和點各自做動畫：SVG 內部元素的動畫 WebKit 不交給合成器，
                    一圈圈錯開淡入的那一兩秒裡 iOS Safari 每幀都要把整屏的電波重畫一遍，從別的頁面進來時就掉幀。 */}
                <div className="lattice-radio-waves-in" style={{ transformOrigin: origin }}>
                    <svg className="lattice-radio-waves" width="100%" height="100%">
                        {/* 電臺帶：每張卡的臺線落在這道弧上（RadioCard）。 */}
                        <circle className="is-band" cx={center.x} cy={center.y} r={radioStationRadius(metrics)} />
                        {WAVE_SCALES.map((scale, index) => (
                            <circle key={scale} cx={center.x} cy={center.y} r={metrics.radius * scale}
                                className={index % 2 === 0 ? 'is-dashed' : undefined} />
                        ))}
                        {WAVE_SCALES.flatMap((scale, index) => (ORBIT_DOTS[index] ?? []).map((degrees, dot) => {
                            const angle = degrees * Math.PI / 180;
                            const r = metrics.radius * scale;
                            // 每道電波上的第二顆點大一號；最裡面那道的第一顆用強調色（整幅裡很小的一處）。
                            const className = index === 0 && dot === 0 ? 'is-accent' : dot === 1 ? 'is-large' : undefined;
                            return (
                                <circle key={`${scale}:${degrees}`} className={`lattice-radio-orbit-dot ${className ?? ''}`}
                                    cx={center.x + r * Math.sin(angle)} cy={center.y - r * Math.cos(angle)}
                                    r={dot === 1 ? 4 : 2.5} />
                            );
                        }))}
                        {/* 上半屏的幾道軌道：虛實相間，比下面的電波更淡；訊號包在 RadioOrbits 的 canvas 上沿著它們走。 */}
                        {upperRings.map((r, index) => (
                            <circle key={`upper:${index}`} cx={center.x} cy={center.y} r={r}
                                className={`is-upper ${index % 2 === 1 ? 'is-dashed' : ''}`} />
                        ))}
                        {upperRings.flatMap((r, index) => (UPPER_RING_DOTS[index] ?? []).map((degrees, dot) => {
                            const angle = degrees * Math.PI / 180;
                            return (
                                <circle key={`upper:${index}:${degrees}`} className={`lattice-radio-orbit-dot ${dot === 1 ? 'is-large' : ''}`}
                                    cx={center.x + r * Math.sin(angle)} cy={center.y - r * Math.cos(angle)}
                                    r={dot === 1 ? 3.5 : 2} />
                            );
                        }))}
                    </svg>
                </div>
            </motion.div>
            <RadioOrbits
                metrics={metrics}
                rail={rail}
                playing={animates}
                reducedMotion={reducedMotion}
                transmitterRef={transmitterRef}
            />
            {/* 刻度窗：外層不轉、兩端漸隱（CSS 遮罩），裡面的刻度跟著同心圓一起轉。 */}
            <div className="lattice-radio-dial" style={{ left: dialLeft, width: dialHalf * 2, height: Math.max(0, cardTop) }}>
                <motion.div className="lattice-radio-dial-turn"
                    style={{ left: -dialLeft, width: metrics.width, rotate: turn, transformOrigin: origin }}>
                    <svg width="100%" height="100%">
                        <circle cx={center.x} cy={center.y} r={dialRadius} className="is-minor" style={{ strokeDasharray: `1.25 ${DIAL_TICK_PX - 1.25}` }} />
                        <circle cx={center.x} cy={center.y} r={dialRadius} className="is-major" style={{ strokeDasharray: `1.25 ${DIAL_TICK_PX * 4 - 1.25}` }} />
                    </svg>
                </motion.div>
            </div>
            {anchor !== null && (
                <motion.div
                    className="lattice-radio-needle"
                    style={{
                        left: metrics.centerX - 1,
                        top: needleTop,
                        height: needleLength,
                        rotate: needleAngle,
                        opacity: needleOpacity,
                        transformOrigin: `1px ${needlePivot}px`,
                    }}
                />
            )}
            <div className="lattice-radio-figure is-bar"><i /></div>
            <div className="lattice-radio-figure is-tick"><i /></div>
            <div className="lattice-radio-figure is-hatch"><i /></div>
            <div ref={transmitterRef} className="lattice-radio-figure is-transmitter">
                <i className="is-ring" />
                <RadioSpectrum playing={animates} reducedMotion={reducedMotion} />
                <i className="is-ring is-base" />
                <i className="is-core" />
            </div>
            <div className="lattice-radio-figure is-word"><i>{word}</i></div>
        </div>
    );
}

export default memo(RadioBackdrop);
