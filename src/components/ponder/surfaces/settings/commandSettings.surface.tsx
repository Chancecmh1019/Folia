import React from 'react';
import { ChevronDown, Command, Search, X } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase } from '../PonderSurfaceStateLayer';
import { SettingsHeading as Heading, type PonderSettingsSurfaceProps as SurfaceProps } from './ponderSettingsParts';
import type { PonderRelativeRect } from '../../../../types/ponder';
import { CUSTOM_SHORTCUT_GEOMETRY as S, PINNED_COMMANDS_GEOMETRY as P } from './commandSettings.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/settings/commandSettings.surface.tsx
// 兩組「配的是命令視窗」的設定：自定義快捷鍵，和固定命令。
//
// 放一個檔案是因為它們配的是同一樣東西 —— 一條執行某個命令的按鍵，和視窗下面那一排
// 常駐的三顆。兩組都以下拉框為主體，和 PonderPlaybackSettingsSurfaces 那種「一卡幾行開關」
// 不是同一種形狀，所以沒並進去。

/** 一個命令下拉：左邊一行佔位文字，右端一枚折角。 */
const CommandSelect: React.FC<{
    rect: PonderRelativeRect;
    line: string;
    outline: string;
    accent?: string;
    marker: string;
}> = ({ rect, line, outline, accent, marker }) => (
    <span
        {...{ [marker]: true }}
        className="flex items-center gap-[5%] rounded-lg border px-[5%]"
        style={{ ...relativeRectStyle(rect), borderColor: accent ?? outline }}
    >
        <Command className="h-3 w-3 shrink-0 opacity-55" style={accent ? { color: accent } : undefined} />
        <span className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: accent ?? line, opacity: accent ? 0.8 : 1 }} />
        <ChevronDown className="h-3 w-3 shrink-0 opacity-45" />
    </span>
);

/** 卡片頂上那兩行：一行標題、一行說明。 */
const CardCopy: React.FC<{ rect: PonderRelativeRect; line: string }> = ({ rect, line }) => (
    <div className="flex flex-col justify-center gap-[18%]" style={relativeRectStyle(rect)}>
        <span className="h-1.5 w-[34%] rounded-full" style={{ backgroundColor: line }} />
        <span className="h-1 w-[66%] rounded-full opacity-45" style={{ backgroundColor: line }} />
    </div>
);

/** 一枚鍵帽。`pressed` 畫成已經按下去的那種，給不可改的 Alt 用。 */
const KeyCap: React.FC<{
    rect: PonderRelativeRect;
    line: string;
    outline: string;
    accent?: string;
    pressed?: boolean;
    marker: string;
}> = ({ rect, line, outline, accent, pressed, marker }) => (
    <span
        {...{ [marker]: true }}
        className="flex items-center justify-center rounded-lg border"
        style={{
            ...relativeRectStyle(rect),
            borderColor: accent ?? outline,
            backgroundColor: pressed ? 'rgba(255,255,255,0.10)' : undefined,
            opacity: pressed ? 0.6 : 1,
        }}
    >
        <span className="h-1.5 w-[46%] rounded-full" style={{ backgroundColor: accent ?? line }} />
    </span>
);

/**
 * 自定義快捷鍵。
 *
 * 介面上沒寫出來的兩件事，圖上都得看得見：Alt 是固定的（所以畫成一顆常按著的鍵帽），
 * 命令下拉里的條目是篩過的（所以展開那一層要畫成明顯短於命令窗口裡的完整列表）。
 */
const PonderCustomShortcutSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-custom-shortcut-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <Heading rect={S.heading} line={line} />
            <div className="rounded-xl border" style={{ ...relativeRectStyle(S.card), borderColor: outline }} />
            <CardCopy rect={S.copy} line={line} />

            {/* Alt 不是錄進去的，是印在那兒的：它畫成一顆已經按下、且不參與編輯的鍵帽。 */}
            <KeyCap marker="data-ponder-shortcut-alt" rect={S.capAlt} line={line} outline={outline} pressed />
            <KeyCap marker="data-ponder-shortcut-key" rect={S.capKey} line={line} outline={outline} accent={accent} />
            <span
                data-ponder-shortcut-clear
                className="flex items-center justify-center rounded-full"
                style={{ ...relativeRectStyle(S.clear), color: line }}
            >
                <X className="h-[62%] w-auto opacity-50" />
            </span>
            <CommandSelect marker="data-ponder-shortcut-command" rect={S.command} line={line} outline={outline} />
        </PonderSurfaceBase>

        {/* 按到一顆已經被佔掉的字母：欄位不收，紅字長在鍵帽底下說明為什麼。 */}
        <PonderSurfaceStateLayer state="key-refused" registerStateNode={registerStateNode}>
            <KeyCap marker="data-ponder-shortcut-key-refused" rect={S.capKey} line={line} outline={outline} accent="#f87171" />
            <span
                data-ponder-shortcut-rejection
                className="flex items-center"
                style={relativeRectStyle(S.rejection)}
            >
                <span className="h-1 w-[72%] rounded-full" style={{ backgroundColor: '#f87171' }} />
            </span>
        </PonderSurfaceStateLayer>

        {/* 展開的命令列表。它短，而且短得有理由 —— 只挑得出「在哪兒都成立」的那些命令。 */}
        <PonderSurfaceStateLayer state="command-list" registerStateNode={registerStateNode}>
            <CommandSelect marker="data-ponder-shortcut-command-open" rect={S.command} line={line} outline={outline} accent={accent} />
            <div
                data-ponder-shortcut-command-list
                className="flex flex-col justify-evenly rounded-lg border px-[5%]"
                style={{ ...relativeRectStyle(S.commandList), borderColor: outline, backgroundColor: 'rgba(0,0,0,0.35)' }}
            >
                {[72, 58, 84, 64].map((width, index) => (
                    <span key={width} data-ponder-shortcut-command-row className="flex items-center gap-[5%]">
                        <Command className="h-2.5 w-2.5 shrink-0 opacity-40" />
                        <span
                            className="h-1 rounded-full"
                            style={{ width: `${width}%`, backgroundColor: index === 0 ? accent : line }}
                        />
                    </span>
                ))}
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

