import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import type { PonderRelativeRect } from '../../../../types/ponder';
import { LYRICS_ANIMATION_SETTINGS_GEOMETRY as L, THEME_SETTINGS_GEOMETRY as T } from './settingsSections.geometry';
import { SettingsLabelRow as LabelRow, SettingsSegments as Segments } from './ponderSettingsParts';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/settings/settingsSections.surface.tsx
// 設定 · 外觀裡的三組：歌詞動畫，主題，歌曲主題。
//
// 放同一個檔案，因為它們是同一類東西 —— 設定頁裡的一組一張卡、卡里幾行，形狀簡單、結構相近，
// 各拆一個檔案只會多兩個只有幾十行的模組。
//
// 兩組各自開啟的那個視窗（歌詞樣式視窗、Theme Park）是同一個外殼：左邊一塊大的即時
// 預覽，右邊一條窄的設定欄，欄頂是一行文字標籤。這不是巧合，它們本來就是同一套佈局，
// 所以 FullScreenEditor 只寫一遍。

type SurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

/** 一組上面那行小標題：只有字，沒有圖示。 */
const GroupHeading: React.FC<{ rect: PonderRelativeRect; line: string }> = ({ rect, line }) => (
    <span className="rounded-full opacity-70" style={{ ...relativeRectStyle(rect), backgroundColor: line }} />
);

