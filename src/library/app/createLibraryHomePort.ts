import i18n from '../../i18n/config';
import type { LibraryHomePort, LibraryHomeScanProgress } from '../core/home/homeModel.contract';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import type { SongResult } from '../../types';
import type { PersonalFmLaunch, PersonalFmSelection } from '../../types/personalFm';
import { translateHomeMessage } from '../core/home/homeSources';
import { importFolder, resyncAllFolders, LOCAL_MUSIC_SCAN_PROGRESS_EVENT } from '../../services/localMusicService';
import { getLocalLibraryAvailability } from '../../services/localLibraryAvailability';
import { requestFoliaPlaylistImport } from '../../components/folia-playlists/foliaPlaylistDialogStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { usePersonalFmModeStore } from '../../stores/usePersonalFmModeStore';
import { normalizePersonalFmSelection, toPersonalFmRequestOptions } from '../../services/onlineMusic/fmModes';
import { omni } from '../../services/onlineMusic/omni';
import { wholeQueueWritesSoFar } from '../../services/wholeQueueWrites';
import { queueStartsSoFar } from '../../components/app/playback/start/queueStarts';
import { registerPersonalFmLanding } from '../../components/app/playback/start/personalFmLanding';
import {
    createLocalGridViewCollection,
    createNavidromeGridViewCollection,
    createOnlineGridViewCollection,
} from '../../components/app/home/gridViewCollectionAdapters';

// src/library/app/createLibraryHomePort.ts
// 把首页 surface 的回调与本地曲库服务、omni、集合描述工厂装配成首页动作的端口（照 createLibraryDirectoryBatchPort
// 的做法）。core 的 libraryHomeActions 只说「导入文件夹、刷新曲库、播放私人 FM、打开这张卡」；调哪个服务、
// 提示怎么翻译与显示（alert 仍是 window.alert，状态消息走 onStatusMessage），都在这里。surface 按调用现读。

type HomePortSurface = Pick<HomeSurfaceProps, 'localSongs' | 'onRefreshLocalSongs' | 'onStatusMessage' | 'onPlaySong'>;

export const createLibraryHomePort = (getSurface: () => HomePortSurface): LibraryHomePort => {
    // A later card click supersedes both catalogue loading and songs from the earlier click.
    let personalFmRequest = 0;
    // The radio the last card brought songs for (null: the Personal FM itself), until those songs are played.
    let launched: { songs: SongResult[]; providerId: string; station: string | null; selection: PersonalFmSelection | null } | null = null;
    return {
        localAvailability: () => getLocalLibraryAvailability(),
        importFolder: async () => (await importFolder()).length,
        resyncAllFolders: async () => (await resyncAllFolders())?.length ?? 0,
        // 交给宿主的导入对话框：它读文件（JSON 与 M3U 都认）、给预览、确认后才写，结果也是它来说。
        importPlaylistFile: async (file) => {
            const outcome = await requestFoliaPlaylistImport(file);
            return { playlistName: outcome.playlistName, matchedCount: outcome.count, skippedCount: 0, reported: true };
        },
        refreshLocalSongs: () => getSurface().onRefreshLocalSongs(),
        subscribeScanProgress: (listener) => {
            const handleScanProgress = (event: Event) => {
                listener((event as CustomEvent<LibraryHomeScanProgress>).detail ?? null);
            };
            window.addEventListener(LOCAL_MUSIC_SCAN_PROGRESS_EVENT, handleScanProgress);
            return () => window.removeEventListener(LOCAL_MUSIC_SCAN_PROGRESS_EVENT, handleScanProgress);
        },
        getPersonalFm: async (selection, cardProviderId) => {
            const request = ++personalFmRequest;
            const activeProvider = () => useOnlineProviderAccountStore.getState().activeProviderId;
            const providerId = cardProviderId ?? activeProvider();
            // Nor do its songs cut off what the listener started after the click: another queue (a mode switch
            // in the command palette that played first, a playlist), or one replaced whole.
            const queueStartsAtClick = queueStartsSoFar();
            const queueWritesAtClick = wholeQueueWritesSoFar();
            const stillCurrent = () => request === personalFmRequest && activeProvider() === providerId
                && queueStartsSoFar() === queueStartsAtClick && wholeQueueWritesSoFar() === queueWritesAtClick;
            if (!stillCurrent()) return [];
            let options;
            // The extra radio this card starts, if it is one: its mode choice stays in memory and the stored
            // Personal FM settings are not touched. It takes effect once its songs are in (below).
            const station = selection?.station || null;
            let requestedSelection: PersonalFmSelection | null = null;
            if (station && selection) {
                const stationCatalog = await omni.getPersonalFmStationCatalog(providerId, station);
                if (!stationCatalog || !stillCurrent()) return [];
                usePersonalFmModeStore.getState().setStationCatalog(providerId, station, stationCatalog);
                requestedSelection = normalizePersonalFmSelection({ mode: selection.mode, scene: selection.scene }, stationCatalog);
                options = toPersonalFmRequestOptions(requestedSelection, station);
            } else if (selection) {
                const catalog = await omni.getPersonalFmCatalog(providerId);
                // A card belongs to the provider that displayed it, even if the listener switches meanwhile.
                if (!stillCurrent()) return [];
                usePersonalFmModeStore.getState().setCatalog(providerId, catalog);
                // Put the requested mode only on this fetch. Refills of the current queue must still use
                // its playing mode until this card's own queue actually lands.
                requestedSelection = normalizePersonalFmSelection(selection, catalog);
                options = toPersonalFmRequestOptions(requestedSelection);
            }
            const songs = await omni.getPersonalFm(options);
            if (!stillCurrent()) return [];
            // Which radio these songs are from: it goes on air with them once they play (playPersonalFm). The
            // Personal FM card (or a scene of it) puts an extra radio off, the card of a radio puts it on.
            if (songs.length > 0) launched = { songs, providerId, station, selection: requestedSelection };
            return songs;
        },
        playPersonalFm: (song, queue) => {
            const launch = launched?.songs === queue ? launched : null;
            launched = null;
            if (launch) registerPersonalFmLanding(queue, () => {
                const modes = usePersonalFmModeStore.getState();
                if (launch.station && launch.selection) modes.startStation(launch.providerId, launch.station, launch.selection);
                else {
                    if (launch.selection) modes.setProviderSelection(launch.providerId, launch.selection);
                    modes.endStation(launch.providerId);
                }
            });
            getSurface().onPlaySong(song, queue, true);
        },
        describeOnlineCollection: (collection, providerId) => createOnlineGridViewCollection(collection, providerId),
        describeLocalGroup: group => createLocalGridViewCollection(group),
        describeNavidromeCard: (card, type) => createNavidromeGridViewCollection(card, type),
        notify: (notice) => {
            const text = translateHomeMessage(i18n.t, notice.message);
            if (notice.kind === 'alert') {
                alert(text);
                return;
            }
            getSurface().onStatusMessage?.({ type: notice.type, text });
        },
    };
};
