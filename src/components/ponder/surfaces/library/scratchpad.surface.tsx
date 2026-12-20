import React from 'react';
import { ChevronLeft, ListPlus, Maximize2, Music2, NotebookPen, Play, SquareCheck, Star, Trash2, X } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase } from '../PonderSurfaceStateLayer';
import {
    SCRATCHPAD_CANVAS as C,
    SCRATCHPAD_CANVAS_GROUP_SIZES,
    SCRATCHPAD_CARD as K,
    SCRATCHPAD_DRAG,
    SCRATCHPAD_DRAWER as D,
    SCRATCHPAD_GEOMETRY as G,
    SCRATCHPAD_GROUP_SIZES,
    SCRATCHPAD_HOVER_ROW,
    SCRATCHPAD_SELECTED,
    SCRATCHPAD_WALL_TILES,
    scratchpadCanvasHeaderRect,
    scratchpadCanvasSlotRect,
    scratchpadGroupActionsRect,
    scratchpadGroupHeaderRect,
    scratchpadRowActionsRect,
    scratchpadRowRect,
} from './scratchpad.geometry';
import ScratchpadShape from '../../../app/scratchpad/ScratchpadShape';
import type { ScratchpadShapeKind } from '../../../app/scratchpad/scratchpadLook';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations, PonderSurfaceProps as SurfaceProps } from '../surfaceDeclarations';

// src/components/ponder/surfaces/library/scratchpad.surface.tsx
// 速記簿：一面資料庫磁貼牆，左緣貼著速記簿的標籤（米白小條）；指標停在一張歌曲磁貼上時右上角出兩顆按鈕。
// 速記簿是 Bravais 樣式：米白的紙、黑墨、點綴色（這裡用教程的主題色），面板分割槽靠深淺不同的黑。
//
// 結果層：磁貼上的兩顆按鈕（card-hover）、收進去之後標籤上的首數（collected）、從左緣滑出的面板（drawer）
// 和麵板裡懸停的那一行（row-hover）、面板換到第二頁播放歷史（history）、展開整頁（canvas），拖過一張之後的整頁
// （canvas-reordered，只替換 canvas），以及框選與浮在選中卡片旁邊的板（canvas-selected）。

type Paint = Pick<SurfaceProps, 'accent' | 'line' | 'outline'>;

/** 構成主義的紙與墨（固定，不隨主題）。 */
const PAPER = '#f4f0e6';
const INK = '#141414';
/** 面板的底色。 */
const SHEET = 'var(--st-win)';

/** 第幾張封面用什麼顏色：主題色按不同濃度調出來，幾張挨著的封面看得出不是同一張。 */
const COVER_MIX = [62, 34, 80, 22, 50, 70, 40, 28];
const coverColor = (accent: string, index: number) => (
    `color-mix(in srgb, ${accent} ${COVER_MIX[index % COVER_MIX.length]}%, var(--st-card))`
);

/** 一條灰色的字。 */
const Bar: React.FC<{ width: string; height?: string; color: string; opacity?: number }> = ({ width, height = '100%', color, opacity = 1 }) => (
    <span className="block rounded-full" style={{ width, height, backgroundColor: color, opacity }} />
);

/** 一顆方的圖示按鈕（面板與整頁裡那種，不描邊）。 */
const IconSquare: React.FC<{ icon: React.ComponentType<{ className?: string }>; filled?: string }> = ({ icon: Icon, filled }) => (
    <span className="flex aspect-square h-full shrink-0 items-center justify-center" style={{ backgroundColor: filled }}>
        <Icon className="h-[52%] w-auto opacity-80" />
    </span>
);

/** 一顆方角描邊按鈕（F 的按鈕）：實心的那顆紙色填滿。 */
const KButton: React.FC<{ rect: React.CSSProperties; ink: string; paper: string; solid?: boolean; icon: React.ComponentType<{ className?: string }>; label?: string }> = ({ rect, ink, paper, solid, icon: Icon, label }) => (
    <span
        className="flex items-center justify-center gap-[6%]"
        style={{ ...rect, boxShadow: `inset 0 0 0 2px ${ink}`, backgroundColor: solid ? ink : undefined, color: solid ? paper : ink }}
    >
        <Icon className="h-[46%] w-auto" />
        {label && <Bar width={label} height="16%" color={solid ? paper : ink} opacity={0.85} />}
    </span>
);

