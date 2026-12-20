import React from 'react';
import { ChevronLeft, ChevronRight, Pause, Shuffle, Volume2, type LucideIcon } from 'lucide-react';
import { PLAYER_CONTROL_SLOT_OPTIONS } from '../../../floating-player/playerControlSlotActions';
import { usePlayerChromeSettingsStore } from '../../../../stores/usePlayerChromeSettingsStore';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import { PLAYER_BAR_GEOMETRY as G } from './playerBar.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/player/playerBar.surface.tsx
// 一條完整尺寸的底部控制條。
//
// 刻意不量真實 DOM：真實那條平時收成一根進度條，指標靠近才展開，還會被整體縮放 ——
// 進教程的瞬間量到的多半是收起來的形態，教程於是在講一個螢幕上不存在的東西。
// 幾何固定在 playerBar.geometry，錨點和這裡畫的是同一組數。
//
// 標題區和兩個槽位各自是一層，替換它們的那幾層也一併嵌在基礎層裡：講切歌或講某個槽位動作時
// 只換那一層，膠囊其餘部分不動；而「收起來的樣子」替換整個基礎層，嵌在裡面的全部一起帶走 ——
// 放在基礎層外面的話，膠囊收起來了，浮出的箭頭還留在螢幕上。
//
// 膠囊周圍那幾樣（上方浮出的快捷操作、從膠囊長出來的命令視窗、換按鈕的浮層）在 capsule.surface。

/** 可被單獨替換的兩層。 */
export const PLAYER_BAR_TITLE_STATE = 'title';
export const PLAYER_BAR_SLOTS_STATE = 'slots';

type PonderPlayerBarSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

const iconOf = (actionId: string): LucideIcon => (
    PLAYER_CONTROL_SLOT_OPTIONS.find(option => option.id === actionId)?.icon
    ?? PLAYER_CONTROL_SLOT_OPTIONS[0].icon
);

const SlotButton: React.FC<{
    Icon: LucideIcon;
    rect: typeof G.primarySlot;
    outline: string;
    accent: string;
    active?: boolean;
    /** 正被按住：按鈕縮一點，外圈畫到一大半 —— 畫滿的那一刻浮層就會彈出來。 */
    holding?: boolean;
    slot: 'primary' | 'secondary';
}> = ({ Icon, rect, outline, accent, active, holding, slot }) => (
    <span
        data-ponder-bar-slot={slot}
        className="flex items-center justify-center rounded-full border"
        style={{
            ...relativeRectStyle(rect),
            borderColor: active || holding ? accent : outline,
            color: active || holding ? accent : undefined,
        }}
    >
        <Icon className="h-1/2 w-1/2 opacity-70" style={holding ? { transform: 'scale(0.88)' } : undefined} />
        {holding ? (
            <svg data-ponder-bar-slot-hold viewBox="0 0 36 36" className="pointer-events-none absolute -inset-[18%] -rotate-90">
                <circle cx="18" cy="18" r="16.5" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" pathLength={1} strokeDasharray="0.72 1" />
            </svg>
        ) : null}
    </span>
);

const SlotPair: React.FC<{
    outline: string;
    accent: string;
    primary: LucideIcon;
    secondary: LucideIcon;
    activePrimary?: boolean;
    holdingPrimary?: boolean;
}> = ({ outline, accent, primary, secondary, activePrimary, holdingPrimary }) => (
    <>
        <SlotButton slot="primary" Icon={primary} rect={G.primarySlot} outline={outline} accent={accent} active={activePrimary} holding={holdingPrimary} />
        <SlotButton slot="secondary" Icon={secondary} rect={G.secondarySlot} outline={outline} accent={accent} />
    </>
);

