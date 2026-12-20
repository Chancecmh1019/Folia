import React, { useCallback, useMemo } from 'react';
import { ChevronLeft, FoldHorizontal, ListFilter, ListPlus, Maximize2, Play, Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer } from './bravaisLayer';
import type { BravaisHomeShortcut } from './bravaisHomeModels';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import type { BravaisSeamContentVariant } from './bravaisSeamTarget';
import { BravaisSeamCollectionMenu, BravaisSeamCollectionMeta, BravaisSeamMetaLine, BravaisSeamStatusLine } from './BravaisSeamCollection';
import { BravaisSeamSpineTitle, BravaisSeamTitleArea } from './BravaisSeamTitle';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { openBravaisFilter } from './useBravaisSeamFilter';
import BravaisListPanel, { type BravaisPanelActions } from './BravaisListPanel';
import BravaisSeamFormView from './BravaisSeamFormView';
import BravaisSeamHome from './BravaisSeamHome';
import BravaisSeamHomeWide from './BravaisSeamHomeWide';
import BravaisSeamSearch from './BravaisSeamSearch';
import BravaisDirectoryPanel from './BravaisDirectoryPanel';
import BravaisSeamArtist from './BravaisSeamArtist';
import BravaisSeamAbout from './BravaisSeamAbout';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import BravaisSeamPoster from './BravaisSeamPoster';
import BravaisSeamAlbumPoster from './BravaisSeamAlbumPoster';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import { BravaisSeamFullRow, BravaisSeamSpineRow } from './BravaisSeamRow';
import BravaisSeamHomeRow from './BravaisSeamHomeRow';
import BravaisSeamPlayScope from './BravaisSeamPlayScope';

// src/library/suites/bravais/BravaisSeamContent.tsx
// 縫裡的四套內容（設計稿 §5）：首頁窄縫（豎排「書庫」+ 豎排頁籤）、首頁書脊、完整資訊條（麵包屑行、豎排標題、
// 後設資料、播放全部 / 加入佇列）、書脊（返回、豎排標題、計數、播放、展開）。排版寬度由外層按「此刻渲染的這一套」定，
// 這裡只排內容。文案都來自層描述（已翻譯）與 libraryBravais 的 key。介面文案：「收起」= 收成書脊，「摺疊」= 折到側邊。
// fb10：完整資訊條的麵包屑行只剩 ‹ 與麵包屑（拿到整行寬度）；「收起」改成點標題區域（BravaisSeamTitle，書脊上點標題
// 展開，兩邊一致），「摺疊」挪進「⋯ 更多」的末尾。方案 C（2026-11-13）：播放全部｜隨機、加入佇列一行，下面一排圖示動作格
// （收藏星標、列表、按優先順序補上的集合動作、⋯，BravaisSeamCollectionMenu）；書脊的播放下面多一個隨機播放。
// B9：首頁窄縫 / 書脊換成 BravaisSeamHome（頁籤、二級切換、工具按鈕、管理隱藏、賬戶位），另有全域性搜尋框（search）；
// 首頁層的面板是目錄樹（BravaisDirectoryPanel），集合層的面板仍是歌曲列表。
// 視口 ≥ 1100px 時首頁窄縫換成寬資訊條 BravaisSeamHomeWide（書背 + 目錄頁，home-wide）。
// 集合頁的描述在標題下方（後設資料行之後），與歌手頁的「關於藝術家」共用 BravaisSeamAbout（同一套正文樣式、
// 截斷 + 展開，都不加小節標題），書脊上沒有。歌手頁的統計是那一節的附註，後設資料行與它相同時不再重複。
// 換層 / 換形態由外層整條翻（useBravaisSeam）；同一層裡後設資料（計數、匹配數）與狀態文字變了，新的一行翻進來（BravaisSeamFlipText）。
// 當前頁過濾（設計稿 §7.6）：完整資訊條的麵包屑行下面是縫自己的過濾輸入位（BravaisSeamFilterField）；書脊放不下輸入框，
// 過濾中只留一個過濾圖示（點它或在牆上打字，縫臨時展開成完整資訊條）。
// 歌手頁、專輯頁的完整等級畫成海報（BravaisSeamPoster / BravaisSeamAlbumPoster，相機把它帶到視口最左邊）；過濾、面板、表單時回到上面這幾套。
// 資訊條橫向（row）：首頁窄縫 / 書脊與完整資訊條 / 書脊換成橫條的排法（BravaisSeamHomeRow、BravaisSeamRow），搜尋框同一個
// 元件、橫條樣式（bravaisSeamRow.css）；面板、表單、海報總是豎的（bravaisSeamTarget 的 resolveSeamAxis）。

