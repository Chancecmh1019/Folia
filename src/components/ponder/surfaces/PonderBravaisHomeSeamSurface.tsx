import React from 'react';
import {
    Blinds,
    BrickWall,
    CircleHelp,
    Compass,
    Crosshair,
    DiscAlbum,
    Disc3,
    EyeOff,
    Folder,
    FolderPlus,
    FolderTree,
    FoldHorizontal,
    Heart,
    ListFilter,
    ListMusic,
    MicVocal,
    MonitorPlay,
    MoreHorizontal,
    PanelsTopLeft,
    Plug,
    Radio,
    RadioTower,
    RefreshCw,
    Search,
    Settings,
    Settings2,
    Shuffle,
    Sparkles,
    Volume2,
    X,
    type LucideIcon,
} from 'lucide-react';
import type { PonderRelativeRect } from '../../../types/ponder';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from './PonderSurfaceStateLayer';
import { relativeRectStyle } from './relativeRectStyle';
import {
    BRAVAIS_HOME_DOCK,
    BRAVAIS_HOME_DOCK_GUEST,
    BRAVAIS_HOME_DOCK_STAGE,
    BRAVAIS_HOME_GROUP_ROWS,
    BRAVAIS_HOME_SEAM_GEOMETRY as H,
    BRAVAIS_SEAM_WIDTHS,
    BRAVAIS_SEARCH_SEAM_GEOMETRY as S,
    BRAVAIS_TOOLS_GEOMETRY as T,
    bravaisSeamRect,
} from './ponderBravaisSeamGeometry';
import {
    BRAVAIS_SEAM_INK,
    BRAVAIS_SEAM_POPUP,
    BravaisWall,
    HorizontalGlyphs,
    SeamIcon,
    SeamPaper,
    TextBar,
    VerticalGlyphs,
    WallToolsButton,
    type BravaisSeamColors,
} from './ponderBravaisSeamParts';

// src/components/ponder/surfaces/PonderBravaisHomeSeamSurface.tsx
// bravais 首頁：牆從中間裂開一道 272px 的寬資訊條（視口 ≥ 1100px 時的樣子），分兩欄。左欄是書背：「書庫」、摺疊、
// 豎排的一級頁籤（全名），底部是賬戶頭像與 app 工具一列（搜尋、設定、佇列、⋯）；右欄是目錄頁：章名（當前頁籤）、
// 目錄式的二級切換、「直達」、貼著底的「本頁工具」。沒登入時賬戶入口是橫跨兩欄的腰封。更窄的視窗退回 120px 的窄縫，
// 這裡不畫。位置一律來自 ponderBravaisSeamGeometry，和 bravaisSeam.target.ts 的錨點是同一組數。
//
// 結果層都是「整面重畫、替換上一屏」：縫換檔時牆的兩半要跟著讓位，只疊一層新縫的話舊牆還露在兩邊。
// 「⋯」選單也畫進它那一屏裡，而不是疊加層 —— 疊加層在一章裡開啟就收不回去了。
// 右下角的牆面工具按鈕在最上面單獨一層，不隨換屏淡出；工具面板是疊在它上面的結果層。

type PonderBravaisHomeSeamSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

// 一級頁籤是首頁兩級頁籤的組：Folia、當前線上音源、本地、Navidrome（西文的兩個字小一號）。
const TAB_GLYPHS = [3, 2, 2, 4] as const;
const SMALL_TABS: readonly number[] = [0, 3];
const ONLINE_TAB = 1;
const LOCAL_TAB = 2;

/** 一行：圖示 + 幾個字的名字。 */
type Labelled = readonly [icon: LucideIcon, glyphs: number];