/** 米白資訊條：點綴色的頂邊、墨色的底邊、計數斜塊、編號與標題，右端撒幾顆這一頁的幾何體。 */
const Band: React.FC<{ rect: React.CSSProperties; accent: string; shape: ScratchpadShapeKind; big?: boolean }> = ({ rect, accent, shape, big }) => (
    <span
        className="overflow-hidden"
        style={{ ...rect, backgroundColor: PAPER, borderTop: `3px solid ${accent}`, borderBottom: `2px solid ${INK}`, boxSizing: 'border-box', boxShadow: '0 10px 24px rgb(0 0 0 / 35%)' }}
    >
        <span className="absolute top-[14%] bottom-[14%]" style={{ left: big ? '16.5%' : '4%', width: big ? '4.6%' : '17%', backgroundColor: shape === 'circle' ? accent : INK, transform: 'skewX(-14deg)' }} />
        <span className="absolute flex flex-col gap-[10%]" style={{ left: big ? '24.5%' : '25%', top: '20%', width: '30%', height: '60%' }}>
            <Bar width="14%" height="14%" color={INK} opacity={0.7} />
            <Bar width={big ? '50%' : '64%'} height="34%" color={INK} />
        </span>
        {[0.62, 0.7, 0.78, 0.86].map((left, index) => (
            <ScratchpadShape
                key={index}
                kind={shape}
                size={big ? 26 - index * 4 : 14 - index * 2}
                fill={index % 2 === 0 ? accent : 'none'}
                stroke={index % 2 === 0 ? undefined : INK}
                strokeWidth={1.5}
                style={{ position: 'absolute', left: `${left * 100}%`, top: `${index % 2 === 0 ? 18 : 46}%` }}
            />
        ))}
    </span>
);

/** 底下的資料庫牆、指標停著的那張歌曲磁貼，和左緣的標籤（還沒有收進任何歌）。 */
const WallPage: React.FC<Paint> = ({ accent, line, outline }) => (
    <>
        {SCRATCHPAD_WALL_TILES.map((rect, index) => (
            <span
                key={index}
                className="overflow-hidden rounded-md"
                style={{ ...relativeRectStyle(rect), backgroundColor: coverColor(accent, index + 3), opacity: 0.55 }}
            >
                <span className="absolute inset-x-[8%] bottom-[7%] flex flex-col gap-[3px]">
                    <Bar width="58%" height="6px" color={line} opacity={0.8} />
                    <Bar width="34%" height="4px" color={line} opacity={0.5} />
                </span>
            </span>
        ))}
        <span
            data-ponder-scratchpad-card
            className="overflow-hidden rounded-md"
            style={{ ...relativeRectStyle(G.card), backgroundColor: coverColor(accent, 0), boxShadow: `0 0 0 1px ${outline}` }}
        >
            <span style={{ ...relativeRectStyle(K.title) }}><Bar width="100%" color="var(--st-on-accent)" /></span>
            <span style={{ ...relativeRectStyle(K.artist) }}><Bar width="100%" color="var(--st-on-accent)" opacity={0.6} /></span>
        </span>
        <Handle accent={accent} count={0} />
    </>
);

