import React from 'react';
import PonderSurfaceStateLayer, { PonderSurfaceBase } from '../PonderSurfaceStateLayer';
import { LYRIC_STYLE_GEOMETRY as L } from './lyricStyle.geometry';
import { StudioHeader } from './studioParts';
import { VIS_PLAYGROUND_GEOMETRY as V } from './visPlayground.geometry';
import { VIS_BACKGROUND_PAGE, VIS_SUBTITLE_PAGE, VisPanelFrame, VisPanelPage, VisStyleShelf, type VisPage } from './visPlayground.surface';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations, PonderSurfaceProps as SurfaceProps } from '../surfaceDeclarations';

// src/components/ponder/surfaces/studio/lyricStyle.surface.tsx
// 歌詞樣式那張圖：歌詞樣式視窗的佈局（設定直達開啟的就是它），左邊預覽和樣式架、右邊一頁設定。
//
// 左邊一列和右欄是兩個各自可換的槽位，而預覽裡又分背景和歌詞兩層 —— 這張圖要講的正是
// 「換歌詞樣式，右欄整頁跟著換」和「背景、歌詞各換各的」，兩件事都得能只動一半。
// 結果層只能淡入，所以每個變體都是一整塊左列或一整頁右欄，替換對應的槽位。

/** 預覽槽位和右欄槽位在登記表裡的名字。變體層用 replaces 指向它們。 */
export const LYRIC_STYLE_PREVIEW_STATE = 'lyric-style-preview';
export const LYRIC_STYLE_PANEL_STATE = 'lyric-style-panel';

type BackgroundVariant = 'a' | 'b';
type StyleVariant = 'a' | 'b' | 'monet' | 'monet-bare';
type SubtitleVariant = 'translation' | 'romanization';

type PaintProps = Pick<SurfaceProps, 'accent' | 'line' | 'outline'>;

/** 兩種背景：柔光色塊和斜向條紋。形狀差得夠遠，換了一眼就看得出來。 */
const Background: React.FC<PaintProps & { variant: BackgroundVariant }> = ({ variant, accent, line }) => (
    variant === 'a' ? (
        <span
            data-ponder-lyric-style-background="a"
            className="absolute inset-0"
            style={{
                background: `radial-gradient(circle at 22% 30%, ${accent}33, transparent 42%), radial-gradient(circle at 78% 72%, ${accent}26, transparent 46%)`,
            }}
        />
    ) : (
        <span
            data-ponder-lyric-style-background="b"
            className="absolute inset-0"
            style={{ background: `repeating-linear-gradient(135deg, ${line} 0 2px, transparent 2px 22px)`, opacity: 0.55 }}
        />
    )
);

/** 通用底部副字幕。羅馬音那一版換一種字形節奏，並且描出來，表示「這一條改過了」。 */
const Subtitle: React.FC<PaintProps & { variant: SubtitleVariant }> = ({ variant, accent, line, outline }) => (
    <span
        data-ponder-lyric-style-subtitle
        className="flex items-center justify-center gap-[3%] rounded-lg"
        style={{
            ...relativeRectStyle(L.subtitle),
            backgroundColor: 'rgba(0,0,0,0.35)',
            boxShadow: `inset 0 0 0 1px ${variant === 'romanization' ? accent : outline}`,
        }}
    >
        {(variant === 'translation' ? [38, 22, 30] : [14, 12, 16, 10, 14]).map((width, index) => (
            <span
                key={index}
                className="h-1 rounded-full"
                style={{ width: `${width}%`, backgroundColor: variant === 'romanization' ? accent : line, opacity: 0.7 }}
            />
        ))}
    </span>
);

/** 樣式 A：居中幾行，當前行高亮。 */
const LyricsA: React.FC<PaintProps> = ({ accent, line }) => (
    <span data-ponder-lyric-style-lyrics className="flex flex-col items-center justify-center gap-[10%]" style={relativeRectStyle(L.lyrics)}>
        {[64, 88, 52].map((width, index) => (
            <span
                key={width}
                className="h-2 rounded-full"
                style={{ width: `${width}%`, backgroundColor: index === 1 ? accent : line, opacity: index === 1 ? 0.9 : 0.45 }}
            />
        ))}
    </span>
);

/** 樣式 B：左對齊、錯落傾斜的大字塊。和 A 放在一起，說明「樣式」換的是整套排版。 */
const LyricsB: React.FC<PaintProps> = ({ accent, line }) => (
    <span data-ponder-lyric-style-lyrics className="flex flex-col justify-center gap-[8%]" style={relativeRectStyle(L.lyrics)}>
        {[[0, 46], [18, 62], [8, 34]].map(([indent, width], index) => (
            <span
                key={index}
                className="h-4 rounded-md"
                style={{
                    marginLeft: `${indent}%`,
                    width: `${width}%`,
                    backgroundColor: index === 1 ? accent : line,
                    opacity: index === 1 ? 0.85 : 0.4,
                    transform: `rotate(${index === 1 ? -4 : 3}deg)`,
                }}
            />
        ))}
    </span>
);