/** 目錄（二級切換）：線上頁籤是歌單、推薦、探索、專輯；本地是資料夾、專輯、藝術家。 */
const ONLINE_SECTIONS: readonly LucideIcon[] = [ListMusic, Radio, Compass, DiscAlbum];
const LOCAL_SECTIONS: readonly LucideIcon[] = [Folder, DiscAlbum, MicVocal];
/** 直達：線上是我喜歡的音樂、私人 FM；本地是全部歌曲。 */
const ONLINE_JUMPS: readonly Labelled[] = [[Heart, 6], [RadioTower, 4]];
const LOCAL_JUMPS: readonly Labelled[] = [[ListMusic, 4]];
/**
 * 本頁工具：「過濾當前頁」「有限牆模式」排在最前，後面是這一頁籤自己的動作（線上的歌單頁沒有別的；本地：目錄、匯入資料夾、重新整理）。
 * 行數與幾何表的 BRAVAIS_HOME_PAGE_TOOL_ROWS 相同。
 */
const ONLINE_PAGE_TOOLS: readonly Labelled[] = [[ListFilter, 5], [BrickWall, 5]];
const LOCAL_PAGE_TOOLS: readonly Labelled[] = [[ListFilter, 5], [BrickWall, 5], [FolderTree, 2], [FolderPlus, 5], [RefreshCw, 2]];

type HomeSeamOptions = {
    tab: number;
    /** 本地頁籤：目錄換成本地的三行，直達換成全部歌曲，本頁工具多出目錄、匯入資料夾。 */
    local?: boolean;
    stage?: boolean;
    filtering?: boolean;
    popup?: 'menu';
    /** 沒登入：頭像換成橫跨兩欄的腰封，工具列和本頁工具都讓到腰封上面。 */
    guest?: boolean;
};

/** 小節名（直達、本頁工具）：幾個字 + 一道向右延伸的細線。 */
const GroupCaption: React.FC<{ glyphs: number; outline: string }> = ({ glyphs, outline }) => (
    <span className="flex items-center gap-[6%] px-[6%]">
        <HorizontalGlyphs count={glyphs} height="50%" color={BRAVAIS_SEAM_INK} opacity={0.5} />
        <span className="h-px flex-1" style={{ backgroundColor: outline }} />
    </span>
);

/** 目錄頁裡的一組：小節名一行，下面每項一行（圖示 + 名字）。行高與幾何表的 BRAVAIS_HOME_GROUP_ROWS 同一組數。 */
const PageGroup: React.FC<{
    rect: PonderRelativeRect;
    marker: string;
    caption: number;
    rows: readonly Labelled[];
    colors: BravaisSeamColors;
}> = ({ rect, marker, caption, rows, colors }) => (
    <div
        {...{ [marker]: true }}
        className="grid"
        style={{
            ...relativeRectStyle(rect),
            gridTemplateRows: `${BRAVAIS_HOME_GROUP_ROWS.caption}fr repeat(${rows.length}, ${BRAVAIS_HOME_GROUP_ROWS.row}fr)`,
        }}
    >
        <GroupCaption glyphs={caption} outline={colors.outline} />
        {rows.map(([Icon, glyphs], index) => (
            <span key={index} className="my-[1px] flex items-center gap-[7%] rounded-[8px] px-[6%]">
                <Icon className="h-3 w-3 shrink-0 opacity-75" />
                <HorizontalGlyphs count={glyphs} height="36%" color={BRAVAIS_SEAM_INK} opacity={0.72} />
            </span>
        ))}
    </div>
);

/** 書背：「書庫」、摺疊、豎排頁籤（全名，選中的是一塊實底）。 */
const SpineTop: React.FC<{ tab: number; outline: string }> = ({ tab, outline }) => (
    <>
        <span data-ponder-bravais-home-spine style={{ ...relativeRectStyle(H.spine), boxShadow: `inset -1px 0 0 ${outline}` }} />
        <span style={{ ...relativeRectStyle(H.spineHead), backgroundColor: outline }} />
        <span className="flex justify-center" style={relativeRectStyle(H.title)}>
            <HorizontalGlyphs count={2} height="70%" color={BRAVAIS_SEAM_INK} opacity={0.95} />
        </span>
        <SeamIcon rect={H.fold} icon={FoldHorizontal} marker="data-ponder-bravais-fold" />

        <div data-ponder-bravais-tabs style={relativeRectStyle(H.tabs)} />
        {H.tab.slice(0, TAB_GLYPHS.length).map((rect, index) => {
            const active = index === tab;
            return (
                <span
                    key={index}
                    data-ponder-bravais-tab={index}
                    data-active={active || undefined}
                    className="flex items-center justify-center rounded-[10px]"
                    style={{ ...relativeRectStyle(rect), backgroundColor: active ? 'rgba(255,255,255,0.13)' : undefined }}
                >
                    <VerticalGlyphs count={TAB_GLYPHS[index]} size={SMALL_TABS.includes(index) ? '8px' : '12px'} gap="2px" color={BRAVAIS_SEAM_INK} opacity={active ? 1 : 0.5} />
                </span>
            );
        })}
    </>
);

