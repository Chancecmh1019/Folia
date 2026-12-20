import React from 'react';
import {
    ArrowDownAZ,
    Command,
    List,
    ListPlus,
    Pencil,
    Play,
    Plus,
    RefreshCw,
    Search,
    SlidersHorizontal,
    Tags,
    Trash2,
    X,
} from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import {
    GRID_ACTION_BUTTON_GEOMETRY as A,
    GRID_VIEW_CARDS_GEOMETRY as G,
    LOCAL_FOLDER_ACTIONS_GEOMETRY as F,
    LOCAL_TRACK_LIST_GEOMETRY as T,
} from './gridView.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/library/gridView.surface.tsx
// 集合頁那一族：右下角的操作按鈕、網格里的卡片、資訊面板底部的來源動作、曲目列表側板。
//
// 四塊放一個檔案，因為它們講的是同一個頁面的四個角落，改一處常常要順手看另一處；
// 而它們和設定面板那幾組（PonderSettingsSectionSurfaces / PonderAppearanceSettingsSurfaces）
// 沒有任何共同的形狀，混在一起只會讓兩邊都難找。

type SurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

/** 資訊面板和動作列裡那種整寬的膠囊按鈕。 */
const PillRow: React.FC<{
    rect: Parameters<typeof relativeRectStyle>[0];
    line: string;
    outline: string;
    icon: typeof Play;
    marker: string;
    tone?: 'plain' | 'primary' | 'danger';
    accent: string;
}> = ({ rect, line, outline, icon: Icon, marker, tone = 'plain', accent }) => (
    <span
        {...{ [marker]: true }}
        className="flex items-center justify-center gap-[6%] rounded-full border"
        style={{
            ...relativeRectStyle(rect),
            borderColor: tone === 'danger' ? '#ef4444' : tone === 'primary' ? accent : outline,
            backgroundColor: tone === 'danger' ? 'rgba(239,68,68,0.12)' : tone === 'primary' ? `${accent}1f` : 'rgba(255,255,255,0.04)',
            color: tone === 'danger' ? '#ef4444' : tone === 'primary' ? accent : undefined,
        }}
    >
        <Icon className="h-[38%] w-auto opacity-80" />
        <span
            className="h-1 w-[34%] rounded-full"
            style={{ backgroundColor: tone === 'danger' ? '#ef4444' : tone === 'primary' ? accent : line }}
        />
    </span>
);

/** 網格里的一張卡：封面、歌名、底部兩顆動作。中間那張是焦點。 */
const GridCard: React.FC<{
    accent: string;
    line: string;
    outline: string;
    focused?: boolean;
    style?: React.CSSProperties;
}> = ({ accent, line, outline, focused, style }) => (
    <span
        data-ponder-grid-view-card
        className="flex flex-col overflow-hidden rounded-xl border"
        style={{
            ...style,
            borderColor: focused ? accent : outline,
            backgroundColor: focused ? `${accent}14` : 'rgba(255,255,255,0.03)',
            opacity: focused ? 1 : 0.5,
        }}
    >
        <span className="flex-1" style={{ backgroundColor: line }} />
        <span className="h-[34%] shrink-0" />
    </span>
);

/**
 * 海報牆右下角那顆按鈕：點開列表，向左滑是第二個動作。
 *
 * 滑軌常態看不見，畫成虛線；軌道盡頭那枚圖示就是滑過去會到的地方，而它是可配置的。
 */
const PonderGridActionButtonSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-grid-action-button-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <div className="grid grid-cols-4 gap-[2%]" style={relativeRectStyle(A.shelf)}>
                {[0, 1, 2, 3].map(index => (
                    <span key={index} className="rounded-xl border" style={{ borderColor: outline, backgroundColor: line, opacity: index === 1 ? 0.9 : 0.5 }} />
                ))}
            </div>

            <div
                data-ponder-grid-action-track
                className="rounded-full border border-dashed"
                style={{ ...relativeRectStyle(A.track), borderColor: outline }}
            />
            <span
                data-ponder-grid-action-track-end
                className="flex items-center justify-center rounded-full"
                style={{ ...relativeRectStyle(A.trackEnd), color: accent, opacity: 0.55 }}
            >
                <Search className="h-3/5 w-auto" />
            </span>
            <span
                data-ponder-grid-action-button
                className="flex items-center justify-center rounded-full border"
                style={{ ...relativeRectStyle(A.button), borderColor: outline, backgroundColor: line }}
            >
                <List className="h-1/2 w-1/2 opacity-70" />
            </span>
        </PonderSurfaceBase>

        {/* 點一下：曲目列表從右邊切進來。 */}
        <PonderSurfaceStateLayer state="list-open" registerStateNode={registerStateNode}>
            <div
                data-ponder-grid-action-list
                className="flex flex-col gap-[3%] rounded-2xl border bg-zinc-950/95 p-[4%]"
                style={{ ...relativeRectStyle(A.listPanel), borderColor: outline }}
            >
                {[0, 1, 2, 3, 4, 5].map(index => (
                    <span key={index} className="flex h-[9%] shrink-0 items-center gap-[4%]">
                        <span className="aspect-square h-full rounded-md" style={{ backgroundColor: index === 0 ? accent : line, opacity: index === 0 ? 0.6 : 1 }} />
                        <span className="h-1.5 rounded-full" style={{ width: `${70 - index * 6}%`, backgroundColor: line }} />
                    </span>
                ))}
            </div>
        </PonderSurfaceStateLayer>

        {/* 向左滑：預設到本頁篩選，設定裡也可以改成命令視窗。 */}
        <PonderSurfaceStateLayer state="slide-target-open" registerStateNode={registerStateNode}>
            <div
                data-ponder-grid-action-slide-target
                className="flex items-center gap-[3%] rounded-full border bg-zinc-950/95 px-[3%]"
                style={{ ...relativeRectStyle(A.filterBar), borderColor: accent }}
            >
                <Search className="h-[42%] w-auto" style={{ color: accent }} />
                <span className="h-1.5 w-[40%] rounded-full" style={{ backgroundColor: line }} />
                <span className="flex-1" />
                <Command className="h-[34%] w-auto opacity-35" />
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

