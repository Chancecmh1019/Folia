import React from 'react';
import { Captions, Command, Heart, LayoutGrid, Search, Settings2, Shuffle, Star, Volume2, type LucideIcon } from 'lucide-react';
import { PLAYER_CONTROL_SLOT_OPTIONS, type PlayerControlSlotActionId } from '../../../floating-player/playerControlSlotActions';
import { usePlayerChromeSettingsStore } from '../../../../stores/usePlayerChromeSettingsStore';
import { CAPSULE_QUICK_ACTIONS_GEOMETRY as Q } from './playerBar.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations, PonderSurfaceProps } from '../surfaceDeclarations';

// src/components/ponder/surfaces/player/capsule.surface.tsx
// 底部膠囊周圍那幾樣，各自一塊合成面板，由教程按需放出來：指標停一下浮在膠囊上方的快捷操作、
// 從膠囊原地長出來的命令視窗、在槽位正上方彈出的換按鈕浮層。膠囊本身在 playerBar.surface。

/**
 * 浮在膠囊上方的那一排：和當前歌曲有關的六個操作，順序和真實那排一樣。
 * 能放進槽位的三樣帶著槽位動作 id —— 已經在使用者槽位裡的，真實那排不會重複，這裡也不畫。
 */
const QUICK_ACTIONS: readonly { Icon: LucideIcon; slotAction?: PlayerControlSlotActionId; }[] = [
    { Icon: Volume2, slotAction: 'volume' },
    { Icon: Heart, slotAction: 'like' },
    { Icon: Star },
    { Icon: Shuffle, slotAction: 'shuffle' },
    { Icon: Captions },
    { Icon: LayoutGrid },
];

const PonderCapsuleQuickActionsSurface: React.FC<PonderSurfaceProps> = ({ accent, outline }) => {
    const primaryId = usePlayerChromeSettingsStore(state => state.playerControlSlotPrimary);
    const secondaryId = usePlayerChromeSettingsStore(state => state.playerControlSlotSecondary);
    const actions = QUICK_ACTIONS.filter(action => action.slotAction !== primaryId && action.slotAction !== secondaryId);
    return (
        <div className="absolute inset-0" data-ponder-capsule-quick-actions>
            {/* 按寬度等分，而不是按高度畫方塊：舞臺的寬高比一變，六個方塊就會擠出這塊區域，壓到分隔線和命令視窗那顆上。 */}
            <div className="flex items-center" style={relativeRectStyle(Q.actions)}>
                {actions.map(({ Icon }, index) => (
                    <span key={index} data-ponder-quick-action className="flex h-full min-w-0 flex-1 items-center justify-center">
                        <Icon className="h-[52%] max-h-full w-auto max-w-[70%] opacity-70" />
                    </span>
                ))}
            </div>
            <span style={{ ...relativeRectStyle(Q.divider), backgroundColor: outline }} />
            <span
                data-ponder-quick-palette
                className="flex items-center justify-center rounded-full"
                style={{ ...relativeRectStyle(Q.paletteButton), color: accent }}
            >
                <Command className="h-[52%] w-[52%]" />
            </span>
        </div>
    );
};

/**
 * 從膠囊長出來的命令視窗：結果列在上面，第一名貼著底部的輸入行。
 * 底色是實的，和播放頁那張命令視窗一樣：它蓋住的膠囊和上方那排在真實介面裡都已經讓開了。
 */
const PonderCapsulePaletteSurface: React.FC<PonderSurfaceProps> = ({ line, outline }) => (
    <div className="absolute inset-0 flex flex-col bg-zinc-950/95" data-ponder-capsule-palette>
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-[3%] px-[4%] py-[3%]">
            {[64, 76, 88].map((width, index) => (
                <div
                    key={width}
                    data-ponder-capsule-palette-row
                    className="flex h-[24%] min-h-0 items-center gap-[3%] rounded-lg px-[2%]"
                    style={{ backgroundColor: index === 2 ? line : undefined }}
                >
                    <span className="flex aspect-square h-[64%] items-center justify-center rounded-md border" style={{ borderColor: outline }}>
                        <Command className="h-1/2 w-1/2 opacity-55" />
                    </span>
                    <span className="flex flex-1 flex-col gap-1">
                        <span className="h-1.5 rounded-full" style={{ width: `${width}%`, backgroundColor: line }} />
                        <span className="h-1 rounded-full opacity-70" style={{ width: `${Math.max(40, width - 26)}%`, backgroundColor: line }} />
                    </span>
                </div>
            ))}
        </div>
        <div data-ponder-capsule-palette-input className="flex h-[18%] shrink-0 items-center gap-2 border-t px-[4%]" style={{ borderColor: outline }}>
            <Search className="h-[34%] w-auto opacity-50" />
            <div className="h-[22%] flex-1 rounded-full" style={{ backgroundColor: line }} />
        </div>
    </div>
);

/** 在槽位正上方彈出的換按鈕浮層：一格一個動作，當前那個亮著，底下一行通往設定。 */
const PonderSlotPickerSurface: React.FC<PonderSurfaceProps> = ({ accent, line, outline }) => {
    const primaryId = usePlayerChromeSettingsStore(state => state.playerControlSlotPrimary);
    return (
        <div className="absolute inset-0 flex flex-col p-[5%]" data-ponder-slot-picker>
            <span className="mb-[4%] h-1 w-[28%] rounded-full opacity-60" style={{ backgroundColor: line }} />
            <div className="grid min-h-0 flex-1 grid-cols-4 gap-[3%]">
                {PLAYER_CONTROL_SLOT_OPTIONS.map(option => {
                    const Icon = option.icon;
                    const isCurrent = option.id === primaryId;
                    return (
                        <span
                            key={option.id}
                            data-ponder-slot-picker-option
                            className="flex min-h-0 flex-col items-center justify-center gap-[10%] rounded-xl"
                            style={{ backgroundColor: isCurrent ? line : undefined, color: isCurrent ? accent : undefined }}
                        >
                            <Icon className="h-[34%] w-auto opacity-75" />
                            <span className="h-0.5 w-[56%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                        </span>
                    );
                })}
            </div>
            <div className="mt-[4%] flex items-center gap-2 border-t pt-[4%]" style={{ borderColor: outline }}>
                <Settings2 className="h-3 w-3 opacity-50" />
                <span className="h-1 w-[34%] rounded-full opacity-60" style={{ backgroundColor: line }} />
            </div>
        </div>
    );
};

export default {
    'capsule-quick-actions': PonderCapsuleQuickActionsSurface,
    'capsule-palette': PonderCapsulePaletteSurface,
    'slot-picker': PonderSlotPickerSurface,
} satisfies PonderSurfaceDeclarations;
