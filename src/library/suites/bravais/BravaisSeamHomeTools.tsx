import React, { useEffect, useRef, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    BrickWall,
    Disc3,
    EyeOff,
    FolderTree,
    ListFilter,
    MonitorPlay,
    MoreHorizontal,
    PanelsTopLeft,
    RefreshCw,
    Search,
    Settings,
} from 'lucide-react';
import type { BravaisHomeEntry, BravaisHomeSeam, BravaisHomeShortcut, BravaisHomeTool, BravaisHomeToolId } from './bravaisHomeModels';
import { BRAVAIS_SPECIAL_ICONS } from './bravaisSpecialIcons';
import { closeBravaisHomePopover, setBravaisHomeOpenRequest, setBravaisHomePopover, useBravaisHomeUiStore } from './bravaisHomeUiStore';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisPopMotion, seamPopAnchorFor } from './bravaisSeamMotion';
import { pickQuickCells, quickBusyIcon, quickPriority } from './bravaisSeamQuickCells';
import { BRAVAIS_PAGE_TOOLS_GAP } from './useBravaisSeamTabsFit';
import type { BravaisSeamMenuItem } from './bravaisSeamModels';

// src/library/suites/bravais/BravaisSeamHomeTools.tsx
// 首頁窄縫底部的工具格。
// fb3（使用者實測）：工具格固定四格——搜尋、設定、播放佇列、「⋯」（窄縫兩列 40px 排成 2×2，書脊上一列 36px）。
// 其餘全部收進「⋯」選單：本頁籤的項在前（目錄、管理隱藏、Navidrome 重新整理，以及本地的匯入資料夾 / 重新整理 / 匯入歌單
// 檔案；當前頁過濾的「過濾當前頁」排在最前），app 級的在後（回到播放頁、舞臺播放器），中間一道分隔線。選單從工具格上方彈出、蓋在導航區上，不推擠別的
// 內容；Esc 或點別處收起。開關類的項（目錄、管理隱藏）在選單裡是 menuitemcheckbox，按下時 aria-checked。
// 書脊（64px）放不下文字選單：一列只有搜尋、設定、佇列與「⋯」；點「⋯」先把縫展開成窄縫，窄縫渲染出來後再開啟選單
// （經 bravaisHomeUiStore 的 openRequest）。
// 各按鈕的 data-bravais-seam-action 仍是工具 id / 選單項 id（用例與探針按它找）。
// 選單開合是彈出動畫（從工具格那一側放大、上移、淡入，收起反過來；降低動效時只淡入淡出，bravaisSeamMotion）。
// 使用者實測（選單透明、與賬戶入口疊字）：根因不是彈出動畫——framer 的 motion.div 保留了 is-home 的不透明底——而是 fb4 給
// 賬戶位加了 position: relative + z-index: 3，工具格（dock）沒有層級，選單的 z-index: 2 只在窄縫這一層裡比，於是被賬戶
// 入口蓋在上面。修法：dock 的層級抬到賬戶位之上（bravaisHome.css）；選單兩側比工具格各寬一些、項不折行。
// 選單開沒開記在 bravaisHomeUiStore 的 popover。
// 直達入口（特殊集合）在窄縫中段放不下時挪進選單（menuShortcuts）：排在最前，圖示 + 全名，與後面的項隔一道分隔線。
// fb11（使用者要求）：舞臺模式開著時（宿主給了 onOpenStagePlayer 且 stageEnabled，即有 stage 這個工具）舞臺入口不再在「⋯」
// 的 app 組裡，而是單獨佔工具格最上面一整行（窄縫裡是圖示 + 短名「舞臺」的一條，寬同兩格；書脊上是一列最上面的一個圖示），
// 下面的 2×2（搜尋、設定 / 佇列、⋯）不變——「⋯」一直在右下角，舞臺關著時工具格與原來完全一樣。單獨一行而不是排成
// 3 + 2：窄縫只有約 100px 寬，三格 40px 放不下；五格兩列會剩一個空洞、「⋯」的位置也會變。舞臺與 grid 首頁那一排的
// 「舞臺」一樣是「去哪兒」，所以帶字。正在用舞臺播放（stageIsActive）時與 grid 一樣只標 data-stage-active，不畫選中態
// （它不是開關，點它總是開啟舞臺）。
// 工具帶 badge（設定：發現新版本）時說明拼進 aria-label / title；窄縫裡工具格下方另起一行可點的說明文字（點它與點那一格相同），
// 書脊上放不下文字，改在圖示右上角畫一個強調色的點。
// 方案 C（2026-11-13 使用者選定，並要求本地頁籤的目錄（資料夾列表）、重新整理、匯入一起提出來）：工具格上面多一組「本頁」格，
// 本頁籤的工具與本地動作按優先順序（bravaisSeamQuickCells：目錄 > 匯入資料夾 > 重新整理 / Navidrome 重新整理 / 探索重新整理 >
// 匯入歌單檔案）直接成格，窄縫最多 2×2 四格、書脊一列最多兩格，放不下的和管理隱藏、過濾當前頁仍在「⋯」裡。本頁一組與
// 下面的 app 級工具格之間一道細線；開關類（目錄）成格時是 aria-pressed 的圖示按鈕。