/** 卡片在登記表裡的名字：編輯模式替換的是它，不是往上面蓋一層。 */
const GRID_VIEW_CARDS_STATE = 'cards-normal';

/** 三張卡，中間那張是焦點。兩種形態共用，只差焦點卡上掛什麼。 */
const CardRow: React.FC<{
    accent: string;
    line: string;
    outline: string;
    children: React.ReactNode;
}> = ({ accent, line, outline, children }) => (
    <div className="relative" style={relativeRectStyle(G.cards)}>
        <GridCard accent={accent} line={line} outline={outline} style={relativeRectStyle({ left: 0.02, top: 0.06, width: 0.28, height: 0.88 })} />
        <GridCard accent={accent} line={line} outline={outline} focused style={relativeRectStyle(G.card)} />
        <GridCard accent={accent} line={line} outline={outline} style={relativeRectStyle({ right: 0.02, top: 0.06, width: 0.28, height: 0.88 })} />
        {/* 卡上的東西必須掛在卡自己的座標系裡：直接鋪在這一層會按整排的寬度算，
            歌名會拉成一條橫跨三張卡的長條。 */}
        <div className="absolute" style={relativeRectStyle(G.card)}>
            <span className="h-1.5 rounded-full" style={{ ...relativeRectStyle(G.title), backgroundColor: line }} />
            {children}
        </div>
    </div>
);

/**
 * 網格里的卡片：常態、編輯模式、以及焦點卡上那顆手動匹配的鉛筆。
 *
 * 常態下卡片底部有播放和加入佇列兩顆；編輯模式裡這兩顆整排換掉，右上角只剩一個叉。
 * 所以編輯模式是**替換**常態那一層，而不是蓋一塊深色把它糊住 —— 糊住的話底下那兩顆
 * 還會隱隱透出來，讀起來像「變灰了」而不是「沒有了」。
 */
const PonderGridViewCardsSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-grid-view-cards-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <PonderSurfaceStateLayer state={GRID_VIEW_CARDS_STATE} registerStateNode={registerStateNode} visible>
                <CardRow accent={accent} line={line} outline={outline}>
                    <span
                        data-ponder-grid-view-actions
                        className="flex items-center justify-center gap-[10%]"
                        style={relativeRectStyle(G.actions)}
                    >
                        <span className="flex aspect-square h-full items-center justify-center rounded-full" style={{ backgroundColor: accent }}>
                            <Play className="h-1/2 w-1/2" style={{ color: 'rgba(9,9,11,0.85)' }} />
                        </span>
                        <span className="flex aspect-square h-full items-center justify-center rounded-full border" style={{ borderColor: outline }}>
                            <Plus className="h-1/2 w-1/2 opacity-70" />
                        </span>
                    </span>
                </CardRow>
            </PonderSurfaceStateLayer>
        </PonderSurfaceBase>

        {/* 焦點卡上懸停歌名，右端才浮出這顆鉛筆。純疊加：常態那一層要留著。 */}
        <PonderSurfaceStateLayer state="metadata-pencil" registerStateNode={registerStateNode}>
            <div className="relative" style={relativeRectStyle(G.cards)}>
                <div className="absolute" style={relativeRectStyle(G.card)}>
                    <span
                        data-ponder-grid-view-pencil
                        className="flex items-center justify-center rounded-md border"
                        style={{ ...relativeRectStyle(G.pencil), borderColor: outline, backgroundColor: 'rgba(9,9,11,0.85)', color: accent }}
                    >
                        <Pencil className="h-1/2 w-1/2" />
                    </span>
                </div>
            </div>
        </PonderSurfaceStateLayer>

        {/* 編輯模式：整排換掉，底部那兩顆不在了，右上角多一個叉。 */}
        <PonderSurfaceStateLayer state="edit-mode" registerStateNode={registerStateNode} replaces={GRID_VIEW_CARDS_STATE}>
            <CardRow accent={accent} line={line} outline={outline}>
                <span
                    data-ponder-grid-view-remove
                    className="flex items-center justify-center rounded-full"
                    style={{ ...relativeRectStyle(G.removeBadge), backgroundColor: '#ef4444' }}
                >
                    <X className="h-1/2 w-1/2" style={{ color: '#fff' }} />
                </span>
            </CardRow>
        </PonderSurfaceStateLayer>
    </div>
);