/** 目錄頁上半：章名、目錄式的二級切換、直達。 */
const ContentsTop: React.FC<{ colors: BravaisSeamColors; local: boolean }> = ({ colors, local }) => {
    const { accent, outline } = colors;
    const sections = local ? LOCAL_SECTIONS : ONLINE_SECTIONS;
    return (
        <>
            <span data-ponder-bravais-home-contents style={relativeRectStyle(H.contents)} />
            <span className="flex items-center border-b px-[6%]" style={{ ...relativeRectStyle(H.heading), borderColor: outline }}>
                <HorizontalGlyphs count={2} height="56%" color={BRAVAIS_SEAM_INK} opacity={0.95} />
            </span>
            {/* 一項一行：序號、全名、圖示；選中的那行是強調色、淡底。 */}
            <div data-ponder-bravais-sections className="contents">
                {sections.map((Icon, index) => {
                    const active = index === 0;
                    return (
                        <span
                            key={index}
                            data-ponder-bravais-section={index}
                            className="grid items-center rounded-[8px] px-[5%]"
                            style={{
                                ...relativeRectStyle(H.section[index]),
                                gridTemplateColumns: '20% 1fr 12%',
                                color: active ? accent : undefined,
                                backgroundColor: active ? 'rgba(255,255,255,0.07)' : undefined,
                            }}
                        >
                            <span className="text-[7px] font-bold tabular-nums" style={{ opacity: active ? 1 : 0.55 }}>{String(index + 1).padStart(2, '0')}</span>
                            <HorizontalGlyphs count={2} height="42%" color={active ? accent : BRAVAIS_SEAM_INK} opacity={active ? 0.95 : 0.6} />
                            <Icon className="h-3 w-3 justify-self-end" style={{ opacity: active ? 1 : 0.5 }} />
                        </span>
                    );
                })}
            </div>
            <PageGroup
                rect={local ? H.shortcuts : H.shortcutsOnline}
                marker="data-ponder-bravais-shortcuts"
                caption={2}
                rows={local ? LOCAL_JUMPS : ONLINE_JUMPS}
                colors={colors}
            />
        </>
    );
};