export const TOOL_ICONS: Record<BravaisHomeToolId, React.ComponentType<{ 'aria-hidden'?: boolean; className?: string }>> = {
    search: Search,
    filter: ListFilter,
    'finite-wall': BrickWall,
    directory: FolderTree,
    'manage-hidden': EyeOff,
    'refresh-navidrome': RefreshCw,
    'refresh-explore': RefreshCw,
    // 進 Lattice（播放佇列）：與 grid 首頁 Grid3D 的 Lattice 入口同一個圖示（home-lattice-pill）。
    queue: PanelsTopLeft,
    player: Disc3,
    stage: MonitorPlay,
    settings: Settings,
};

/** 本頁一組最多幾格：窄縫兩列排兩行，書脊一列兩格。 */
const PAGE_CELLS = { wide: 4, compact: 2 } as const;

/** 本頁一組的候選：本頁籤的工具與本地動作（「⋯」裡原來的兩段），按優先順序挑。 */
type PageCandidate = { id: string; priority?: number } & ({ tool: BravaisHomeTool } | { item: BravaisSeamMenuItem });

const pageCandidates = (home: BravaisHomeSeam, pageTools: readonly BravaisHomeTool[]): PageCandidate[] => [
    ...pageTools.map(tool => ({ id: tool.id, priority: quickPriority(tool.id), tool })),
    ...(home.menu ?? []).map(item => ({ id: item.id, priority: item.priority, item })),
];

/** 本頁一組的佈局：幾列、最多幾格（候選裡能提出來的數與上限取小）。首頁窄縫的高度階梯按它算本頁佔幾行（useBravaisSeamTabsFit）。 */
export const homePageLayout = (home: BravaisHomeSeam, compact: boolean) => {
    const promotable = pageCandidates(home, splitHomeTools(home.tools).page).filter(entry => entry.priority !== undefined).length;
    const columns = compact ? 1 : 2;
    return { columns, cells: Math.min(promotable, compact ? PAGE_CELLS.compact : PAGE_CELLS.wide) };
};

/** 工具格里固定的三格（加「⋯」共四格），按這個順序；舞臺（有時）單獨一行排在最前。 */
const DOCK_TOOLS: readonly BravaisHomeToolId[] = ['stage', 'search', 'settings', 'queue'];
/** 「⋯」裡分隔線之後的 app 級入口。 */
const APP_TOOLS: ReadonlySet<BravaisHomeToolId> = new Set(['player']);

/** 把工具分成工具格里的（固定順序）、「⋯」裡本頁籤的、「⋯」裡 app 級的（後兩組保持原順序）。 */
export const splitHomeTools = (tools: readonly BravaisHomeTool[]) => ({
    dock: DOCK_TOOLS.flatMap(id => tools.filter(tool => tool.id === id)),
    page: tools.filter(tool => !DOCK_TOOLS.includes(tool.id) && !APP_TOOLS.has(tool.id)),
    app: tools.filter(tool => APP_TOOLS.has(tool.id)),
});