const PonderPlayerBarSurface: React.FC<PonderPlayerBarSurfaceProps> = ({
    accent,
    line,
    outline,
    registerStateNode,
}) => {
    // 畫使用者自己那兩個按鈕，而不是一組示意圖示 —— 這裡講的就是「右邊放什麼由您定」。
    const primaryId = usePlayerChromeSettingsStore(state => state.playerControlSlotPrimary);
    const secondaryId = usePlayerChromeSettingsStore(state => state.playerControlSlotSecondary);
    const PrimaryIcon = iconOf(primaryId);
    const SecondaryIcon = iconOf(secondaryId);

    return (
        <div className="absolute inset-0 overflow-hidden" data-ponder-player-bar-structure>
            <PonderSurfaceBase registerStateNode={registerStateNode}>
                <span
                    data-ponder-bar-play
                    className="flex items-center justify-center rounded-full"
                    style={{ ...relativeRectStyle(G.play), backgroundColor: accent }}
                >
                    <Pause className="h-1/2 w-1/2" style={{ color: 'rgba(9,9,11,0.85)' }} />
                </span>

                <PonderSurfaceStateLayer state={PLAYER_BAR_TITLE_STATE} registerStateNode={registerStateNode} visible>
                    <div data-ponder-bar-title className="flex items-center justify-center" style={relativeRectStyle(G.title)}>
                        <span className="h-1.5 w-[38%] rounded-full" style={{ backgroundColor: line }} />
                    </div>
                </PonderSurfaceStateLayer>

                <div data-ponder-bar-progress className="flex flex-col justify-center gap-1.5" style={relativeRectStyle(G.progress)}>
                    <div className="relative h-1.5 rounded-full" style={{ backgroundColor: line }}>
                        <span className="absolute inset-y-0 left-0 w-[42%] rounded-full" style={{ backgroundColor: accent }} />
                        <span className="absolute left-[42%] top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ backgroundColor: accent }} />
                    </div>
                    {/* 兩端的時間。高度寫死：父級是 auto 高的 flex 行，百分比高度會塌成 0。 */}
                    <div className="flex items-center justify-between">
                        <span className="h-1 w-8 rounded-full opacity-70" style={{ backgroundColor: line }} />
                        <span className="h-1 w-8 rounded-full opacity-70" style={{ backgroundColor: line }} />
                    </div>
                </div>

                <PonderSurfaceStateLayer state={PLAYER_BAR_SLOTS_STATE} registerStateNode={registerStateNode} visible>
                    <SlotPair outline={outline} accent={accent} primary={PrimaryIcon} secondary={SecondaryIcon} />
                </PonderSurfaceStateLayer>

                {/* 指標移到歌名上的樣子：兩側浮出箭頭，並半透明預覽相鄰曲目的名字。 */}
                <PonderSurfaceStateLayer state="title-hovered" registerStateNode={registerStateNode} replaces={PLAYER_BAR_TITLE_STATE}>
                    <div
                        data-ponder-bar-title-nav
                        className="flex items-center justify-between gap-[2%] px-[1%]"
                        style={relativeRectStyle(G.title)}
                    >
                        <span className="flex shrink-0 items-center gap-1.5" style={{ color: accent }}>
                            <ChevronLeft className="h-5 w-5" />
                            <span className="h-1.5 w-14 rounded-full opacity-50" style={{ backgroundColor: line }} />
                        </span>
                        <span className="h-1.5 w-[26%] rounded-full opacity-40" style={{ backgroundColor: line }} />
                        <span className="flex shrink-0 items-center gap-1.5" style={{ color: accent }}>
                            <span className="h-1.5 w-14 rounded-full opacity-50" style={{ backgroundColor: line }} />
                            <ChevronRight className="h-5 w-5" />
                        </span>
                    </div>
                </PonderSurfaceStateLayer>

                {/* 隨機和音量兩章不看槽位裡此刻放的是什麼，直接換成要講的那個按鈕。 */}
                <PonderSurfaceStateLayer state="slots-shuffle" registerStateNode={registerStateNode} replaces={PLAYER_BAR_SLOTS_STATE}>
                    <SlotPair outline={outline} accent={accent} primary={Shuffle} secondary={SecondaryIcon} activePrimary />
                </PonderSurfaceStateLayer>

                <PonderSurfaceStateLayer state="slots-volume" registerStateNode={registerStateNode} replaces={PLAYER_BAR_SLOTS_STATE}>
                    <SlotPair outline={outline} accent={accent} primary={Volume2} secondary={SecondaryIcon} activePrimary />
                </PonderSurfaceStateLayer>

                {/* 按住第一個槽位：外圈正在畫，畫滿就彈出換按鈕的浮層。 */}
                <PonderSurfaceStateLayer state="slots-holding" registerStateNode={registerStateNode} replaces={PLAYER_BAR_SLOTS_STATE}>
                    <SlotPair outline={outline} accent={accent} primary={PrimaryIcon} secondary={SecondaryIcon} holdingPrimary />
                </PonderSurfaceStateLayer>
            </PonderSurfaceBase>

            {/* 移開指標它收回去的樣子：膠囊自己也縮窄一圈，裡面只剩一根進度條。 */}
            <PonderSurfaceStateLayer state="collapsed" registerStateNode={registerStateNode} replaces>
                <div
                    data-ponder-bar-collapsed
                    className="absolute inset-x-[16%] top-1/2 flex h-[54%] -translate-y-1/2 items-center rounded-full border px-[3%]"
                    style={{ borderColor: outline }}
                >
                    <div className="relative h-1.5 w-full rounded-full" style={{ backgroundColor: line }}>
                        <span className="absolute inset-y-0 left-0 w-[42%] rounded-full" style={{ backgroundColor: accent }} />
                    </div>
                </div>
            </PonderSurfaceStateLayer>
        </div>
    );
};

export default {
    'player-bar': PonderPlayerBarSurface,
} satisfies PonderSurfaceDeclarations;
