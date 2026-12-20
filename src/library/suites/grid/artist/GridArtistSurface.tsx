import React from 'react';
import type { LibraryArtistSurfaceProps } from '../../../core/suite/suite.contract';
import { useGridMorphPlan } from '../transitions/useGridMorphPlan';
import ArtistGridView from './ArtistGridView';

// src/library/suites/grid/artist/GridArtistSurface.tsx
// 網格的歌手頁 surface：把宿主的契約輸入（LibraryArtistSurfaceProps）接到 ArtistGridView 上，
// 移形換影的入場計劃由網格自己讀。歌手資料是宿主交來的歌手資源（P4.1）；P4.2 起播放埠與 suite 的宣告原樣
// 交下去，歌手頁的入口與命令面板只給「宣告 ∩ core 能力」（core/artist/useArtistView）。

const GridArtistSurface: React.FC<LibraryArtistSurfaceProps> = ({
    collection,
    resource,
    playback,
    theme,
    isDaylight,
    isInteractive,
    declaredActions,
    onEditEntity,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
    onOpenCollection,
}) => {
    const morphPlan = useGridMorphPlan();

    return (
        <ArtistGridView
            collection={collection}
            resource={resource}
            playback={playback}
            declaredActions={declaredActions}
            onBack={onBack}
            onDone={onDone}
            onSelectAlbum={onOpenAlbum}
            onSelectArtist={onOpenArtist}
            theme={theme}
            isDaylight={isDaylight}
            onEditEntity={onEditEntity}
            onOpenCollection={onOpenCollection}
            isInteractive={isInteractive}
            morphPlan={morphPlan}
        />
    );
};

export default GridArtistSurface;