const BravaisSeamHomeTools: React.FC<{
    home: BravaisHomeSeam;
    compact: boolean;
    onExpand: () => void;
    /** 中段放不下、挪進選單的直達入口（在中段時為 null）。 */
    menuShortcuts?: readonly BravaisHomeShortcut[] | null;
    onOpenShortcut?: (shortcut: BravaisHomeShortcut) => void;
    /** 一起挪進選單的動作入口（在中段時為 null），排在直達入口後面。 */
    menuEntries?: readonly BravaisHomeEntry[] | null;
    /** 本頁一組最多畫幾格（豎的窄縫按高度階梯、橫條按寬度階梯給；不給時畫滿上限）。 */
    pageLimit?: number;
    /** 工具格下面不畫提示文字、只在圖示上點一個小點（書脊與寬資訊條的書背：76px 放不下一行字）。 */
    noticeDot?: boolean;
}> = ({ home, compact, onExpand, menuShortcuts, onOpenShortcut, menuEntries, pageLimit: limit, noticeDot = compact }) => {
    const menuOpen = useBravaisHomeUiStore(state => state.popover === 'menu');
    const dockRef = useRef<HTMLDivElement>(null);
    const moreRef = useRef<HTMLButtonElement>(null);
    const request = useBravaisHomeUiStore(state => state.openRequest);
    const { dock, page: pageTools, app } = splitHomeTools(home.tools);
    const notice = dock.find(tool => tool.badge);
    const layout = homePageLayout(home, compact);
    const pageLimit = limit === undefined ? layout.cells : Math.min(layout.cells, limit);
    const { promoted: pageCells, rest } = pickQuickCells(pageCandidates(home, pageTools), pageLimit);
    const page = rest.flatMap(entry => ('tool' in entry ? [entry.tool] : []));
    const local = rest.flatMap(entry => ('item' in entry ? [entry.item] : []));
    const jumps = menuShortcuts ?? [];
    const entries = menuEntries ?? [];
    const hasMenu = jumps.length > 0 || entries.length > 0 || page.length > 0 || local.length > 0 || app.length > 0;
    const open = menuOpen && hasMenu && !compact;
    // 橫的資訊條在視口上半時選單往下彈（工具格一直掛著，dockRef 在開啟選單的那次渲染裡已經有值）。
    const pop = bravaisPopMotion(seamPopAnchorFor(dockRef.current), useBravaisReducedTransitions());

    // 方案 C：本頁的項提成格子以後「⋯」可能整個不畫；選單開著時「⋯」沒了，把開著的狀態一起收掉，免得「⋯」再出現時
    // 選單自己彈出來。
    useEffect(() => {
        if (!hasMenu && menuOpen) closeBravaisHomePopover('menu');
    }, [hasMenu, menuOpen]);

    // 書脊上點了「⋯」：縫展開成窄縫後在這裡把它開啟。
    useEffect(() => {
        if (compact || request === null) return;
        setBravaisHomeOpenRequest(null);
        setBravaisHomePopover(request);
    }, [compact, request]);

    // 解除安裝時收起自己開著的選單，下次掛載不帶著舊的開合。只收「這個例項開著的」：書脊翻成窄縫時新例項先掛上、經
    // openRequest 開啟選單，舊的書脊例項後解除安裝，它沒開過選單，不能把新開的收掉。
    const shownRef = useRef(false);
    shownRef.current = open;
    useEffect(() => () => {
        if (shownRef.current) closeBravaisHomePopover('menu');
    }, []);

    // 選單開著時點別處收起（縫裡、牆上都算）。
    useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && dockRef.current?.contains(event.target)) return;
            closeBravaisHomePopover('menu');
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [open]);

    // 選單開著時 Esc 先收起它（preventDefault 讓牆的 Esc 階梯跳過這次按鍵）。
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        closeBravaisHomePopover('menu');
        // 選單要放完收起動畫才解除安裝：焦點在選單裡的話先交回「⋯」，不跟著解除安裝的選單丟掉。
        if (event.target instanceof Node && !moreRef.current?.contains(event.target)) moreRef.current?.focus({ preventScroll: true });
    };

    const runItem = (run: () => void) => {
        closeBravaisHomePopover('menu');
        run();
    };

    const onMore = () => {
        if (compact) {
            setBravaisHomeOpenRequest('menu');
            onExpand();
            return;
        }
        setBravaisHomePopover(menuOpen ? null : 'menu');
    };

    const menuTool = (tool: BravaisHomeTool) => {
        const Icon = TOOL_ICONS[tool.id];
        const toggle = tool.pressed !== undefined;
        return (
            <button key={tool.id} type="button" role={toggle ? 'menuitemcheckbox' : 'menuitem'} aria-checked={toggle ? tool.pressed : undefined}
                disabled={tool.disabled} data-bravais-seam-action={tool.id} className={`is-tool${tool.pressed ? ' is-pressed' : ''}`}
                onClick={() => runItem(tool.run)}>
                <Icon aria-hidden className={tool.busy ? 'animate-spin' : undefined} />{tool.label}
            </button>
        );
    };

    const pageToolCell = (tool: BravaisHomeTool) => {
        const Icon = tool.busy ? quickBusyIcon(TOOL_ICONS[tool.id]) : TOOL_ICONS[tool.id];
        return (
            <button key={tool.id} type="button" className={`bravais-seam-icon${tool.pressed ? ' is-pressed' : ''}`} data-bravais-seam-action={tool.id}
                aria-label={tool.label} aria-pressed={tool.pressed} title={tool.label} disabled={tool.disabled} onClick={() => runItem(tool.run)}>
                <Icon aria-hidden className={tool.busy ? 'animate-spin' : undefined} />
            </button>
        );
    };
    const pageItemCell = (item: BravaisSeamMenuItem) => {
        const Icon = item.busy ? quickBusyIcon(item.icon ?? MoreHorizontal) : item.icon ?? MoreHorizontal;
        return (
            <button key={item.id} type="button" className="bravais-seam-icon" data-bravais-seam-action={item.id}
                aria-label={item.label} title={item.label} disabled={item.disabled} onClick={() => runItem(item.run)}>
                <Icon aria-hidden className={item.busy ? 'animate-spin' : undefined} />
            </button>
        );
    };

    return (
        <div ref={dockRef} className="bravais-seam-dock" onKeyDown={onKeyDown}>
            <AnimatePresence>
                {open && (
                    <motion.div key="menu" className="bravais-seam-menu is-home" role="menu" aria-label={home.menuLabel} data-bravais-seam-menu {...pop}>
                        {jumps.map(shortcut => {
                            const Icon = BRAVAIS_SPECIAL_ICONS[shortcut.special];
                            return (
                                <button key={shortcut.special} type="button" role="menuitem" className="is-shortcut"
                                    data-bravais-seam-action={`shortcut-${shortcut.special}`} data-bravais-shortcut={shortcut.special}
                                    onClick={() => runItem(() => (onOpenShortcut ? onOpenShortcut(shortcut) : shortcut.open()))}>
                                    <Icon aria-hidden />{shortcut.label}
                                </button>
                            );
                        })}
                        {entries.map(entry => (
                            <button key={entry.id} type="button" role="menuitem" className="is-shortcut" data-bravais-seam-action={entry.id}
                                onClick={() => runItem(entry.run)}>
                                <entry.icon aria-hidden />{entry.label}
                            </button>
                        ))}
                        {jumps.length + entries.length > 0 && (page.length > 0 || local.length > 0 || app.length > 0) && <div className="bravais-seam-menu-rule" role="separator" />}
                        {page.map(menuTool)}
                        {local.map(item => (
                            <button key={item.id} type="button" role="menuitem" disabled={item.disabled} data-bravais-seam-action={item.id}
                                className={item.danger ? 'is-danger' : undefined} onClick={() => runItem(item.run)}>
                                {item.label}
                            </button>
                        ))}
                        {(page.length > 0 || local.length > 0) && app.length > 0 && <div className="bravais-seam-menu-rule" role="separator" />}
                        {app.map(menuTool)}
                    </motion.div>
                )}
            </AnimatePresence>
            {pageCells.length > 0 && (
                <div className="bravais-seam-tools is-page" role="group" aria-label={home.pageToolsLabel} data-bravais-page-tools
                    style={{ marginBottom: BRAVAIS_PAGE_TOOLS_GAP }}>
                    {pageCells.map(entry => ('tool' in entry ? pageToolCell(entry.tool) : pageItemCell(entry.item)))}
                </div>
            )}
            <div className="bravais-seam-tools">
                {dock.map((tool) => {
                    const Icon = TOOL_ICONS[tool.id];
                    const wide = tool.id === 'stage';
                    const label = tool.badge ? `${tool.label} · ${tool.badge}` : tool.label;
                    return (
                        <button
                            key={tool.id}
                            type="button"
                            className={`bravais-seam-icon${tool.pressed ? ' is-pressed' : ''}${wide ? ' is-wide' : ''}`}
                            data-bravais-seam-action={tool.id}
                            data-stage-active={wide ? String(Boolean(tool.active)) : undefined}
                            data-bravais-badge={tool.badge ? 'true' : undefined}
                            aria-label={label}
                            aria-pressed={tool.pressed}
                            title={label}
                            disabled={tool.disabled}
                            onClick={tool.run}
                        >
                            <Icon aria-hidden className={tool.busy ? 'animate-spin' : undefined} />
                            {wide && !compact && tool.shortLabel && <span className="is-label" aria-hidden>{tool.shortLabel}</span>}
                            {tool.badge && noticeDot && <span className="is-badge" aria-hidden />}
                        </button>
                    );
                })}
                {hasMenu && (
                    <button ref={moreRef} type="button" className={`bravais-seam-icon${open ? ' is-pressed' : ''}`} data-bravais-seam-action="more"
                        aria-haspopup="menu" aria-expanded={open} aria-label={home.menuLabel} title={home.menuLabel}
                        onClick={onMore}>
                        <MoreHorizontal aria-hidden />
                    </button>
                )}
            </div>
            {notice && !noticeDot && (
                <button type="button" className="bravais-seam-notice" data-bravais-seam-action={`${notice.id}-notice`}
                    title={notice.badge} onClick={notice.run}>
                    <span className="is-dot" aria-hidden />
                    <span className="is-text">{notice.badge}</span>
                </button>
            )}
        </div>
    );
};

export default BravaisSeamHomeTools;