/**
 * 固定命令。
 *
 * 設定這邊只有三個下拉，講不出任何東西；這一組真正的樣子在命令視窗底下那一排。
 * 所以結果層整屏換成視窗本身：上半是會隨使用重排的列表，下半是三顆不動的。
 */
const PonderPinnedCommandsSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-pinned-commands-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <Heading rect={P.heading} line={line} />
            <div className="rounded-xl border" style={{ ...relativeRectStyle(P.card), borderColor: outline }} />
            <CardCopy rect={P.copy} line={line} />
            {([
                ['data-ponder-pinned-slot-first', P.slotFirst],
                ['data-ponder-pinned-slot-second', P.slotSecond],
                ['data-ponder-pinned-slot-third', P.slotThird],
            ] as const).map(([marker, rect], index) => (
                // 標記掛在整列上而不是那個下拉上：真實介面裡「槽位 N」那行小字和下拉是一對，
                // 只框住下拉的話，高亮會從它上面那行標題旁邊切過去。
                <div key={marker} {...{ [marker]: true }} className="flex flex-col justify-end gap-[14%]" style={relativeRectStyle(rect)}>
                    <span className="h-1 w-[38%] rounded-full opacity-45" style={{ backgroundColor: line }} />
                    <span className="flex h-[52%] items-center gap-[6%] rounded-lg border px-[6%]" style={{ borderColor: outline }}>
                        <span className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: index === 2 ? line : accent, opacity: index === 2 ? 1 : 0.75 }} />
                        <ChevronDown className="h-3 w-3 shrink-0 opacity-45" />
                    </span>
                </div>
            ))}
        </PonderSurfaceBase>

        {/* 配出來的東西長在這兒：視窗下面那一排三顆膠囊，位置固定，不隨使用重排。 */}
        <PonderSurfaceStateLayer state="palette-preview" registerStateNode={registerStateNode} replaces>
            <div
                data-ponder-pinned-palette
                className="rounded-2xl border"
                style={{ ...relativeRectStyle(P.palette), borderColor: outline, backgroundColor: 'rgba(0,0,0,0.4)' }}
            >
                <div className="absolute inset-x-[5%] top-[8%] flex h-[12%] items-center gap-[3%]">
                    <Search className="h-[70%] w-auto opacity-45" />
                    <span className="h-[26%] flex-1 rounded-full" style={{ backgroundColor: line }} />
                </div>
                <div
                    data-ponder-pinned-palette-list
                    className="flex flex-col justify-evenly"
                    style={relativeRectStyle(P.paletteList)}
                >
                    {[80, 62, 90, 54].map(width => (
                        <span key={width} className="flex items-center gap-[3%]">
                            <Command className="h-2.5 w-2.5 shrink-0 opacity-40" />
                            <span className="h-1 rounded-full" style={{ width: `${width}%`, backgroundColor: line }} />
                        </span>
                    ))}
                </div>
            </div>
            <div data-ponder-pinned-row className="grid grid-cols-3 gap-[3%]" style={relativeRectStyle(P.pinnedRow)}>
                {[0, 1, 2].map(index => (
                    <span
                        key={index}
                        data-ponder-pinned-chip
                        className="flex items-center justify-center gap-[8%] rounded-full border"
                        style={{ borderColor: accent }}
                    >
                        <Command className="h-2.5 w-2.5 shrink-0" style={{ color: accent }} />
                        <span className="h-1 w-[42%] rounded-full" style={{ backgroundColor: line }} />
                    </span>
                ))}
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'custom-shortcut-settings': PonderCustomShortcutSurface,
    'pinned-commands-settings': PonderPinnedCommandsSurface,
} satisfies PonderSurfaceDeclarations;