/** 左緣的標籤：米白豎條，點綴色頂邊、圓形記號、豎排的名字（畫成一道墨），收進歌之後多一塊斜著的首數。 */
const Handle: React.FC<{ accent: string; count: number }> = ({ accent, count }) => (
    <span
        data-ponder-scratchpad-handle
        className="flex flex-col items-center gap-[8%] pt-[12%]"
        style={{ ...relativeRectStyle(G.handle), backgroundColor: PAPER, borderTop: `3px solid ${accent}`, boxSizing: 'border-box', clipPath: 'polygon(0 0, 100% 0, 100% 96%, 0 100%)' }}
    >
        <ScratchpadShape kind="circle" size={9} fill={accent} />
        <span className="w-[24%] rounded-full" style={{ height: '40%', backgroundColor: INK, opacity: 0.85 }} />
        {count > 0 && (
            <span className="flex items-center justify-center px-[10%] text-[9px] font-black leading-none" style={{ backgroundColor: accent, color: PAPER, transform: 'skewX(-14deg)', height: '12%' }}>
                <span style={{ transform: 'skewX(14deg)' }}>{count}</span>
            </span>
        )}
    </span>
);

/** 磁貼右上角的兩顆：加入速記簿、收藏到歌單。磁貼本身描一圈，表示指標停在它上面。 */
const CardHover: React.FC<Paint> = ({ accent }) => (
    <span className="rounded-md" style={{ ...relativeRectStyle(G.card), boxShadow: `0 0 0 2px ${accent}` }}>
        {[{ rect: K.collect, Icon: NotebookPen }, { rect: K.save, Icon: Star }].map(({ rect, Icon }, index) => (
            <span
                key={index}
                className="flex items-center justify-center rounded-full"
                style={{ ...relativeRectStyle(rect), backgroundColor: 'rgb(0 0 0 / 55%)', color: '#fff' }}
            >
                <Icon className="h-[46%] w-auto" />
            </span>
        ))}
    </span>
);

/** 收進去一首之後：標籤（指標移到左緣時展開的樣子）上寫出首數。 */
const Collected: React.FC<Paint> = ({ accent }) => <Handle accent={accent} count={1} />;

/** 面板底部的兩條細紙帶：另外兩頁（點一下換過去），點綴色的頂邊、幾何體、編號與標題。 */
const PanelSlims: React.FC<Paint & { pages: readonly ScratchpadShapeKind[] }> = ({ accent, pages }) => (
    <>
        {[D.slimUpper, D.slimLower].map((rect, index) => (
            <span
                key={index}
                className="flex items-center gap-[2%] pl-[7%]"
                style={{ ...relativeRectStyle(rect), backgroundColor: PAPER, borderTop: `2px solid ${accent}`, boxSizing: 'border-box', boxShadow: '0 -6px 16px rgb(0 0 0 / 30%)' }}
            >
                <ScratchpadShape kind={pages[index]} size={8} fill={accent} />
                <Bar width="5%" height="24%" color={INK} opacity={0.6} />
                <Bar width="16%" height="34%" color={INK} opacity={0.9} />
                <Bar width="8%" height="24%" color={INK} opacity={0.5} />
            </span>
        ))}
    </>
);

/** 面板內容區頂上那幾塊：資訊條（左端一顆墨色的返回鈕，右端一顆「展開整頁」）、放大的問候、短槓、說明。 */
const SheetHead: React.FC<Paint & { shape: ScratchpadShapeKind }> = ({ accent, line, shape }) => (
    <>
        <Band rect={relativeRectStyle(D.band)} accent={accent} shape={shape} />
        <span className="flex items-center justify-center" style={{ ...relativeRectStyle(D.fold), backgroundColor: INK, color: PAPER }}>
            <ChevronLeft className="h-[60%] w-auto" />
        </span>
        <span className="flex items-center justify-center" style={{ ...relativeRectStyle(D.expand), backgroundColor: INK, color: PAPER }}>
            <Maximize2 className="h-[48%] w-auto" />
        </span>
        <span style={relativeRectStyle(D.greeting)}><Bar width="86%" height="64%" color={line} opacity={0.95} /></span>
        <span style={{ ...relativeRectStyle(D.rule), backgroundColor: accent }} />
        <span style={relativeRectStyle(D.hint)}><Bar width="92%" height="60%" color={line} opacity={0.4} /></span>
    </>
);

