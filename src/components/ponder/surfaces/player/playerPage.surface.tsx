import React from 'react';
import { ChevronsRight, Command, Pause, Search, Shuffle } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import { PLAYER_PAGE_GEOMETRY as G } from './playerPage.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/player/playerPage.surface.tsx
// 播放頁整屏：歌詞鋪在中間，控制條浮在底部，側邊手柄貼右緣且和控制條底邊對齊。
//
// 畫成整屏而不是一張居中的卡片，是因為這一章要講的就是「什麼東西在哪」——
// 手柄貼的是螢幕右緣、不是某張卡片的右緣，擺成卡片就把這件事講錯了。
//
// 命令視窗、執行模式、展開的控制面板都是結果層：一進場就擺在螢幕上的話，
// 字幕說「按 S 開啟命令視窗」就成了旁白。

type PonderPlayerPageSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

const LYRIC_WIDTHS = [72, 96, 58, 84, 44];

/**
 * 命令視窗的外殼：幾條結果加一條搜尋行。兩個結果層都套它，視窗本身才不會長出兩個樣子。
 * 它是從控制條長出來的，所以搜尋行在底、落在控制條的位置上。
 */
const PaletteFrame: React.FC<{
    line: string;
    outline: string;
    children: React.ReactNode;
}> = ({ line, outline, children }) => (
    <div
        data-ponder-player-palette
        className="flex flex-col overflow-hidden rounded-[4%] border bg-zinc-950/95 p-[3%]"
        style={{ ...relativeRectStyle(G.palette), borderColor: outline }}
    >
        {children}
        <div className="flex h-[16%] shrink-0 items-center gap-[3%] border-t" style={{ borderColor: outline }}>
            <Search className="h-[42%] w-auto opacity-50" />
            <span className="h-1.5 w-[46%] rounded-full" style={{ backgroundColor: line }} />
        </div>
    </div>
);