const HomeSeam: React.FC<{ colors: BravaisSeamColors; options: HomeSeamOptions }> = ({ colors, options }) => {
    const { accent, line, outline } = colors;
    const dock = options.guest ? BRAVAIS_HOME_DOCK_GUEST : options.stage ? BRAVAIS_HOME_DOCK_STAGE : BRAVAIS_HOME_DOCK;
    const local = Boolean(options.local);
    const pageToolsRect = local ? H.pageTools : options.guest ? H.pageToolsGuest : H.pageToolsOnline;
    return (
        <SeamPaper rect={bravaisSeamRect('home')} outline={outline} marker="data-ponder-bravais-home-seam">
            <SpineTop tab={options.tab} outline={outline} />
            <ContentsTop colors={colors} local={local} />

            {options.filtering && (
                <div data-ponder-bravais-filter className="flex items-center gap-[6%] border-b-2 px-[4%]" style={{ ...relativeRectStyle(H.filter), borderColor: accent }}>
                    <ListFilter className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} />
                    <HorizontalGlyphs count={4} height="30%" color={BRAVAIS_SEAM_INK} opacity={0.95} />
                    <span className="ml-auto text-[8px] opacity-60">3</span>
                </div>
            )}
            <PageGroup
                rect={pageToolsRect}
                marker="data-ponder-bravais-page-tools"
                caption={4}
                rows={local ? LOCAL_PAGE_TOOLS : ONLINE_PAGE_TOOLS}
                colors={colors}
            />

            {/* 賬戶入口：登入了是工具列上面一顆頭像（下面一道短線）；沒登入是橫跨兩欄的腰封。 */}
            {options.guest ? (
                <div
                    data-ponder-bravais-obi
                    className="flex items-center gap-[5%] px-[6%]"
                    style={{
                        ...relativeRectStyle(dock.account),
                        background: `repeating-linear-gradient(-45deg, transparent 0 7px, rgba(255,255,255,0.07) 7px 8px), ${accent}`,
                        boxShadow: 'inset 0 1px 0 rgba(0,0,0,0.22), inset 0 -1px 0 rgba(0,0,0,0.22)',
                        color: 'rgba(9,9,11,0.85)',
                    }}
                >
                    <span className="flex aspect-square h-[60%] shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(9,9,11,0.16)' }}>
                        <Plug className="h-[55%] w-[55%]" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
                        <TextBar width="62%" color="rgba(9,9,11,0.78)" className="h-1.5" />
                        <TextBar width="44%" color="rgba(9,9,11,0.5)" className="h-1" />
                    </span>
                </div>
            ) : (
                <div data-ponder-bravais-account className="flex flex-col items-center justify-between" style={relativeRectStyle(dock.account)}>
                    <span className="flex aspect-square h-[85%] items-center justify-center rounded-full text-[8px] font-bold" style={{ backgroundColor: line, boxShadow: `0 0 0 1px ${outline}` }}>p</span>
                    <span className="h-px w-[40%]" style={{ backgroundColor: outline }} />
                </div>
            )}

            <div data-ponder-bravais-tools style={relativeRectStyle(dock.tools)} />
            {/* 舞臺開著時工具列最上面多一顆「舞臺」，下面四顆不動。 */}
            {options.stage && <SeamIcon rect={dock.stage} icon={MonitorPlay} marker="data-ponder-bravais-stage-row" />}
            <SeamIcon rect={dock.search} icon={Search} marker="data-ponder-bravais-tool-search" />
            <SeamIcon rect={dock.settings} icon={Settings} marker="data-ponder-bravais-tool-settings" />
            <SeamIcon rect={dock.queue} icon={PanelsTopLeft} marker="data-ponder-bravais-tool-queue" />
            <SeamIcon rect={dock.more} icon={MoreHorizontal} marker="data-ponder-bravais-tool-more" pressed={options.popup === 'menu'} accent={accent} outline={outline} />
            <span style={{ ...relativeRectStyle(dock.footRule), backgroundColor: outline }} />

            {options.popup === 'menu' && (
                <div
                    data-ponder-bravais-menu
                    className="flex flex-col justify-evenly rounded-[10px] px-[5%]"
                    style={{ ...relativeRectStyle(H.menuPopup), backgroundColor: BRAVAIS_SEAM_POPUP, boxShadow: `0 0 0 1px ${outline}, 0 10px 30px rgba(0,0,0,0.5)` }}
                >
                    {/* 沒排進本頁工具的項在前（管理隱藏……），一道分隔線，app 級的去處在後（回到播放頁）。 */}
                    <span className="flex items-center gap-[6%]">
                        <EyeOff className="h-3 w-3 shrink-0 opacity-75" />
                        <TextBar width="46%" color={line} className="h-1" />
                    </span>
                    <span className="h-px w-full" style={{ backgroundColor: outline }} />
                    <span className="flex items-center gap-[6%]">
                        <Disc3 className="h-3 w-3 shrink-0 opacity-75" />
                        <TextBar width="56%" color={line} className="h-1" />
                    </span>
                </div>
            )}
        </SeamPaper>
    );
};