/** 面板裡的一行（筆記本上的一條）：封面、歌名、斜體的歌手 · 出處，底下一道極淡的橫格。 */
const DrawerRow: React.FC<Paint & { group: number; row: number; index: number }> = ({ group, row, index, accent, line }) => (
    <span className="flex items-center gap-[6%] pl-[5%] pr-[3%]" style={{ ...relativeRectStyle(scratchpadRowRect(group, row)), boxShadow: `inset 0 -1px 0 color-mix(in srgb, ${line} 25%, transparent)` }}>
        <span className="aspect-square h-[72%] shrink-0" style={{ backgroundColor: coverColor(accent, index) }} />
        <span className="flex min-w-0 flex-1 flex-col gap-[10%]">
            <Bar width={`${44 + (index * 13) % 30}%`} height="7px" color={line} opacity={0.95} />
            <Bar width={`${56 + (index * 7) % 24}%`} height="5px" color={line} opacity={0.5} />
        </span>
    </span>
);

/** 從左緣滑出來的面板：資訊條與問候、按來源分的兩組、底部按鈕，壓在底部的兩條細紙帶（播放歷史、播放佇列）。 */
const Drawer: React.FC<Paint> = ({ accent, line, outline }) => {
    let index = 0;
    return (
        <div
            data-ponder-scratchpad-drawer
            style={{ ...relativeRectStyle(G.drawer), backgroundColor: SHEET, boxShadow: '0 12px 32px rgb(0 0 0 / 35%)' }}
        >
            <SheetHead accent={accent} line={line} outline={outline} shape="circle" />
            {SCRATCHPAD_GROUP_SIZES.map((size, group) => (
                <React.Fragment key={group}>
                    <span className="flex items-center gap-[4%] pl-[5%]" style={relativeRectStyle(scratchpadGroupHeaderRect(group))}>
                        <ScratchpadShape kind="circle" size={7} fill={accent} />
                        <Bar width={group === 0 ? '22%' : '14%'} height="26%" color={line} />
                        <Bar width="10%" height="18%" color={line} opacity={0.5} />
                        <span className="h-[8%] w-[9%]" style={{ backgroundColor: accent }} />
                    </span>
                    <span className="flex justify-end gap-[10%]" style={relativeRectStyle(scratchpadGroupActionsRect(group))}>
                        <IconSquare icon={ListPlus} />
                        <IconSquare icon={Star} />
                    </span>
                    {Array.from({ length: size }, (_, row) => (
                        <DrawerRow key={row} group={group} row={row} index={index++} accent={accent} line={line} outline={outline} />
                    ))}
                </React.Fragment>
            ))}
            <KButton rect={relativeRectStyle(D.enqueueAll)} ink={line} paper={SHEET} solid icon={ListPlus} label="40%" />
            <KButton rect={relativeRectStyle(D.replaceQueue)} ink={line} paper={SHEET} icon={Play} label="46%" />
            <KButton rect={relativeRectStyle(D.clear)} ink={line} paper={SHEET} icon={Trash2} />
            <PanelSlims accent={accent} line={line} outline={outline} pages={['tri', 'chev']} />
        </div>
    );
};

/** 面板裡懸停著的那一行：底色亮一檔，右端出四顆。座標系與面板相同，所以整層按面板定位。 */
const RowHover: React.FC<Paint> = ({ line }) => {
    const { group, row } = SCRATCHPAD_HOVER_ROW;
    return (
        <div style={relativeRectStyle(G.drawer)}>
            <span style={{ ...relativeRectStyle(scratchpadRowRect(group, row)), backgroundColor: line, opacity: 0.18 }} />
            <span
                className="flex justify-end gap-[4%] px-[2%]"
                style={{ ...relativeRectStyle(scratchpadRowActionsRect(group, row)), backgroundColor: SHEET }}
            >
                {[Play, ListPlus, Star, X].map((Icon, index) => <IconSquare key={index} icon={Icon} />)}
            </span>
        </div>
    );
};