/**
 * 莫奈：左邊一列歌詞，右邊肖像。bare 是三件可隱藏的部件都關掉之後的樣子：
 * 歌曲描述、肖像上的拖拽調整按鈕、肖像下的音訊圖案。
 */
const Monet: React.FC<PaintProps & { bare: boolean }> = ({ bare, accent, line, outline }) => (
    <>
        <span className="flex flex-col justify-center gap-[9%]" style={relativeRectStyle(L.monetRail)}>
            {[70, 92, 58, 80].map((width, index) => (
                <span
                    key={width}
                    className="h-2 rounded-full"
                    style={{ width: `${width}%`, backgroundColor: index === 1 ? accent : line, opacity: index === 1 ? 0.9 : 0.45 }}
                />
            ))}
        </span>
        <span
            data-ponder-lyric-style-monet-portrait
            className="rounded-[6%]"
            style={{ ...relativeRectStyle(L.monetPortrait), backgroundColor: accent, opacity: 0.3 }}
        />
        {!bare && (
            <>
                <span
                    data-ponder-lyric-style-monet-description
                    className="flex flex-col justify-center gap-[14%] rounded-lg px-[3%]"
                    style={{ ...relativeRectStyle(L.monetDescription), boxShadow: `inset 0 0 0 1px ${outline}` }}
                >
                    {[90, 72].map(width => (
                        <span key={width} className="h-1 rounded-full opacity-50" style={{ width: `${width}%`, backgroundColor: line }} />
                    ))}
                </span>
                <span
                    data-ponder-lyric-style-monet-hanger
                    className="rounded-full"
                    style={{ ...relativeRectStyle(L.monetHanger), boxShadow: `inset 0 0 0 1px ${outline}`, backgroundColor: 'rgba(0,0,0,0.55)' }}
                />
                <span
                    data-ponder-lyric-style-monet-audio
                    className="flex items-end justify-between px-[4%] pb-[2%]"
                    style={relativeRectStyle(L.monetAudio)}
                >
                    {[40, 75, 55, 90, 35, 65, 80, 45, 60, 30].map((height, index) => (
                        <span key={index} className="w-[6%] rounded-sm" style={{ height: `${height}%`, backgroundColor: accent, opacity: 0.6 }} />
                    ))}
                </span>
            </>
        )}
    </>
);

/** 樣式架上各樣式是第幾張。莫奈在第二排。 */
const SHELF_INDEX: Record<StyleVariant, number> = { a: 3, b: 4, monet: 9, 'monet-bare': 9 };

/** 左邊一整列：預覽裡背景一層、歌詞一層，自己排版的樣式（莫奈）不帶通用副字幕；下面樣式架上描著當前這一張。 */
const Preview: React.FC<PaintProps & {
    background: BackgroundVariant;
    style: StyleVariant;
    subtitle?: SubtitleVariant;
    marker?: string;
}> = ({ background, style, subtitle = 'translation', marker, ...paint }) => {
    const isMonet = style === 'monet' || style === 'monet-bare';
    return (
        <>
            <div
                {...(marker ? { [marker]: true } : {})}
                className="overflow-hidden rounded-[2.4%]"
                style={{ ...relativeRectStyle(V.preview), boxShadow: `inset 0 0 0 1px ${paint.outline}`, backgroundColor: 'rgba(0,0,0,0.35)' }}
            >
                <Background variant={background} {...paint} />
                {style === 'a' && <LyricsA {...paint} />}
                {style === 'b' && <LyricsB {...paint} />}
                {isMonet && <Monet bare={style === 'monet-bare'} {...paint} />}
                {!isMonet && <Subtitle variant={subtitle} {...paint} />}
            </div>
            <VisStyleShelf chosen={SHELF_INDEX[style]} {...paint} />
        </>
    );
};

/** 右欄一頁。 */
const Panel: React.FC<PaintProps & { page: VisPage; marker: string; frameMarker?: string }> = ({ page, marker, frameMarker, ...paint }) => (
    <VisPanelFrame outline={paint.outline} marker={frameMarker}>
        <VisPanelPage page={page} marker={marker} {...paint} />
    </VisPanelFrame>
);