/** 搜尋態：⌕ 把首頁資訊條換成完整寬度（300px）的帶框搜尋框；和過濾的漏斗 + 下劃線是兩個樣子。 */
const SearchSeam: React.FC<{ colors: BravaisSeamColors }> = ({ colors }) => {
    const { accent, line, outline } = colors;
    return (
        <SeamPaper rect={bravaisSeamRect('full')} outline={outline} marker="data-ponder-bravais-search-seam">
            <div className="flex items-center gap-[3%]" style={relativeRectStyle(S.crumbs)}>
                <HorizontalGlyphs count={2} height="46%" color={BRAVAIS_SEAM_INK} />
                <span className="text-[9px] opacity-50">›</span>
                <HorizontalGlyphs count={2} height="46%" color={BRAVAIS_SEAM_INK} />
                <span className="ml-auto"><TextBar width="40px" color={line} className="h-1" opacity={0.6} /></span>
            </div>
            <div data-ponder-bravais-search-box className="flex items-center gap-[4%] rounded-[10px] border px-[4%]" style={{ ...relativeRectStyle(S.box), borderColor: accent }}>
                <Search className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <TextBar width="56%" color={line} className="h-1.5" />
                <X className="ml-auto h-3 w-3 shrink-0 opacity-55" />
            </div>
            <div className="flex flex-col gap-[14%]" style={relativeRectStyle(S.hint)}>
                <TextBar width="94%" color={line} className="h-1" opacity={0.55} />
                <TextBar width="70%" color={line} className="h-1" opacity={0.55} />
            </div>
            <span className="flex items-center justify-center gap-[8%] rounded-full" style={{ ...relativeRectStyle(S.submit), backgroundColor: accent }}>
                <Search className="h-3 w-3" style={{ color: 'rgba(9,9,11,0.85)' }} />
                <TextBar width="30%" color="rgba(9,9,11,0.7)" className="h-1" />
            </span>
        </SeamPaper>
    );
};

/** 一屏首頁：兩半牆加中間那道縫。 */
const HomeView: React.FC<{ colors: BravaisSeamColors; options: HomeSeamOptions; wall?: 'a' | 'b' }> = ({ colors, options, wall = 'a' }) => (
    <>
        <BravaisWall
            colors={colors}
            seamWidth={BRAVAIS_SEAM_WIDTHS.home}
            variant={wall}
            // 過濾中牆退化為以縫為中心的有限拼貼：離縫最近的幾張還在，其餘翻成牆面。
            keep={options.filtering ? { left: [0, 4], right: [0, 5] } : undefined}
        />
        <HomeSeam colors={colors} options={options} />
    </>
);

const ToolsPanel: React.FC<{ colors: BravaisSeamColors }> = ({ colors }) => {
    const { accent, line, outline } = colors;
    return (
        <div
            data-ponder-bravais-tools-panel
            className="rounded-[14px] border"
            style={{ ...relativeRectStyle(T.panel), borderColor: outline, backgroundColor: 'rgb(24,24,27)', boxShadow: '0 16px 40px rgba(0,0,0,0.5)' }}
        >
            {/* 一排純圖示的一次性動作：定位正在播放、打亂佇列、生成主題、播放佇列、前往 Lattice、前往播放頁。 */}
            <div data-ponder-bravais-tools-quick className="grid grid-cols-6 gap-[3%]" style={relativeRectStyle(T.quick)}>
                {[Crosshair, Shuffle, Sparkles, ListMusic, PanelsTopLeft, Disc3].map((Icon, index) => (
                    <span key={index} className="flex items-center justify-center rounded-[8px]" style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
                        <Icon className="h-3.5 w-3.5 opacity-80" />
                    </span>
                ))}
            </div>
            {/* 音量：和播放條上的是同一份。 */}
            <div data-ponder-bravais-tools-volume className="flex items-center gap-[5%]" style={relativeRectStyle(T.volume)}>
                <Volume2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="relative h-1.5 flex-1 rounded-full" style={{ backgroundColor: line }}>
                    <span className="absolute inset-y-0 left-0 w-[64%] rounded-full" style={{ backgroundColor: accent }} />
                </span>
                <span className="text-[8px] opacity-55">64%</span>
            </div>
            {/* 牆面外觀：透光（三檔輪換）、疊色、開燈 / 關燈。 */}
            <div data-ponder-bravais-tools-appearance className="flex flex-col justify-between" style={relativeRectStyle(T.appearance)}>
                <TextBar width="32%" color={line} className="h-1" opacity={0.55} />
                <span className="flex items-center gap-[5%]">
                    <Blinds className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <TextBar width="34%" color={line} className="h-1.5" />
                    <span className="ml-auto rounded-full px-[4%] py-[1%] text-[8px]" style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>· · ·</span>
                </span>
                <span className="flex items-center gap-[5%]">
                    <span className="h-3.5 w-3.5 shrink-0 rounded-[4px] border" style={{ borderColor: outline }} />
                    <TextBar width="40%" color={line} className="h-1.5" />
                    <span className="ml-auto h-3 w-6 rounded-full" style={{ backgroundColor: accent, opacity: 0.6 }} />
                </span>
                <span className="flex items-center justify-between rounded-full border px-[6%] py-[2%]" style={{ borderColor: outline }}>
                    <span className="text-[8px] opacity-70">ON</span>
                    <span className="text-[8px] opacity-35">OFF</span>
                </span>
            </div>
            {/* 快捷鍵說明在右下角。 */}
            <CircleHelp className="absolute bottom-[3%] right-[5%] h-3.5 w-3.5 opacity-50" />
        </div>
    );
};