/** 第二頁播放歷史：底部那條細紙帶升上來當資訊條，速記簿落到底部；按天分段（今天三首、昨天兩首），頁首寫大號的日子，每首的封面是一張微歪的小相片。 */
const History: React.FC<Paint> = ({ accent, line, outline }) => {
    let index = 2;
    return (
        <div
            data-ponder-scratchpad-history
            style={{ ...relativeRectStyle(G.drawer), backgroundColor: SHEET, boxShadow: '0 12px 32px rgb(0 0 0 / 35%)' }}
        >
            <SheetHead accent={accent} line={line} outline={outline} shape="tri" />
            {SCRATCHPAD_GROUP_SIZES.map((size, group) => (
                <React.Fragment key={group}>
                    <span className="flex items-end gap-[4%] pb-[1%] pl-[5%]" style={relativeRectStyle(scratchpadGroupHeaderRect(group))}>
                        <ScratchpadShape kind="tri" size={7} fill={accent} />
                        <Bar width="9%" height="62%" color={line} />
                        <Bar width="20%" height="20%" color={line} opacity={0.6} />
                    </span>
                    {Array.from({ length: size }, (_, row) => (
                        <span key={row} className="flex items-center gap-[5%] pl-[5%] pr-[3%]" style={relativeRectStyle(scratchpadRowRect(group, row))}>
                            <span
                                className="flex h-[84%] shrink-0 flex-col p-[2px] pb-[5px]"
                                style={{ aspectRatio: '44 / 52', backgroundColor: '#ece6d8', transform: `rotate(${[-2.2, 1.4, -0.6, 2, -1.5][(index + row) % 5]}deg)` }}
                            >
                                <span className="w-full flex-1" style={{ backgroundColor: coverColor(accent, index++), filter: 'sepia(0.42)' }} />
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col gap-[10%]">
                                <Bar width={`${40 + (index * 13) % 30}%`} height="7px" color={line} opacity={0.95} />
                                <span className="flex items-center gap-[4%]">
                                    <Bar width="46%" height="5px" color={line} opacity={0.5} />
                                    <Bar width="14%" height="5px" color={line} opacity={0.75} />
                                </span>
                            </span>
                        </span>
                    ))}
                </React.Fragment>
            ))}
            <PanelSlims accent={accent} line={line} outline={outline} pages={['chev', 'circle']} />
        </div>
    );
};

/** 整頁上的一張筆記本卡：封面在上，下面紅頁邊線、歌名、斜體的歌手。 */
const CanvasCard: React.FC<Paint & { group: number; slot: number; index: number; selected?: boolean }> = ({ group, slot, index, selected, accent }) => (
    <span
        style={{
            ...relativeRectStyle(scratchpadCanvasSlotRect(group, slot)),
            backgroundColor: '#efe9dc',
            boxShadow: selected ? `0 0 0 1px ${INK}, 0 0 0 4px ${PAPER}, 0 0 0 5px ${INK}` : '0 6px 14px rgb(0 0 0 / 35%)',
        }}
    >
        <span className="absolute inset-x-0 top-0 flex h-[62%] items-center justify-center" style={{ backgroundColor: coverColor(accent, index) }}>
            <Music2 className="h-[30%] w-auto opacity-40" />
        </span>
        <span className="absolute bottom-0 left-[11%] top-[62%] w-[2px]" style={{ backgroundColor: `color-mix(in srgb, ${accent} 55%, transparent)` }} />
        <span className="absolute bottom-[10%] left-[18%] right-[8%] flex flex-col gap-[5px]">
            <Bar width={`${50 + (index * 11) % 36}%`} height="6px" color={INK} opacity={0.85} />
            <Bar width={`${34 + (index * 7) % 24}%`} height="4px" color={INK} opacity={0.45} />
        </span>
    </span>
);

/** 整頁第一組卡片的順序（每一項是第幾張封面）。拖過之後第三張到了最前面。 */
const CANVAS_ORDER = Array.from({ length: SCRATCHPAD_CANVAS_GROUP_SIZES[0] }, (_, index) => index);
const REORDERED = (() => {
    const order = [...CANVAS_ORDER];
    const [moved] = order.splice(SCRATCHPAD_DRAG.from, 1);
    order.splice(SCRATCHPAD_DRAG.to, 0, moved);
    return order;
})();