/** 設定裡的一行開關：左邊標題加說明，右邊一個 48×24 的滑塊。 */
const ToggleRow: React.FC<{
    rect: PonderRelativeRect;
    line: string;
    accent: string;
    on?: boolean;
    marker: string;
}> = ({ rect, line, accent, on, marker }) => (
    <div {...{ [marker]: true }} className="flex items-center gap-[4%]" style={relativeRectStyle(rect)}>
        <span className="flex flex-1 flex-col gap-1.5">
            <span className="h-1.5 w-[44%] rounded-full" style={{ backgroundColor: line }} />
            <span className="h-1 w-[68%] rounded-full opacity-45" style={{ backgroundColor: line }} />
        </span>
        <span
            className="relative h-4 w-8 shrink-0 rounded-full"
            style={{ backgroundColor: on ? accent : line, opacity: on ? 0.75 : 1 }}
        >
            <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white ${on ? 'right-0.5' : 'left-0.5'}`} />
        </span>
    </div>
);

/**
 * 歌詞樣式視窗和 Theme Park 共用的那個外殼。
 *
 * 一條標題欄；左邊那塊大的是**即時預覽**（歌詞樣式視窗在它下面還有一架樣式圖），
 * 右邊那條窄的才是設定欄，欄頂一行文字標籤。
 */
const FullScreenEditor: React.FC<{
    marker: string;
    accent: string;
    line: string;
    outline: string;
    /** 右欄頂上那行標籤的個數。 */
    tabCount: number;
    activeTab: number;
    /** 預覽下面有沒有那一架樣式圖。 */
    shelf?: boolean;
    children: React.ReactNode;
}> = ({ marker, accent, line, outline, tabCount, activeTab, shelf, children }) => (
    <div
        {...{ [marker]: true }}
        className="absolute inset-[3%] flex flex-col overflow-hidden rounded-[4%] border bg-[var(--st-win)]"
        style={{ borderColor: outline }}
    >
        <div className="flex h-[11%] shrink-0 items-center gap-[2%] px-[3%]">
            <ChevronLeft className="h-[34%] w-auto shrink-0 opacity-60" />
            <span className="h-[16%] w-[14%] rounded-full" style={{ backgroundColor: line }} />
        </div>

        <div className="flex min-h-0 flex-1 gap-[3%] px-[3%] pb-[3%]">
            <div className="flex min-w-0 flex-[1.7] flex-col gap-[4%]">
                {/* 左：即時預覽，右上角一顆暫停。 */}
                <div
                    data-ponder-editor-preview
                    className="relative min-h-0 flex-1 overflow-hidden rounded-[4%] border"
                    style={{ borderColor: outline, backgroundColor: 'rgba(0,0,0,0.35)' }}
                >
                    <span className="absolute right-[3%] top-[5%] aspect-square h-[9%] rounded-full" style={{ backgroundColor: line }} />
                    <span className="absolute inset-x-[10%] top-[38%] flex flex-col gap-[8%]">
                        {[78, 96, 58].map((width, index) => (
                            <span
                                key={width}
                                className="h-2 rounded-full"
                                style={{
                                    width: `${width}%`,
                                    backgroundColor: index === 1 ? accent : line,
                                    opacity: index === 1 ? 0.85 : 0.5,
                                }}
                            />
                        ))}
                    </span>
                </div>
                {shelf && (
                    <div data-ponder-editor-shelf className="flex h-[20%] shrink-0 gap-[2%]">
                        {[0, 1, 2, 3, 4, 5, 6].map(index => (
                            <span
                                key={index}
                                className="flex-1 rounded-md"
                                style={{
                                    backgroundColor: 'rgba(0,0,0,0.4)',
                                    boxShadow: `inset 0 0 0 ${index === 3 ? 2 : 1}px ${index === 3 ? accent : outline}`,
                                }}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* 右：窄的設定欄，頂上一行文字標籤，選中的那個底下一道線。 */}
            <div data-ponder-editor-panel className="flex min-w-0 flex-1 flex-col gap-[4%] border-l pl-[3%]" style={{ borderColor: outline }}>
                <div className="flex h-[8%] shrink-0 items-stretch gap-[6%] border-b" style={{ borderColor: outline }}>
                    {Array.from({ length: tabCount }, (_, index) => (
                        <span
                            key={index}
                            data-ponder-editor-tab
                            className="relative flex w-[16%] items-center"
                        >
                            <span
                                className="h-[24%] w-full rounded-full"
                                style={{ backgroundColor: index === activeTab ? accent : line, opacity: index === activeTab ? 1 : 0.7 }}
                            />
                            {index === activeTab && <span className="absolute inset-x-0 -bottom-px h-px" style={{ backgroundColor: accent }} />}
                        </span>
                    ))}
                </div>
                {children}
            </div>
        </div>
    </div>
);

/**
 * 歌詞動畫：沒有小標題的一組，卡里只有一行 —— 左邊名字和一句說明，右端寫著現在用的樣式和一個箭頭。
 * 點它開啟歌詞樣式視窗。
 */
const PonderLyricsAnimationSettingsSurface: React.FC<SurfaceProps> = ({
    accent,
    line,
    outline,
    registerStateNode,
}) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-lyrics-animation-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <div
                data-ponder-lyrics-animation-entry
                className="flex items-center gap-[3%] rounded-xl border px-[4%]"
                style={{ ...relativeRectStyle(L.entry), borderColor: outline }}
            >
                <span className="flex flex-1 flex-col gap-1.5">
                    <span className="h-2 w-[30%] rounded-full" style={{ backgroundColor: line }} />
                    <span className="h-1 w-[52%] rounded-full opacity-45" style={{ backgroundColor: line }} />
                </span>
                <span className="h-1.5 w-[10%] shrink-0 rounded-full" style={{ backgroundColor: accent, opacity: 0.7 }} />
                <ChevronRight className="h-4 w-4 shrink-0 opacity-45" />
            </div>
        </PonderSurfaceBase>

        {/* 點那個入口開啟的是歌詞樣式視窗：左邊即時預覽和樣式架，右邊設定欄，「歌詞動畫」頁是所選樣式自己的幾項。 */}
        <PonderSurfaceStateLayer state="playground-open" registerStateNode={registerStateNode} replaces>
            <FullScreenEditor
                marker="data-ponder-lyrics-playground"
                accent={accent}
                line={line}
                outline={outline}
                tabCount={4}
                activeTab={0}
                shelf
            >
                <span className="h-1 w-[30%] shrink-0 rounded-full opacity-60" style={{ backgroundColor: line }} />
                <div className="flex flex-col gap-2 rounded-lg border p-2" style={{ borderColor: outline }}>
                    {[true, false, false].map((isToggle, index) => (
                        <span key={index} className="flex items-center gap-[6%]">
                            <span className="h-1 w-[34%] rounded-full opacity-60" style={{ backgroundColor: line }} />
                            <span className="flex-1" />
                            {isToggle
                                ? <span className="h-2.5 w-5 shrink-0 rounded-full" style={{ backgroundColor: accent, opacity: 0.75 }} />
                                : <span className="h-1 w-[40%] shrink-0 rounded-full" style={{ backgroundColor: accent, opacity: 0.6 }} />}
                        </span>
                    ))}
                </div>
            </FullScreenEditor>
        </PonderSurfaceStateLayer>
    </div>
);

/**
 * 「主題」和「歌曲主題」兩組。
 *
 * 主題：明暗模式三段、配色主題預設兩段、開啟 Theme Park 一行。
 * 歌曲主題：主題自動切換、它管著的自動生成（縮排一級）、主題生成來源兩段、優先使用自定義主題。
 */
const PonderThemeSettingsSurface: React.FC<SurfaceProps> = ({
    accent,
    line,
    outline,
    registerStateNode,
}) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-theme-settings-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <GroupHeading rect={T.headingTheme} line={line} />
            <div className="rounded-xl border" style={{ ...relativeRectStyle(T.cardTheme), borderColor: outline }} />
            <LabelRow marker="data-ponder-theme-brightness" rect={T.brightness} line={line}>
                <Segments count={3} active={1} className="h-[62%] w-[44%]" line={line} outline={outline} accent={accent} />
            </LabelRow>
            {/* 預設那兩段按尺寸表單獨擺：教程要一段一段指著講。 */}
            <LabelRow rect={T.presetRow} line={line} />
            <span className="rounded-lg" style={{ ...relativeRectStyle(T.presetTrack), backgroundColor: line }} />
            {([
                ['data-ponder-theme-default', T.presetDefault, true],
                ['data-ponder-theme-custom', T.presetCustom, false],
            ] as const).map(([marker, rect, selected]) => (
                <span
                    key={marker}
                    {...{ [marker]: true }}
                    className="flex items-center justify-center rounded-md"
                    style={{ ...relativeRectStyle(rect), backgroundColor: selected ? `${accent}33` : undefined }}
                >
                    <span className="h-1 w-[52%] rounded-full" style={{ backgroundColor: selected ? accent : outline }} />
                </span>
            ))}
            <LabelRow marker="data-ponder-theme-park" rect={T.themePark} line={line}>
                <ChevronRight className="h-3 w-3 shrink-0 opacity-45" />
            </LabelRow>

            <GroupHeading rect={T.headingSong} line={line} />
            <div className="rounded-xl border" style={{ ...relativeRectStyle(T.cardSong), borderColor: outline }} />
            <ToggleRow marker="data-ponder-theme-auto-switch" rect={T.autoSwitch} line={line} accent={accent} on />
            <ToggleRow marker="data-ponder-theme-auto-generate" rect={T.autoGenerate} line={line} accent={accent} />
            <LabelRow marker="data-ponder-theme-source" rect={T.source} line={line}>
                <Segments count={2} active={0} className="h-[62%] w-[34%]" line={line} outline={outline} accent={accent} />
            </LabelRow>
            <ToggleRow marker="data-ponder-theme-prefer-custom" rect={T.preferCustom} line={line} accent={accent} />
        </PonderSurfaceBase>

        {/* Theme Park：配色編輯視窗 —— 左邊即時預覽，右邊配色 / 資訊 / 內容 / AI 四頁。 */}
        <PonderSurfaceStateLayer state="theme-park-open" registerStateNode={registerStateNode} replaces>
            <FullScreenEditor
                marker="data-ponder-theme-park-open"
                accent={accent}
                line={line}
                outline={outline}
                tabCount={4}
                activeTab={0}
            >
                {/* 配色頁：亮暗那一對，四種顏色的 2×2 格，下面是取色器。 */}
                <span className="flex h-3 shrink-0 gap-px rounded-md p-px" style={{ backgroundColor: line }}>
                    <span className="flex-1" />
                    <span className="flex-1 rounded-[5px]" style={{ backgroundColor: `${accent}55` }} />
                </span>
                <span className="grid shrink-0 grid-cols-2 gap-1">
                    {[0, 1, 2, 3].map(index => (
                        <span
                            key={index}
                            data-ponder-theme-park-swatch
                            className="flex h-4 items-center rounded-md px-1"
                            style={{ backgroundColor: line, boxShadow: index === 2 ? `inset 0 0 0 1px ${accent}` : undefined }}
                        >
                            <span className="aspect-square h-[56%] rounded-sm" style={{ backgroundColor: index === 2 ? accent : outline }} />
                        </span>
                    ))}
                </span>
                <span className="min-h-0 flex-1 rounded-lg" style={{ background: `linear-gradient(135deg, ${accent}, ${line})`, opacity: 0.55 }} />
            </FullScreenEditor>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'lyrics-animation-settings': PonderLyricsAnimationSettingsSurface,
    'theme-settings': PonderThemeSettingsSurface,
} satisfies PonderSurfaceDeclarations;
