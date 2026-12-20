import { useMemo, useRef } from 'react';
import type { SongResult } from '../../../../types';
import type { CollectionResource, CollectionResourceSnapshot } from '../../shared/resource.contract';
import type { LibraryCapability } from '../../shared/capability.contract';
import type { LibraryPlaybackPort } from '../../shared/ports.contract';
import { resolveReloadCapability, resolveScopeCapability } from '../collectionCapabilities';
import type { CollectionView } from '../useCollectionView';

// src/library/core/collection/mutations/useCollectionActions.ts
// 集合的語義動作：播放（含隨機播放）/ 入隊 / 收進速記簿某首或當前範圍、重新拉取、續傳。回撥保持穩定，執行時讀最新的檢視——
// 點選那一刻介面上的範圍就是播放的範圍，不會引用過期的列表。

export type CollectionActions = {
    capabilities: {
        scope: LibraryCapability;
        reload: LibraryCapability;
        /** 宿主的播放埠能收進速記簿（collectTracks 給了）。 */
        collect: boolean;
    };
    /** 以當前範圍（篩選後）為佇列播放這首。 */
    playTrack: (track: SongResult) => void;
    /** 以整個集合的可播放曲目為佇列播放這首（曲目側欄的語義，忽略篩選）。 */
    playTrackInFullList: (track: SongResult) => void;
    enqueueTrack: (track: SongResult) => void;
    playScope: () => void;
    /** 隨機播放：當前範圍以打亂的順序成為佇列（宿主負責打亂）。 */
    shuffleScope: () => void;
    enqueueScope: () => void;
    /** 收進速記簿（不動佇列），記下集合名。 */
    collectTrack: (track: SongResult) => void;
    collectScope: () => void;
    /** 這首能不能「收藏到歌單」（宿主給了選擇器、來源也允許）。 */
    canSaveTrackToPlaylist: (track: SongResult) => boolean;
    /** 開啟應用的歌單選擇器放這一首（含「我喜歡」）。 */
    saveTrackToPlaylist: (track: SongResult) => void;
    reload: () => void;
    resumeSync: () => void;
};

export const useCollectionActions = ({
    resource,
    snapshot,
    view,
    port,
    collectionType,
    collectionName,
}: {
    resource: CollectionResource | null;
    snapshot: CollectionResourceSnapshot | null;
    view: CollectionView;
    port: LibraryPlaybackPort;
    collectionType?: string;
    /** 收進速記簿時記下的出處。 */
    collectionName?: string;
}): CollectionActions => {
    const latest = useRef({ resource, view, port, collectionName });
    latest.current = { resource, view, port, collectionName };

    const status = snapshot?.status ?? 'idle';
    const scope = useMemo(
        () => resolveScopeCapability({ scopeCount: view.contextTracks.length, status }),
        [status, view.contextTracks.length],
    );
    const reload = useMemo(
        () => resolveReloadCapability({ kind: resource?.kind ?? 'static', status, collectionType }),
        [collectionType, resource?.kind, status],
    );

    const callbacks = useMemo(() => ({
        playTrack: (track: SongResult) => {
            latest.current.port.playTrack(track, latest.current.view.contextTracks);
        },
        playTrackInFullList: (track: SongResult) => latest.current.port.playTrack(track, latest.current.view.playableTracks),
        enqueueTrack: (track: SongResult) => latest.current.port.enqueueTrack(track),
        playScope: () => {
            const tracks = latest.current.view.contextTracks;
            if (tracks.length > 0) latest.current.port.playAll(tracks);
        },
        shuffleScope: () => {
            const tracks = latest.current.view.contextTracks;
            if (tracks.length > 0) latest.current.port.playAll(tracks, { shuffle: true });
        },
        enqueueScope: () => {
            const tracks = latest.current.view.contextTracks;
            if (tracks.length > 0) latest.current.port.enqueueAll(tracks);
        },
        collectTrack: (track: SongResult) => {
            const { port: current, collectionName: name } = latest.current;
            current.collectTracks?.([track], name ? { label: name } : undefined);
        },
        collectScope: () => {
            const { port: current, view: currentView, collectionName: name } = latest.current;
            const tracks = currentView.contextTracks;
            if (tracks.length > 0) current.collectTracks?.(tracks, name ? { label: name } : undefined);
        },
        canSaveTrackToPlaylist: (track: SongResult) => {
            const current = latest.current.port;
            return Boolean(current.pickPlaylistFor && current.canPickPlaylistFor?.(track));
        },
        saveTrackToPlaylist: (track: SongResult) => {
            const current = latest.current.port;
            if (current.canPickPlaylistFor?.(track)) current.pickPlaylistFor?.([track]);
        },
        reload: () => latest.current.resource?.reload(),
        resumeSync: () => latest.current.resource?.resumeSync(),
    }), []);

    const collect = Boolean(port.collectTracks);
    return useMemo(() => ({ ...callbacks, capabilities: { scope, reload, collect } }), [callbacks, collect, reload, scope]);
};