/**
 * 展開整頁：頂上橫貫的資訊條（左端返回鈕、右端這一頁的按鈕），右上角黑三角（問候），兩組各一條組頭（多一顆「選中本組」）
 * 與一排筆記本卡，右邊一列跳到欄與提示，底下兩條細紙帶。firstGroup 是第一組的順序。
 */
const Canvas: React.FC<Paint & { firstGroup: readonly number[] }> = ({ firstGroup, accent, line, outline }) => (
    <div
        data-ponder-scratchpad-canvas
        className="overflow-hidden"
        style={{ ...relativeRectStyle(G.canvas), backgroundColor: 'color-mix(in srgb, var(--st-win) 85%, #000)' }}
    >
        <Band rect={relativeRectStyle(C.band)} accent={accent} shape="circle" big />
        <span className="flex gap-[4%]" style={relativeRectStyle(C.bandActions)}>
            <KButton rect={{ position: 'relative', height: '100%', flex: '1 1 0' }} ink={INK} paper={PAPER} solid icon={ListPlus} label="38%" />
            <KButton rect={{ position: 'relative', height: '100%', flex: '1.3 1 0' }} ink={INK} paper={PAPER} icon={Play} label="44%" />
            <KButton rect={{ position: 'relative', height: '100%', aspectRatio: '1' }} ink={INK} paper={PAPER} icon={Trash2} />
        </span>
        <span style={{ ...relativeRectStyle(C.triangle), backgroundColor: INK, clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />
        <span className="flex justify-end" style={relativeRectStyle(C.greeting)}><Bar width="80%" height="70%" color={PAPER} /></span>
        <span style={{ ...relativeRectStyle(C.collapse), backgroundColor: INK, color: PAPER }} className="flex items-center justify-center">
            <ChevronLeft className="h-[60%] w-auto" />
        </span>
        {SCRATCHPAD_CANVAS_GROUP_SIZES.map((size, group) => (
            <React.Fragment key={group}>
                <span className="flex items-center gap-[1%] px-[0.6%]" style={relativeRectStyle(scratchpadCanvasHeaderRect(group))}>
                    <ScratchpadShape kind="circle" size={9} fill={accent} />
                    <Bar width={group === 0 ? '9%' : '6%'} height="30%" color={line} />
                    <Bar width="4%" height="20%" color={line} opacity={0.55} />
                    <span className="h-[9%] w-[3%]" style={{ backgroundColor: accent }} />
                    <span className="flex-1" />
                    <span className="flex h-[80%] gap-[0.4%]">
                        {[SquareCheck, ListPlus, Star].map((Icon, index) => <IconSquare key={index} icon={Icon} />)}
                    </span>
                </span>
                {Array.from({ length: size }, (_, slot) => (
                    <CanvasCard
                        key={slot}
                        group={group}
                        slot={slot}
                        index={group === 0 ? firstGroup[slot] : SCRATCHPAD_CANVAS_GROUP_SIZES[0] + slot}
                        accent={accent}
                        line={line}
                        outline={outline}
                    />
                ))}
            </React.Fragment>
        ))}
        <span className="flex flex-col gap-[3%]" style={relativeRectStyle(C.side)}>
            <Bar width="34%" height="10px" color={line} opacity={0.45} />
            {[0.9, 0.7, 0.55].map((opacity, index) => (
                <span key={index} className="flex h-[7%] items-center gap-[6%] px-[6%]" style={{ backgroundColor: index === 0 ? `color-mix(in srgb, ${line} 18%, transparent)` : undefined }}>
                    <ScratchpadShape kind="circle" size={6} fill={index === 0 ? accent : line} />
                    <Bar width="56%" height="22%" color={line} opacity={opacity} />
                </span>
            ))}
            <span className="flex-1" />
            {[0, 1, 2, 3].map(index => (
                <span key={index} className="flex h-[4%] items-center gap-[6%] px-[6%]">
                    <ScratchpadShape kind="circle" size={5} fill={accent} />
                    <Bar width={`${30 + index * 8}%`} height="30%" color={line} opacity={0.6} />
                </span>
            ))}
        </span>
        {[C.slimUpper, C.slimLower].map((rect, index) => (
            <span key={index} className="flex items-center gap-[1%] pl-[13%]" style={{ ...relativeRectStyle(rect), backgroundColor: PAPER, borderTop: `2px solid ${accent}`, boxSizing: 'border-box' }}>
                <ScratchpadShape kind={index === 0 ? 'tri' : 'chev'} size={9} fill={accent} />
                <Bar width="8%" height="30%" color={INK} opacity={0.85} />
                <Bar width="6%" height="22%" color={INK} opacity={0.5} />
            </span>
        ))}
    </div>
);

/** 框選：螢幕方向的框、框住的兩張描一圈紙色的粗框，它們旁邊浮出一塊墨色的板：「已選 2 首」、對它們的三顆（入隊、加入歌單、移出）和取消選擇。 */
const CanvasSelected: React.FC<Paint> = ({ accent }) => (
    <div style={relativeRectStyle(G.canvas)}>
        <span style={{ ...relativeRectStyle(C.marquee), border: `1.5px solid ${accent}`, backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)` }} />
        {SCRATCHPAD_SELECTED.slots.map(slot => (
            <span
                key={slot}
                style={{ ...relativeRectStyle(scratchpadCanvasSlotRect(SCRATCHPAD_SELECTED.group, slot)), boxShadow: `0 0 0 1px ${INK}, 0 0 0 4px ${PAPER}, 0 0 0 5px ${INK}` }}
            />
        ))}
        <span
            data-ponder-scratchpad-selection
            className="flex items-center gap-[2%] px-[1.5%]"
            style={{ ...relativeRectStyle(C.menu), backgroundColor: INK, color: PAPER, boxShadow: '0 8px 20px rgb(0 0 0 / 40%)' }}
        >
            <Bar width="12%" height="22%" color={accent} opacity={0.95} />
            {[ListPlus, Star, Trash2].map((Icon, index) => (
                <span key={index} className="flex h-[66%] flex-1 items-center justify-center gap-[8%]" style={{ boxShadow: `inset 0 0 0 1.5px ${PAPER}` }}>
                    <Icon className="h-[56%] w-auto shrink-0 opacity-85" />
                    <Bar width="40%" height="16%" color={PAPER} opacity={0.75} />
                </span>
            ))}
            <span className="h-[62%]"><IconSquare icon={X} /></span>
        </span>
    </div>
);

const PonderScratchpadSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => {
    const paint = { accent, line, outline };
    return (
        <div className="absolute inset-0 overflow-hidden" data-ponder-scratchpad-structure>
            <PonderSurfaceBase registerStateNode={registerStateNode}>
                <WallPage {...paint} />
            </PonderSurfaceBase>

            <PonderSurfaceStateLayer state="card-hover" registerStateNode={registerStateNode}>
                <CardHover {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="collected" registerStateNode={registerStateNode}>
                <Collected {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="drawer" registerStateNode={registerStateNode}>
                <Drawer {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="row-hover" registerStateNode={registerStateNode}>
                <RowHover {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="history" registerStateNode={registerStateNode}>
                <History {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="canvas" registerStateNode={registerStateNode}>
                <Canvas firstGroup={CANVAS_ORDER} {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="canvas-reordered" registerStateNode={registerStateNode} replaces="canvas">
                <Canvas firstGroup={REORDERED} {...paint} />
            </PonderSurfaceStateLayer>
            <PonderSurfaceStateLayer state="canvas-selected" registerStateNode={registerStateNode}>
                <CanvasSelected {...paint} />
            </PonderSurfaceStateLayer>
        </div>
    );
};

export default {
    scratchpad: PonderScratchpadSurface,
} satisfies PonderSurfaceDeclarations;