/** 資訊面板底部那一列來源動作。最後一顆是刪除。 */
const PonderLocalFolderActionsSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-local-folder-actions-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <PillRow marker="data-ponder-folder-play-all" rect={F.playAll} line={line} outline={outline} accent={accent} icon={Play} tone="primary" />
            <PillRow marker="data-ponder-folder-add-queue" rect={F.addQueue} line={line} outline={outline} accent={accent} icon={ListPlus} />
            <PillRow marker="data-ponder-folder-reimport" rect={F.reimport} line={line} outline={outline} accent={accent} icon={RefreshCw} />
            <PillRow marker="data-ponder-folder-organize" rect={F.organize} line={line} outline={outline} accent={accent} icon={Tags} />
            <PillRow marker="data-ponder-folder-remove" rect={F.remove} line={line} outline={outline} accent={accent} icon={Trash2} tone="danger" />
        </PonderSurfaceBase>

        {/* 刪除是不可逆的，所以它先彈一個確認框，文案還分根資料夾和子資料夾兩種。 */}
        <PonderSurfaceStateLayer state="delete-confirm" registerStateNode={registerStateNode} className="bg-zinc-950/60">
            <div
                data-ponder-folder-delete-confirm
                className="absolute inset-x-[6%] top-1/2 flex -translate-y-1/2 flex-col gap-[8%] rounded-2xl border bg-zinc-950/98 p-[6%]"
                style={{ borderColor: '#ef4444' }}
            >
                <span className="h-2 w-[54%] rounded-full" style={{ backgroundColor: line }} />
                <span className="h-1 w-[86%] rounded-full opacity-50" style={{ backgroundColor: line }} />
                <span className="h-1 w-[64%] rounded-full opacity-50" style={{ backgroundColor: line }} />
                <span className="flex gap-[6%] pt-[4%]">
                    <span className="h-6 flex-1 rounded-full border" style={{ borderColor: outline }} />
                    <span className="h-6 flex-1 rounded-full" style={{ backgroundColor: '#ef4444', opacity: 0.85 }} />
                </span>
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

/** 曲目列表側板：頭上那兩顆排序控制元件只在本地資料夾裡出現。 */
const PonderLocalTrackListSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-local-track-list-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <div className="flex items-center" style={relativeRectStyle(T.header)}>
                <span className="h-1.5 w-[40%] rounded-full opacity-60" style={{ backgroundColor: line }} />
            </div>
            <span
                data-ponder-track-sort-direction
                className="flex items-center justify-center rounded-full border"
                style={{ ...relativeRectStyle(T.direction), borderColor: outline }}
            >
                <ArrowDownAZ className="h-1/2 w-1/2 opacity-70" />
            </span>
            <span
                data-ponder-track-sort-menu
                className="flex items-center justify-center rounded-full border"
                style={{ ...relativeRectStyle(T.sortMenu), borderColor: outline }}
            >
                <SlidersHorizontal className="h-1/2 w-1/2 opacity-70" />
            </span>

            <div className="flex flex-col gap-[3%]" style={relativeRectStyle(T.rows)}>
                {[0, 1, 2, 3, 4, 5, 6].map(index => (
                    <span key={index} className="flex h-[11%] shrink-0 items-center gap-[3%]">
                        <span className="aspect-square h-full rounded-md" style={{ backgroundColor: index === 0 ? accent : line, opacity: index === 0 ? 0.6 : 1 }} />
                        <span className="h-1.5 rounded-full" style={{ width: `${74 - index * 5}%`, backgroundColor: line }} />
                    </span>
                ))}
            </div>
        </PonderSurfaceBase>

        {/* 點開排序選單：三種欄位三選一。 */}
        <PonderSurfaceStateLayer state="sort-menu-open" registerStateNode={registerStateNode}>
            <div
                data-ponder-track-sort-menu-open
                className="flex flex-col justify-evenly rounded-xl border bg-zinc-950/98 p-[4%]"
                style={{ ...relativeRectStyle(T.menu), borderColor: outline }}
            >
                {[0, 1, 2].map(index => (
                    <span
                        key={index}
                        className="flex h-[26%] items-center gap-[6%] rounded-lg px-[5%]"
                        style={{ backgroundColor: index === 0 ? `${accent}26` : undefined }}
                    >
                        <span className="aspect-square h-[46%] rounded-sm" style={{ backgroundColor: index === 0 ? accent : line }} />
                        <span className="h-1 flex-1 rounded-full" style={{ backgroundColor: line }} />
                    </span>
                ))}
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'grid-action-button': PonderGridActionButtonSurface,
    'grid-view-cards': PonderGridViewCardsSurface,
    'local-folder-actions': PonderLocalFolderActionsSurface,
    'local-track-list': PonderLocalTrackListSurface,
} satisfies PonderSurfaceDeclarations;
