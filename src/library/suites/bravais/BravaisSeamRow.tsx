import React, { useCallback, useMemo } from 'react';
import { ChevronLeft, FoldHorizontal, ListFilter, ListPlus, Maximize2, Play, Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer } from './bravaisLayer';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import { BravaisSeamCollectionMenu, BravaisSeamCollectionMeta, BravaisSeamMetaLine, BravaisSeamStatusLine } from './BravaisSeamCollection';
import { BravaisSeamSpineTitle, BravaisSeamTitleArea } from './BravaisSeamTitle';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { openBravaisFilter } from './useBravaisSeamFilter';
import BravaisSeamArtist from './BravaisSeamArtist';
import BravaisSeamAbout from './BravaisSeamAbout';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import './bravaisSeamRow.css';
import BravaisSeamPlayScope from './BravaisSeamPlayScope';

// src/library/suites/bravais/BravaisSeamRow.tsx
// 資訊條橫向時集合 / 歌手頁的兩套內容（縫是一道橫跨視口的橫條，見 bravaisSeamRow.css）：
// - 完整資訊條：上面一行是 ‹ 與麵包屑、右邊是過濾輸入位；下面三欄——標題區域（引號 + 橫排大標題，點它收成書脊）、
//   後設資料 / 簡介 / 狀態（放不下時在欄裡滾）、播放全部｜隨機 / 加入佇列，下面一排圖示動作格（收藏、列表、按優先順序補上的
//   集合動作、⋯；方案 C，格子數按這一欄的寬度量）。
// - 書脊：一行——返回、摺疊、橫排標題（點它展開）、計數、過濾中的圖示，右端播放、隨機播放與展開。
// 用的零件與豎的縫（BravaisSeamContent 的 FullSeam / SpineSeam）是同一套，只是排成一行；文案、動作、data 屬性都不變，
// 用例與讀屏看到的是同一組控制元件。

export type BravaisSeamRowActions = {
    setLevel: (level: BravaisSeamLevel) => void;
    openList?: () => void;
};

/** 橫排標題的字號：按字數收，長標題折成兩行也放得下。 */
const rowTitleSize = (title: string, base: number, min: number) => (
    Math.max(min, Math.min(base, Math.round(640 / Math.max(1, [...title].length))))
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

export const BravaisSeamFullRow: React.FC<{ layer: BravaisLayer; actions: BravaisSeamRowActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const collection = seam.collection;
    const { setLevel } = actions;
    const collapse = useCallback(() => setLevel('spine'), [setLevel]);
    const fold = useMemo(() => ({ label: t('libraryBravais.seamFoldStrip'), run: () => setLevel('hidden') }), [setLevel, t]);
    return (
        <div className="bravais-seam-row is-full" data-bravais-seam-row="full">
            <div className="bravais-seam-row-head">
                <div className="bravais-seam-crumbs">
                    {layer.onDone && (
                        <button type="button" className="bravais-seam-back" data-bravais-seam-action="back" onClick={layer.onDone}
                            aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                            <ChevronLeft aria-hidden />
                        </button>
                    )}
                    <BravaisSeamCrumbs layer={layer} />
                </div>
                {seam.filter && <div className="bravais-seam-row-filter"><BravaisSeamFilterField filter={seam.filter} /></div>}
            </div>
            <div className="bravais-seam-row-main">
                <BravaisSeamTitleArea title={seam.title} fontSize={rowTitleSize(seam.title, 40, 20)} label={t('libraryBravais.seamCollapseStrip')}
                    onCollapse={collapse} row />
                <div className="bravais-seam-row-info">
                    {/* 歌手頁的統計已是「關於藝術家」的附註：相同時後設資料行不重複（過濾中是匹配數，照常顯示）。 */}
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
                </div>
                <div className="bravais-seam-row-side">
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
            </div>
        </div>
    );
};

export const BravaisSeamSpineRow: React.FC<{ layer: BravaisLayer; actions: BravaisSeamRowActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const { setLevel } = actions;
    const expand = useCallback(() => setLevel('full'), [setLevel]);
    return (
        <div className="bravais-seam-row is-spine" data-bravais-seam-row="spine">
            {layer.onDone && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="back" onClick={layer.onDone}
                    aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                    <ChevronLeft aria-hidden />
                </button>
            )}
            <FoldButton onClick={() => setLevel('hidden')} />
            <BravaisSeamSpineTitle title={seam.title} fontSize={rowTitleSize(seam.title, 20, 15)} label={t('libraryBravais.seamRestore')}
                onExpand={expand} />
            <BravaisSeamFlipText as="div" flipKey={seam.meta} className="bravais-seam-row-count">{seam.meta}</BravaisSeamFlipText>
            {/* 過濾中：一個強調色的過濾圖示（點它把縫臨時展開、焦點進輸入位）。 */}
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
            <button type="button" className="bravais-seam-icon" data-bravais-seam-action="expand" onClick={expand}
                aria-label={t('libraryBravais.seamExpand')} title={t('libraryBravais.seamExpand')}>
                <Maximize2 aria-hidden />
            </button>
        </div>
    );
};