/** 樣式 A 自己的那幾項（「歌詞動畫」頁）。 */
const STYLE_A_PAGE: VisPage = {
    tab: 0,
    groups: [{ heading: true, rows: [{ kind: 'toggle', on: true }, { kind: 'segmented' }, { kind: 'slider' }, { kind: 'slider' }] }],
};

/** 樣式 B：同一頁，下面是完全不同的一組。 */
const STYLE_B_PAGE: VisPage = {
    tab: 0,
    groups: [{ heading: true, rows: [{ kind: 'slider' }, { kind: 'toggle' }, { kind: 'select' }, { kind: 'slider' }, { kind: 'toggle', on: true }] }],
};

/**
 * 莫奈，按真實的三組：歌詞（字型縮放、關鍵詞著色、顯示歌曲描述）、肖像（肖像來源、肖像樣式、
 * 拖拽調整按鈕）、音訊（顯示音訊圖案、頻譜樣式）。要講的三個開關在第三、第六、第七行。
 */
const monetPage = (on: boolean): VisPage => ({
    tab: 0,
    groups: [
        {
            heading: true,
            rows: [
                { kind: 'slider' },
                { kind: 'toggle', on: true },
                { kind: 'toggle', on, marker: 'data-ponder-lyric-style-monet-toggle' },
            ],
        },
        {
            heading: true,
            rows: [
                { kind: 'segmented' },
                { kind: 'tiles' },
                { kind: 'toggle', on, marker: 'data-ponder-lyric-style-monet-toggle' },
            ],
        },
        {
            heading: true,
            rows: [
                { kind: 'toggle', on, marker: 'data-ponder-lyric-style-monet-toggle' },
                { kind: 'tiles' },
            ],
        },
    ],
});

/** 左列槽位的變體：[結果層名, 背景, 樣式, 副字幕]。 */
const PREVIEW_VARIANTS = [
    ['preview-style-b', 'a', 'b', 'translation'],
    ['preview-monet', 'a', 'monet', 'translation'],
    ['preview-monet-bare', 'a', 'monet-bare', 'translation'],
    ['preview-background-b', 'b', 'a', 'translation'],
    ['preview-background-b-style-b', 'b', 'b', 'translation'],
    ['preview-romanization', 'a', 'a', 'romanization'],
] as const;

/** 右欄槽位的變體：[結果層名, 那一頁]。 */
const PANEL_VARIANTS = [
    ['panel-style-b', STYLE_B_PAGE],
    ['panel-monet', monetPage(true)],
    ['panel-monet-off', monetPage(false)],
    ['panel-background', VIS_BACKGROUND_PAGE],
    ['panel-subtitle', VIS_SUBTITLE_PAGE],
] as const;

const PonderLyricStyleSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => {
    const paint = { accent, line, outline };
    return (
        <div className="absolute inset-0 overflow-hidden" data-ponder-lyric-style-structure>
            <PonderSurfaceBase registerStateNode={registerStateNode}>
                <StudioHeader rect={V.header} line={line} marker="data-ponder-lyric-style-header" />
                <PonderSurfaceStateLayer state={LYRIC_STYLE_PREVIEW_STATE} registerStateNode={registerStateNode} visible>
                    <Preview background="a" style="a" marker="data-ponder-lyric-style-preview" {...paint} />
                </PonderSurfaceStateLayer>
                {/* 基礎層停在「歌詞動畫」那一頁：從控制頁的歌詞樣式那一行點「更多設定」，落的就是這一頁。 */}
                <PonderSurfaceStateLayer state={LYRIC_STYLE_PANEL_STATE} registerStateNode={registerStateNode} visible>
                    <Panel page={STYLE_A_PAGE} marker="data-ponder-lyric-style-rows" frameMarker="data-ponder-lyric-style-panel" {...paint} />
                </PonderSurfaceStateLayer>
            </PonderSurfaceBase>

            {PREVIEW_VARIANTS.map(([state, background, style, subtitle]) => (
                <PonderSurfaceStateLayer key={state} state={state} registerStateNode={registerStateNode} replaces={LYRIC_STYLE_PREVIEW_STATE}>
                    <Preview background={background} style={style} subtitle={subtitle} {...paint} />
                </PonderSurfaceStateLayer>
            ))}

            {PANEL_VARIANTS.map(([state, page]) => (
                <PonderSurfaceStateLayer key={state} state={state} registerStateNode={registerStateNode} replaces={LYRIC_STYLE_PANEL_STATE}>
                    <Panel page={page} marker={`data-ponder-lyric-style-rows-${state}`} {...paint} />
                </PonderSurfaceStateLayer>
            ))}
        </div>
    );
};

export default {
    'lyric-style': PonderLyricStyleSurface,
} satisfies PonderSurfaceDeclarations;
