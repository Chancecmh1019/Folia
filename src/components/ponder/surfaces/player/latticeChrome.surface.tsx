import React from 'react';
import { ArrowUpRight, Pause, Repeat, ChartBar, SkipBack, SkipForward } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import { LATTICE_CHROME_GEOMETRY as G } from './latticeChrome.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderRelativeRect } from '../../../../types/ponder';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/player/latticeChrome.surface.tsx
// Lattice 裡展開的那張海報，重點是它底部那條播放控制。
//
// 四個額外按鈕裡兩端固定是上一首/下一首，中間兩個是底欄那兩個可配置槽位的同一份 ——
// 它們共用 handler、圖示和可用性判斷，所以這裡也畫成和底欄一樣的兩個圖示，
// 而不是隨便擺兩個示意按鈕：這一章講的就是「這兩處是同一個東西」。
//
// 卡片之外還畫了一條底欄：當前歌曲的海報滾出視口時它會自己出現，那是一個結果層。

type PonderLatticeChromeSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

const RoundButton: React.FC<{
    rect: PonderRelativeRect;
    outline: string;
    accent: string;
    marker?: string;
    active?: boolean;
    children: React.ReactNode;
}> = ({ rect, outline, accent, marker, active, children }) => (
    <span
        {...(marker ? { [marker]: true } : {})}
        className="flex items-center justify-center rounded-full border"
        style={{
            ...relativeRectStyle(rect),
            borderColor: active ? accent : outline,
            color: active ? accent : undefined,
        }}
    >
        {children}
    </span>
);

const PonderLatticeChromeSurface: React.FC<PonderLatticeChromeSurfaceProps> = ({
    accent,
    line,
    outline,
    registerStateNode,
}) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-lattice-chrome-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <div
                data-ponder-chrome-card
                className="overflow-hidden rounded-[3%] border shadow-2xl"
                style={{ ...relativeRectStyle(G.card), borderColor: accent, backgroundColor: 'rgba(24,24,27,0.96)' }}
            >
                <div className="absolute inset-0 opacity-30" style={{ background: `linear-gradient(135deg, ${accent}, transparent 58%)` }} />
                <div className="absolute inset-x-[6%] top-[8%] flex flex-col gap-2">
                    <span className="h-2 w-[54%] rounded-full" style={{ backgroundColor: line }} />
                    <span className="h-1.5 w-[32%] rounded-full opacity-55" style={{ backgroundColor: line }} />
                </div>

                <div
                    data-ponder-chrome-bar
                    className="rounded-2xl border"
                    style={{ ...relativeRectStyle(G.chrome), borderColor: outline, backgroundColor: 'rgba(9,9,11,0.85)' }}
                >
                    <span
                        data-ponder-chrome-play
                        className="flex items-center justify-center rounded-full"
                        style={{ ...relativeRectStyle(G.play), backgroundColor: accent }}
                    >
                        <Pause className="h-1/2 w-1/2" style={{ color: 'rgba(9,9,11,0.85)' }} />
                    </span>

                    <RoundButton rect={G.prev} outline={outline} accent={accent} marker="data-ponder-chrome-prev">
                        <SkipBack className="h-1/2 w-1/2 opacity-70" />
                    </RoundButton>
                    {/* 這兩個就是底欄那兩個槽位。畫的是它們當前放著的動作，不是示意圖示。 */}
                    <RoundButton rect={G.slotPrimary} outline={outline} accent={accent} marker="data-ponder-chrome-slot-primary">
                        <Repeat className="h-1/2 w-1/2 opacity-70" />
                    </RoundButton>
                    <RoundButton rect={G.slotSecondary} outline={outline} accent={accent} marker="data-ponder-chrome-slot-secondary">
                        <ChartBar className="h-1/2 w-1/2 opacity-70" />
                    </RoundButton>
                    <RoundButton rect={G.next} outline={outline} accent={accent} marker="data-ponder-chrome-next">
                        <SkipForward className="h-1/2 w-1/2 opacity-70" />
                    </RoundButton>

                    <span data-ponder-chrome-time className="flex items-center justify-center text-[8px] opacity-55" style={relativeRectStyle(G.time)}>
                        01:24 / 03:48
                    </span>
                    <RoundButton rect={G.openPlayer} outline={outline} accent={accent} marker="data-ponder-chrome-open-player">
                        <ArrowUpRight className="h-1/2 w-1/2 opacity-70" />
                    </RoundButton>

                    <div data-ponder-chrome-progress className="rounded-full" style={{ ...relativeRectStyle(G.progress), backgroundColor: line }}>
                        <span className="absolute inset-y-0 left-0 w-[38%] rounded-full" style={{ backgroundColor: accent }} />
                    </div>
                </div>
            </div>
        </PonderSurfaceBase>

        {/* 底欄那兩個槽位換了，卡片裡中間兩個跟著換 —— 同一份配置，兩處顯示。
            按鈕的座標是 chrome 內的比例，所以這裡要把 card → chrome 兩層容器補回來，
            否則它會按整個頁面去算，落到卡片外面。 */}
        <PonderSurfaceStateLayer state="slots-swapped" registerStateNode={registerStateNode}>
            <div style={relativeRectStyle(G.card)}>
                <div style={relativeRectStyle(G.chrome)}>
                    <RoundButton rect={G.slotPrimary} outline={outline} accent={accent} active marker="data-ponder-chrome-slot-primary-swapped">
                        <SkipBack className="h-1/2 w-1/2" />
                    </RoundButton>
                </div>
            </div>
        </PonderSurfaceStateLayer>

        {/* 當前歌曲的海報滾出視口，底欄自己出現。替換基礎層 —— 這時那張卡確實已經不在螢幕上了，
            留著它和底欄同框，正好把這一章要講的因果講反。 */}
        <PonderSurfaceStateLayer state="bottom-bar-shown" registerStateNode={registerStateNode} replaces>
            <div
                data-ponder-chrome-bottom-bar
                className="flex items-center gap-[3%] rounded-full border px-[3%]"
                style={{ ...relativeRectStyle(G.bottomBar), borderColor: outline, backgroundColor: 'rgba(9,9,11,0.92)' }}
            >
                <span className="flex aspect-square h-[54%] items-center justify-center rounded-full" style={{ backgroundColor: accent }}>
                    <Pause className="h-1/2 w-1/2" style={{ color: 'rgba(9,9,11,0.85)' }} />
                </span>
                <span className="relative h-1.5 flex-1 rounded-full" style={{ backgroundColor: line }}>
                    <span className="absolute inset-y-0 left-0 w-[38%] rounded-full" style={{ backgroundColor: accent }} />
                </span>
                <span className="aspect-square h-[40%] rounded-full border" style={{ borderColor: outline }} />
                <span className="aspect-square h-[40%] rounded-full border" style={{ borderColor: outline }} />
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'lattice-chrome': PonderLatticeChromeSurface,
} satisfies PonderSurfaceDeclarations;