const PonderPlayerPageSurface: React.FC<PonderPlayerPageSurfaceProps> = ({
    accent,
    line,
    outline,
    registerStateNode,
}) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-player-page-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <div data-ponder-player-lyrics className="flex flex-col justify-center gap-[7%]" style={relativeRectStyle(G.lyrics)}>
                {LYRIC_WIDTHS.map((width, index) => (
                    <span
                        key={width}
                        className="h-2 rounded-full"
                        style={{
                            width: `${width}%`,
                            backgroundColor: index === 2 ? accent : line,
                            opacity: index === 2 ? 0.75 : 0.5,
                        }}
                    />
                ))}
            </div>

            {/* 手柄背後那條滑軌常態是看不見的，畫成虛線：它在那裡，只是還沒顯出來。 */}
            <div
                data-ponder-player-track
                className="rounded-full border border-dashed"
                style={{ ...relativeRectStyle(G.track), borderColor: outline }}
            />
            <span
                data-ponder-player-toggle
                className="flex items-center justify-center rounded-full border"
                style={{ ...relativeRectStyle(G.toggle), borderColor: outline, backgroundColor: line }}
            >
                <ChevronsRight className="h-1/2 w-1/2 opacity-60" />
            </span>

            <div
                data-ponder-player-bar
                className="flex items-center gap-[3%] rounded-full border px-[3%]"
                style={{ ...relativeRectStyle(G.bar), borderColor: outline, backgroundColor: 'rgba(255,255,255,0.04)' }}
            >
                <span className="flex aspect-square h-[52%] items-center justify-center rounded-full" style={{ backgroundColor: accent }}>
                    <Pause className="h-1/2 w-1/2" style={{ color: 'rgba(9,9,11,0.85)' }} />
                </span>
                <span className="flex flex-1 flex-col gap-1.5">
                    <span className="h-1.5 w-[34%] self-center rounded-full" style={{ backgroundColor: line }} />
                    <span className="relative h-1.5 rounded-full" style={{ backgroundColor: line }}>
                        <span className="absolute inset-y-0 left-0 w-[42%] rounded-full" style={{ backgroundColor: accent }} />
                    </span>
                </span>
                <span className="aspect-square h-[40%] rounded-full border" style={{ borderColor: outline }} />
                <span className="aspect-square h-[40%] rounded-full border" style={{ borderColor: outline }} />
            </div>
        </PonderSurfaceBase>

        {/* 按 S、滑手柄、點控制條空白處或觸屏點右緣，幾條路開的是同一個視窗。
            結果倒著排：第一名（亮著的那條）貼著底部的搜尋行。 */}
        <PonderSurfaceStateLayer state="palette-open" registerStateNode={registerStateNode} className="bg-zinc-950/55">
            <PaletteFrame line={line} outline={outline}>
                <div className="flex flex-1 flex-col justify-evenly pb-[3%]">
                    {[2, 1, 0].map(index => (
                        <div
                            key={index}
                            data-ponder-player-palette-row
                            className="flex h-[22%] items-center gap-[3%] rounded-lg px-[2%]"
                            style={{ backgroundColor: index === 0 ? line : undefined }}
                        >
                            <span className="flex aspect-square h-[62%] items-center justify-center rounded-md border" style={{ borderColor: outline }}>
                                <Command className="h-1/2 w-1/2 opacity-55" />
                            </span>
                            <span className="flex flex-1 flex-col gap-1">
                                <span className="h-1.5 rounded-full" style={{ width: `${82 - index * 12}%`, backgroundColor: line }} />
                                <span className="h-1 rounded-full opacity-60" style={{ width: `${54 - index * 8}%`, backgroundColor: line }} />
                            </span>
                        </div>
                    ))}
                </div>
            </PaletteFrame>
        </PonderSurfaceStateLayer>

        {/* 按 Esc 關掉命令視窗：一塊空層頂掉 palette-open。結果層只能淡入、不能退回 base，
            要讓視窗「關上」只能用替換。執行模式必須從這一屏進入 —— 視窗開著時按冒號只會打進輸入框。 */}
        <PonderSurfaceStateLayer state="palette-closed" registerStateNode={registerStateNode} replaces="palette-open">
            {null}
        </PonderSurfaceStateLayer>

        {/* 執行模式：輸入行變成一個冒號提示，下面列的是「一個鍵一條命令」。 */}
        <PonderSurfaceStateLayer state="execute-mode" registerStateNode={registerStateNode} replaces="palette-open" className="bg-zinc-950/55">
            <PaletteFrame line={line} outline={outline}>
                <div data-ponder-player-execute-mode className="flex flex-1 flex-col justify-evenly pb-[3%]">
                    {['r', 'v', 'o'].map((key, index) => (
                        <div key={key} className="flex h-[22%] items-center gap-[3%] px-[2%]">
                            <span
                                data-ponder-player-execute-key
                                className="flex aspect-square h-[70%] items-center justify-center rounded-md border font-mono text-[9px]"
                                style={{ borderColor: index === 0 ? accent : outline, color: index === 0 ? accent : undefined }}
                            >
                                {key}
                            </span>
                            {index === 0 ? <Shuffle className="h-3 w-3" style={{ color: accent }} /> : null}
                            <span className="h-1.5 rounded-full" style={{ width: `${58 - index * 10}%`, backgroundColor: line }} />
                        </div>
                    ))}
                </div>
            </PaletteFrame>
        </PonderSurfaceStateLayer>

        {/* 右側面板展開：手柄退場，面板從它上方長出來。開啟時是封面頁：大封面、歌名歌手專輯、一行動作，最底下一排標籤。 */}
        <PonderSurfaceStateLayer state="panel-open" registerStateNode={registerStateNode}>
            <div
                data-ponder-player-panel
                className="flex flex-col gap-[3%] overflow-hidden rounded-[8%] border bg-[var(--st-win)] p-[5%]"
                style={{ ...relativeRectStyle(G.panel), borderColor: outline }}
            >
                <span className="aspect-square w-full shrink-0 rounded-[7%]" style={{ backgroundColor: accent, opacity: 0.4 }} />
                <div className="flex shrink-0 flex-col gap-1.5 px-[2%]">
                    <span className="h-1.5 w-[52%] rounded-full" style={{ backgroundColor: line }} />
                    <span className="h-1 w-[34%] rounded-full" style={{ backgroundColor: accent, opacity: 0.55 }} />
                </div>
                <div className="flex shrink-0 items-center gap-[3%]">
                    <span className="aspect-square w-[10%] rounded-md" style={{ backgroundColor: line }} />
                    <span className="aspect-square w-[10%] rounded-md" style={{ backgroundColor: line }} />
                    <span className="flex-1" />
                    <span className="aspect-square w-[8%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                    <span className="aspect-square w-[8%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                </div>
                <span className="min-h-0 flex-1" />
                <div className="flex h-[8%] shrink-0 items-stretch gap-[2%] rounded-xl p-[1.5%]" style={{ backgroundColor: line }}>
                    {[0, 1, 2, 3, 4].map(index => (
                        <span
                            key={index}
                            className="flex-1 rounded-lg"
                            style={{ backgroundColor: index === 0 ? accent : 'transparent', opacity: index === 0 ? 0.55 : 1 }}
                        />
                    ))}
                </div>
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'player-page': PonderPlayerPageSurface,
} satisfies PonderSurfaceDeclarations;