export type BravaisSeamActions = {
    setLevel: (level: BravaisSeamLevel) => void;
    /** B7：開啟列表面板、面板裡的定位 / 播放 / 關閉（stage 給）。 */
    openList?: () => void;
    panel?: BravaisPanelActions;
    /** 首頁窄縫的直達入口（特殊集合）：牆上找得到那張卡就以它為起點磁貼（useBravaisInteractions 的 openShortcut）。 */
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
    /** 此刻導航到的層（縫裡顯示的層在換層時會晚一拍）：專輯海報解除安裝時據此分辨是真的離開了還是隻換了縫的樣子。 */
    currentLayerKey?: () => string | null;
};

type BravaisSeamContentProps = {
    variant: BravaisSeamContentVariant;
    /** 這套內容畫在橫的縫裡。 */
    row?: boolean;
    layer: BravaisLayer | null;
    /** 導航棧深度：麵包屑在首頁與當前層之間摺疊中間層。 */
    depth: number;
    actions: BravaisSeamActions;
};

/** 豎排標題的字號：按字數收，長標題不至於撐出縫。 */
const verticalTitleSize = (title: string, base: number, min: number) => (
    Math.max(min, Math.min(base, Math.round(320 / Math.max(1, [...title].length))))
);

const FoldButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
    const { t } = useTranslation();
    return (
        <button type="button" className="bravais-seam-icon" data-bravais-seam-action="hide" onClick={onClick}
            aria-label={t('libraryBravais.seamFold')} title={t('libraryBravais.seamFold')}>
            <FoldHorizontal aria-hidden />
        </button>
    );
};

const FullSeam: React.FC<{ layer: BravaisLayer; depth: number; actions: BravaisSeamActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const collection = seam.collection;
    const { setLevel } = actions;
    const collapse = useCallback(() => setLevel('spine'), [setLevel]);
    const fold = useMemo(() => ({ label: t('libraryBravais.seamFoldStrip'), run: () => setLevel('hidden') }), [setLevel, t]);
    return (
        <div className="bravais-seam-full">
            <div className="bravais-seam-crumbs">
                {layer.onDone && (
                    <button type="button" className="bravais-seam-back" data-bravais-seam-action="back" onClick={layer.onDone}
                        aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                        <ChevronLeft aria-hidden />
                    </button>
                )}
                <BravaisSeamCrumbs layer={layer} />
            </div>
            {seam.filter && <BravaisSeamFilterField filter={seam.filter} />}
            {/* fb10：標題區域（引號 + 豎排大標題）本身就是「收起資訊條」，麵包屑拿到整行寬度。 */}
            <BravaisSeamTitleArea title={seam.title} fontSize={verticalTitleSize(seam.title, 52, 26)} label={t('libraryBravais.seamCollapseStrip')}
                onCollapse={collapse} />
            <div className="bravais-seam-rule" />
            {/* 歌手頁的統計已是「關於藝術家」的附註：相同時後設資料行不重複（過濾中是匹配數，照常顯示）。 */}
            {/* 集合能重新拉取時，這一行就是「重新拉取」按鈕（不在「⋯ 更多」裡）。 */}
            {!(seam.artist?.stats && seam.artist.stats === seam.meta) && (
                <BravaisSeamMetaLine meta={seam.meta} reload={collection?.reload} className="bravais-seam-meta" />
            )}
            {seam.artist && <BravaisSeamArtist artist={seam.artist} />}
            {collection?.description && (
                <BravaisSeamAbout data-bravais-seam-about="collection" text={collection.description} textAttribute="data-bravais-collection-description" />
            )}
            {collection && <BravaisSeamCollectionMeta collection={collection} />}
            {seam.status && <BravaisSeamFlipText as="div" flipKey={seam.status} className="bravais-seam-status" data-bravais-seam-status>{seam.status}</BravaisSeamFlipText>}
            {collection?.status && <BravaisSeamStatusLine status={collection.status} />}
            <div className="bravais-seam-actions is-scope">
                <BravaisSeamPlayScope seam={seam} buttonClassName="bravais-chrome-button" />
                {seam.onEnqueueScope && (
                    <button type="button" className="bravais-chrome-button" data-bravais-seam-action="enqueue-scope" onClick={seam.onEnqueueScope}>
                        <ListPlus aria-hidden />{seam.scopeLabels?.enqueue ?? t('libraryBravais.enqueueAll')}
                    </button>
                )}
            </div>
            <BravaisSeamCollectionMenu collection={collection} onOpenList={actions.openList} fold={fold} />
        </div>
    );
};

