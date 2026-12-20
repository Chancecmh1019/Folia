import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase } from '../PonderSurfaceStateLayer';
import { AUDIO_EQUALIZER_GEOMETRY as G } from './audioEqualizer.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations, PonderSurfaceProps as SurfaceProps } from '../surfaceDeclarations';

// src/components/ponder/surfaces/panel/audioEqualizer.surface.tsx
// 音訊效果器視窗：標題和右上角的總開關，一排預設，「頻段增益」十根推子，「效果鏈」九項。
//
// 這張圖要講的只有一件會改使用者資料的事：拖任何一根推子，選中的預設就從內建那顆跳到
// 自定義槽，值也寫進那個槽。所以預設排和推子排必須同屏，換槽是一整層結果。

type Paint = Pick<SurfaceProps, 'accent' | 'line' | 'outline'>;

/** 預設那一排、復位和十根推子在登記表裡的名字：拖過之後那一層替換的是它。 */
const EQ_CONTROLS_STATE = 'eq-controls';

/** 一顆預設。選中的那顆是實心的。 */
const PresetChip: React.FC<Paint & { selected?: boolean }> = ({ line, outline, accent, selected }) => (
    <span
        data-ponder-eq-chip
        data-ponder-eq-chip-selected={selected || undefined}
        className="flex h-full flex-1 items-center justify-center rounded-lg"
        style={{ backgroundColor: selected ? accent : line }}
    >
        <span className="h-0.5 w-[50%] rounded-full" style={{ backgroundColor: selected ? 'var(--st-on-accent)' : outline }} />
    </span>
);

/** 推子的軌道從這一格的百分之幾到百分之幾。上面留給數值，下面留給頻點。 */
const TRACK_TOP = 12;
const TRACK_SPAN = 76;
const knobTop = (fill: number): number => TRACK_TOP + (1 - fill) * TRACK_SPAN;

const BAND_FILLS = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
/** 拖過之後那一根的位置。只有第四根動，其餘不動 —— 換槽是拖一根就發生的。 */
const DRAGGED_BAND_FILLS = BAND_FILLS.map((fill, index) => (index === 3 ? 0.92 : fill));

/**
 * 十根推子：每根上面一個數值、中間一條軌道加把手、下面一個頻點，一條曲線穿過十個把手。
 * `marker` 掛在第四根上：教程拖的是那一根，錨點也要落在它身上。
 */
const Bands: React.FC<Paint & { fills: number[]; activeIndex?: number; marker: string }> = ({ line, outline, accent, fills, activeIndex, marker }) => (
    <div className="flex items-stretch" style={relativeRectStyle(G.bands)}>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polyline
                points={fills.map((fill, index) => `${index * 10 + 5},${knobTop(fill)}`).join(' ')}
                fill="none"
                stroke={outline}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
            />
        </svg>
        {fills.map((fill, index) => {
            const active = index === activeIndex;
            return (
                <span key={index} data-ponder-eq-band {...(index === 3 ? { [marker]: true } : {})} className="relative h-full min-w-0 flex-1">
                    <span
                        className="absolute left-1/2 top-[2%] h-0.5 w-[24%] -translate-x-1/2 rounded-full"
                        style={{ backgroundColor: active ? accent : line, opacity: active ? 1 : 0.9 }}
                    />
                    <span className="absolute left-1/2 w-0.5 -translate-x-1/2 rounded-full" style={{ top: `${TRACK_TOP}%`, height: `${TRACK_SPAN}%`, backgroundColor: line }} />
                    <span
                        className="absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                        style={{ top: `${knobTop(fill)}%`, backgroundColor: active ? accent : 'var(--st-t2)' }}
                    />
                    <span className="absolute bottom-[2%] left-1/2 h-0.5 w-[30%] -translate-x-1/2 rounded-full opacity-70" style={{ backgroundColor: line }} />
                </span>
            );
        })}
    </div>
);

