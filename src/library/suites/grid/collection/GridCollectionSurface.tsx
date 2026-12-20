import React from 'react';
import { useTranslation } from 'react-i18next';
import { collectionDisplayName } from '../../../core/collection/collectionIdentity';
import type { LibraryActionId, LibraryCollectionSurfaceProps } from '../../../core/suite/suite.contract';
import { useGridMorphPlan } from '../transitions/useGridMorphPlan';
import { useGridStayPlayback } from '../shared/useGridStayPlayback';
import { useNavigationPageKey } from '../../../../components/app/playing-song-locator/useNavigationPageKey';
import GridView from './GridView';

// src/library/suites/grid/collection/GridCollectionSurface.tsx
// 網格的集合 surface：把宿主交給任何 suite 的同一份輸入（core/suite/suite.contract 的 LibraryCollectionSurfaceProps）
// 接到 GridView 的舊 props 上。網格專屬的部分在這裡補：移形換影的入場計劃（自己從轉場 store 讀）。
// 變更動作（刪歌、訂閱、改名……）經變更控制器（mutations）；標題、副標題的取法原樣搬自 GridViewOverlayHost。
// fb3：「留在原處」時卡片的播放經 useGridStayPlayback（正在播放的那首切換暫停 / 繼續，卡片按播放狀態畫）。

const GridCollectionSurface: React.FC<LibraryCollectionSurfaceProps> = ({
    collection,
    resource,
    playback,
    mutations,
    localSongs,
    theme,
    isDaylight,
    isInteractive,
    onStatusMessage,
    declaredActions,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
}) => {
    const { t } = useTranslation();
    const morphPlan = useGridMorphPlan();
    const navigationKey = useNavigationPageKey();
    const stayPlayback = useGridStayPlayback(playback.playTrack, playback);
    // 卡片上的專輯 / 歌手鍊接只在網格聲明瞭 open-album / open-artist 時出現（宣告 ∩ 曲目上能解析出的目錄引用）。
    const declares = (action: LibraryActionId) => declaredActions.actions.includes(action);
    // 速記簿：聲明瞭、宿主也給了 collectTracks 才有入口；出處（改名後的集合名）由 GridView 補。
    const collect = playback.collectTracks;
    const subtitle = (collection as any).creator?.nickname || (collection as any).artists?.[0]?.name || collection.description || '';

    return (
        <GridView
            title={collectionDisplayName(collection, () => t('home.cloud'))}
            subtitle={subtitle}
            collection={collection}
            mode="tracks"
            onBack={onBack}
            onDone={onDone}
            onSelectTrack={stayPlayback.selectTrack}
            trackPlaybackMark={stayPlayback.markFor}
            onAddTrackToQueue={playback.enqueueTrack}
            onPlayAll={playback.playAll}
            onShufflePlayAll={declares('shuffle-scope') ? tracks => playback.playAll(tracks, { shuffle: true }) : undefined}
            onAddAllToQueue={playback.enqueueAll}
            collectTrack={declares('collect') ? collect : undefined}
            collectScope={declares('collect-scope') ? collect : undefined}
            saveToPlaylist={declares('save-to-playlist') ? playback.pickPlaylistFor : undefined}
            canSaveToPlaylist={playback.canPickPlaylistFor}
            onSelectAlbum={declares('open-album') ? onOpenAlbum : undefined}
            onSelectArtist={declares('open-artist') ? onOpenArtist : undefined}
            onStatusMessage={onStatusMessage}
            resource={resource}
            mutations={mutations}
            localSongs={localSongs}
            theme={theme}
            isDaylight={isDaylight}
            isInteractive={isInteractive}
            morphPlan={morphPlan}
            navigationKey={navigationKey}
            declaredActions={declaredActions}
        />
    );
};

export default GridCollectionSurface;