const SpineSeam: React.FC<{ layer: BravaisLayer; actions: BravaisSeamActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const { setLevel } = actions;
    const expand = useCallback(() => setLevel('full'), [setLevel]);
    return (
        <div className="bravais-seam-spine">
            {layer.onDone && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="back" onClick={layer.onDone}
                    aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                    <ChevronLeft aria-hidden />
                </button>
            )}
            <FoldButton onClick={() => actions.setLevel('hidden')} />
            <BravaisSeamSpineTitle title={seam.title} fontSize={verticalTitleSize(seam.title, 30, 18)} label={t('libraryBravais.seamRestore')}
                onExpand={expand} />
            <BravaisSeamFlipText as="div" axis="y" flipKey={seam.meta} className="bravais-seam-vcount">{seam.meta}</BravaisSeamFlipText>
            {/* 過濾中：一個強調色的過濾圖示（點它把縫臨時展開、焦點進輸入位；書脊上放不下輸入框）。 */}
            {seam.filter?.query && (
                <button type="button" className="bravais-seam-icon is-filtering" data-bravais-seam-action="filter" onClick={openBravaisFilter}
                    aria-label={seam.filter.placeholder} title={`${seam.filter.placeholder} · ${seam.filter.query}`}>
                    <ListFilter aria-hidden />
                </button>
            )}
            <div className="bravais-seam-spacer" />
            {seam.onPlayScope && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="play-scope" onClick={seam.onPlayScope}
                    aria-label={seam.scopeLabels?.play ?? t('libraryBravais.playAll')} title={seam.scopeLabels?.play ?? t('libraryBravais.playAll')}>
                    <Play aria-hidden />
                </button>
            )}
            {/* 隨機播放只跟著播放出現（與 BravaisSeamPlayScope 的兩半同一條規則）。 */}
            {seam.onPlayScope && seam.onShuffleScope && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="shuffle-scope" onClick={seam.onShuffleScope}
                    aria-label={t('playlist.shufflePlay')} title={t('playlist.shufflePlay')}>
                    <Shuffle aria-hidden />
                </button>
            )}
            <button type="button" className="bravais-seam-icon" data-bravais-seam-action="expand" onClick={() => actions.setLevel('full')}
                aria-label={t('libraryBravais.seamExpand')} title={t('libraryBravais.seamExpand')}>
                <Maximize2 aria-hidden />
            </button>
        </div>
    );
};

const BravaisSeamContent: React.FC<BravaisSeamContentProps> = ({ variant, row = false, layer, depth, actions }) => {
    if (!layer) return null;
    if (row) {
        switch (variant) {
            case 'home': return <BravaisSeamHomeRow layer={layer} compact={false} setLevel={actions.setLevel} openShortcut={actions.openShortcut} />;
            case 'home-spine': return <BravaisSeamHomeRow layer={layer} compact setLevel={actions.setLevel} openShortcut={actions.openShortcut} />;
            case 'full': return <BravaisSeamFullRow layer={layer} actions={actions} />;
            case 'spine': return <BravaisSeamSpineRow layer={layer} actions={actions} />;
            default: break;
        }
    }
    switch (variant) {
        case 'home': return <BravaisSeamHome layer={layer} compact={false} setLevel={actions.setLevel} openShortcut={actions.openShortcut} />;
        case 'home-spine': return <BravaisSeamHome layer={layer} compact setLevel={actions.setLevel} openShortcut={actions.openShortcut} />;
        case 'home-wide': return <BravaisSeamHomeWide layer={layer} setLevel={actions.setLevel} openShortcut={actions.openShortcut} />;
        case 'search': return <BravaisSeamSearch layer={layer} />;
        case 'full': return <FullSeam layer={layer} depth={depth} actions={actions} />;
        case 'poster': return layer.seam.album
            ? <BravaisSeamAlbumPoster key={layer.key} layer={layer} actions={actions} />
            : <BravaisSeamPoster layer={layer} actions={actions} />;
        case 'spine': return <SpineSeam layer={layer} actions={actions} />;
        case 'panel':
            if (!actions.panel) return null;
            return layer.home?.panel
                ? <BravaisDirectoryPanel layer={layer} actions={actions.panel} />
                : <BravaisListPanel layer={layer} depth={depth} actions={actions.panel} />;
        case 'form': return layer.seam.collection?.form ? <BravaisSeamFormView form={layer.seam.collection.form} /> : null;
        default: return null;
    }
};

export default BravaisSeamContent;