/** 預設那一排、復位、十根推子。selected 是選中的第幾顆（0 到 5 是內建，6、7 是兩個自定義槽）。 */
const Controls: React.FC<Paint & { selected: number; fills: number[]; activeBand?: number; after?: boolean }> = ({
    selected, fills, activeBand, after, ...paint
}) => (
    <>
        <div
            {...{ [after ? 'data-ponder-eq-presets-after' : 'data-ponder-eq-presets']: true }}
            className="flex items-stretch gap-[2%]"
            style={relativeRectStyle(G.presets)}
        >
            {[0, 1, 2, 3, 4, 5].map(index => <PresetChip key={index} selected={index === selected} {...paint} />)}
        </div>
        <div
            {...{ [after ? 'data-ponder-eq-custom-slots-after' : 'data-ponder-eq-custom-slots']: true }}
            className="flex items-stretch gap-[4%]"
            style={relativeRectStyle(G.customSlots)}
        >
            {[6, 7].map(index => <PresetChip key={index} selected={index === selected} {...paint} />)}
        </div>
        {/* 內建預設不可編輯，所以停在內建上時這顆是灰的。 */}
        <span
            {...{ [after ? 'data-ponder-eq-reset-on' : 'data-ponder-eq-reset']: true }}
            className={`flex items-center justify-center ${after ? '' : 'opacity-35'}`}
            style={{ ...relativeRectStyle(G.reset), color: after ? paint.accent : undefined }}
        >
            <RotateCcw className="h-[70%] w-auto" />
        </span>
        <Bands fills={fills} activeIndex={activeBand} marker={after ? 'data-ponder-eq-band-target-after' : 'data-ponder-eq-band-target'} {...paint} />
    </>
);

/**
 * 音訊效果器視窗。
 *
 * 結果層只有一個 `custom-written`：拖過之後，選中的預設從內建那顆跳到自定義槽 1，
 * 而且那一根推子停在新位置上 —— 這就是「靜默換槽並覆寫」的全部證據。
 */
const PonderAudioEqualizerSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => {
    const paint = { accent, line, outline };
    return (
        <div className="absolute inset-0 overflow-hidden" data-ponder-audio-equalizer-structure>
            <PonderSurfaceBase registerStateNode={registerStateNode}>
                <span data-ponder-eq-title className="flex flex-col justify-between" style={relativeRectStyle(G.title)}>
                    <span className="h-[34%] w-[36%] rounded-full" style={{ backgroundColor: line, opacity: 0.95 }} />
                    <span className="h-[20%] w-[48%] rounded-full opacity-55" style={{ backgroundColor: line }} />
                </span>
                {/* 總開關：左邊一行字寫著開沒開，右邊一顆開關。 */}
                <span data-ponder-eq-enable className="flex items-center justify-end gap-[8%]" style={relativeRectStyle(G.enable)}>
                    <span className="h-[14%] w-[52%] rounded-full" style={{ backgroundColor: line, opacity: 0.95 }} />
                    <span className="relative h-[78%] w-[26%] shrink-0 rounded-full" style={{ backgroundColor: accent }}>
                        <span className="absolute right-[8%] top-1/2 aspect-square h-[70%] -translate-y-1/2 rounded-full bg-white" />
                    </span>
                </span>
                <span className="flex items-center justify-center opacity-55" style={relativeRectStyle(G.close)}>
                    <X className="h-full w-full" />
                </span>

                {/* 六個內建預設，當前選中的是其中一個 —— 拖推子之前，選中的就不該是自定義槽。 */}
                <PonderSurfaceStateLayer state={EQ_CONTROLS_STATE} registerStateNode={registerStateNode} visible>
                    <Controls selected={2} fills={BAND_FILLS} {...paint} />
                </PonderSurfaceStateLayer>

                {/* 「頻段增益」：一行小標題，下面一張卡；卡的左邊是 +12、0、-12 三道刻度，右下角一個 Hz。 */}
                <span
                    className="rounded-full opacity-55"
                    style={{ ...relativeRectStyle({ left: 0.03, top: 0.19, width: 0.06, height: 0.008 }), backgroundColor: line }}
                />
                <div
                    data-ponder-eq-bands-card
                    className="rounded-xl"
                    style={{ ...relativeRectStyle(G.bandsCard), boxShadow: `inset 0 0 0 1px ${outline}` }}
                >
                    {[14, 50, 86].map(top => (
                        <span key={top} className="absolute left-[3%] h-0.5 w-[4%] rounded-full opacity-60" style={{ top: `${top}%`, backgroundColor: line }} />
                    ))}
                    <span className="absolute bottom-[4%] right-[2.5%] h-0.5 w-[2%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                </div>

                {/* 「效果鏈」：左邊小標題，右端一句「在頻段之後處理」；卡里三列三排九項，各是名字、數值、一條滑桿。 */}
                <span
                    className="rounded-full opacity-55"
                    style={{ ...relativeRectStyle({ left: 0.03, top: 0.69, width: 0.05, height: 0.008 }), backgroundColor: line }}
                />
                <span
                    className="rounded-full opacity-40"
                    style={{ ...relativeRectStyle({ right: 0.03, top: 0.69, width: 0.1, height: 0.008 }), backgroundColor: line }}
                />
                {/* 描邊走 inset box-shadow：border 會把裡面那兩枚徽章的百分比挪掉 1px。 */}
                <div
                    data-ponder-eq-effects
                    className="rounded-xl"
                    style={{ ...relativeRectStyle(G.effects), boxShadow: `inset 0 0 0 1px ${outline}` }}
                >
                    <div className="absolute inset-x-[2%] bottom-[4%] top-[6%] grid grid-cols-3 grid-rows-3 gap-x-[3.4%]">
                        {Array.from({ length: 9 }, (_, index) => (
                            <span key={index} data-ponder-eq-effect className="flex flex-col justify-center gap-[22%]">
                                <span className="flex items-center justify-between">
                                    <span className="h-1 w-[20%] rounded-full" style={{ backgroundColor: line, opacity: 0.95 }} />
                                    <span className="h-0.5 w-[10%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                                </span>
                                <span className="relative h-0.5 rounded-full" style={{ backgroundColor: line }}>
                                    <span
                                        className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                                        style={{ left: index === 1 ? '96%' : index === 6 ? '50%' : '3%', backgroundColor: 'var(--st-t2)' }}
                                    />
                                </span>
                            </span>
                        ))}
                    </div>
                    {/* 「會加噪」的徽章：推沒推上去它都在，為的是在開啟之前就回答噪聲從哪來。 */}
                    {[G.noiseBadge, G.noiseBadgeSecond].map((rect, index) => (
                        <span
                            key={index}
                            {...(index === 0 ? { 'data-ponder-eq-noise-badge': true } : {})}
                            data-ponder-eq-noise
                            className="flex items-center justify-center rounded-md"
                            style={{ ...relativeRectStyle(rect), boxShadow: 'inset 0 0 0 1px var(--st-warn)' }}
                        >
                            <span className="h-0.5 w-[56%] rounded-full" style={{ backgroundColor: 'var(--st-warn)' }} />
                        </span>
                    ))}
                </div>
            </PonderSurfaceBase>

            {/* 拖過一根之後：選中態從內建那顆跳到自定義槽 1，復位也跟著亮起來。 */}
            <PonderSurfaceStateLayer state="custom-written" registerStateNode={registerStateNode} replaces={EQ_CONTROLS_STATE}>
                <Controls selected={6} fills={DRAGGED_BAND_FILLS} activeBand={3} after {...paint} />
            </PonderSurfaceStateLayer>
        </div>
    );
};

export default {
    'audio-equalizer': PonderAudioEqualizerSurface,
} satisfies PonderSurfaceDeclarations;