const PonderBravaisHomeSeamSurface: React.FC<PonderBravaisHomeSeamSurfaceProps> = ({ accent, line, outline, registerStateNode }) => {
    const colors = { accent, line, outline };
    return (
        <div className="absolute inset-0 overflow-hidden" data-ponder-bravais-home-structure>
            <PonderSurfaceBase registerStateNode={registerStateNode}>
                <HomeView colors={colors} options={{ tab: ONLINE_TAB }} />
            </PonderSurfaceBase>

            {/* 換頁籤：整條資訊條翻一次，牆整面換成本地那一頁（同樣的格子，換一批磁貼）。 */}
            <PonderSurfaceStateLayer state="home-local" registerStateNode={registerStateNode} replaces>
                <HomeView colors={colors} options={{ tab: LOCAL_TAB, local: true }} wall="b" />
            </PonderSurfaceStateLayer>

            <PonderSurfaceStateLayer state="menu-open" registerStateNode={registerStateNode} replaces>
                <HomeView colors={colors} options={{ tab: ONLINE_TAB, popup: 'menu' }} />
            </PonderSurfaceStateLayer>

            <PonderSurfaceStateLayer state="stage-on" registerStateNode={registerStateNode} replaces>
                <HomeView colors={colors} options={{ tab: ONLINE_TAB, stage: true }} />
            </PonderSurfaceStateLayer>

            <PonderSurfaceStateLayer state="filtering" registerStateNode={registerStateNode} replaces>
                <HomeView colors={colors} options={{ tab: ONLINE_TAB, filtering: true }} />
            </PonderSurfaceStateLayer>

            {/* 沒登入：頭像換成橫跨書背和目錄頁的腰封，工具列與本頁工具讓到它上面。 */}
            <PonderSurfaceStateLayer state="guest" registerStateNode={registerStateNode} replaces>
                <HomeView colors={colors} options={{ tab: ONLINE_TAB, guest: true }} />
            </PonderSurfaceStateLayer>

            {/* 搜尋態：縫展開成完整寬度，牆的兩半跟著讓開。 */}
            <PonderSurfaceStateLayer state="search-open" registerStateNode={registerStateNode} replaces>
                <BravaisWall colors={colors} seamWidth={BRAVAIS_SEAM_WIDTHS.full} />
                <SearchSeam colors={colors} />
            </PonderSurfaceStateLayer>

            {/* 工具按鈕不隨換屏淡出：它是牆上的浮層控制元件，和縫是哪一檔無關。 */}
            <PonderSurfaceStateLayer state="tools-chrome" registerStateNode={registerStateNode} visible>
                <WallToolsButton rect={T.button} icon={Settings2} outline={outline} />
            </PonderSurfaceStateLayer>

            <PonderSurfaceStateLayer state="tools-open" registerStateNode={registerStateNode}>
                <WallToolsButton rect={T.button} icon={Settings2} outline={outline} pressed />
                <ToolsPanel colors={colors} />
            </PonderSurfaceStateLayer>
        </div>
    );
};

export default PonderBravaisHomeSeamSurface;
