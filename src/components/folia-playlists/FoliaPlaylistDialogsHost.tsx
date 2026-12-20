import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalSong } from '../../types';
import type { FoliaPlaylistSummary } from '../../types/foliaPlaylist';
import { createFoliaPlaylist, reorderFoliaPlaylists } from '../../services/foliaPlaylist/foliaPlaylistService';
import { useFoliaPlaylistContent, useFoliaPlaylistsStore } from '../../stores/useFoliaPlaylistsStore';
import { useScratchpadStore } from '../../stores/useScratchpadStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { useLibraryHomeFolia } from '../../library/core/home/useLibraryHomeFolia';
import FoliaPlaylistOrderDialog from '../folia-playlist-order/FoliaPlaylistOrderDialog';
import type { OrderSong } from '../folia-playlist-order/playlistOrderDraft';
import TextInputDialog from '../shared/TextInputDialog';
import { useFoliaPlaylistDialogStore } from './foliaPlaylistDialogStore';
import { FoliaPlaylistExportDialog, FoliaPlaylistImportDialog } from './FoliaPlaylistFileDialogs';
import FoliaTransferDialog from './FoliaTransferDialog';

// src/components/folia-playlists/FoliaPlaylistDialogsHost.tsx
// Folia 頁的兩個對話方塊：新建歌單（只要一個名字，建出來是空的）、調整歌單順序（歌單本身的先後，用排歌的那個編輯器，
// 一行一張歌單）。「我喜歡的音樂」固定在最前，不進編輯器。
// 另有集合頁上的轉存對話方塊（把平臺歌單 / 專輯存成 Folia 歌單、從原歌單更新）：FoliaTransferDialog；
// 歌單檔案的匯出（選 JSON 或 M3U8）與匯入（兩種都認，先預覽）：FoliaPlaylistFileDialogs。

type Props = {
    playlists: readonly FoliaPlaylistSummary[];
    localSongs: readonly LocalSong[];
    isDaylight: boolean;
};

/** 調整歌單順序：開啟那一刻的歌單是一份草稿，儲存時歌單增減過就不寫（編輯器提示重新開啟）。 */
const ReorderPlaylists: React.FC<Props & { onClose: () => void }> = ({ playlists, localSongs, isDaylight, onClose }) => {
    const { t } = useTranslation();
    const folia = useLibraryHomeFolia({ playlists, localSongs });
    // 只在開啟時取一次：編輯期間歌單變了由儲存時的校驗說。
    const [rows] = useState<OrderSong[]>(() => folia.groups.filter(group => !group.isVirtual).map(group => ({
        id: group.playlistId ?? group.id,
        title: group.name,
        fileName: '',
        artist: t('localPlaylistOrder.songCount', { count: group.trackCount ?? 0 }),
        coverUrl: typeof group.coverUrl === 'string' ? group.coverUrl : undefined,
    })));
    const save = async (orderedIds: string[]) => {
        const favoriteIds = useFoliaPlaylistsStore.getState().playlists.filter(playlist => playlist.isFavorite).map(playlist => playlist.id);
        return reorderFoliaPlaylists([...favoriteIds, ...orderedIds]);
    };
    return (
        <FoliaPlaylistOrderDialog
            noun="playlists"
            name={t('home.foliaTitle')}
            songs={rows}
            isDaylight={isDaylight}
            onClose={onClose}
            onSave={save}
        />
    );
};

const FoliaPlaylistDialogsHost: React.FC<Props> = (props) => {
    const { t } = useTranslation();
    const dialog = useFoliaPlaylistDialogStore(state => state.dialog);
    const close = useFoliaPlaylistDialogStore(state => state.close);
    const transfer = useFoliaPlaylistDialogStore(state => state.transfer);
    const closeTransfer = useFoliaPlaylistDialogStore(state => state.closeTransfer);
    const exportPlaylistId = useFoliaPlaylistDialogStore(state => state.exportPlaylistId);
    const closeExport = useFoliaPlaylistDialogStore(state => state.closeExport);
    const importRequest = useFoliaPlaylistDialogStore(state => state.importRequest);
    // 匯出要這張歌單的全部條目：視窗要開的時候才讀，讀到了再畫。
    const { playlist: exportPlaylist } = useFoliaPlaylistContent(exportPlaylistId);
    // 這兩個對話方塊和首頁層在同一個層疊上下文裡，蓋不過左邊的速記簿：開著時讓它藏起來。
    useEffect(() => {
        if (dialog !== 'reorder') return;
        useScratchpadStore.getState().setCovered(true);
        return () => useScratchpadStore.getState().setCovered(false);
    }, [dialog]);

    return (
        <>
            <TextInputDialog
                isOpen={dialog === 'create'}
                title={t('localMusic.createPlaylist')}
                placeholder={t('localMusic.enterPlaylistName')}
                confirmLabel={t('localMusic.createPlaylist')}
                isDaylight={props.isDaylight}
                onClose={close}
                onConfirm={async name => {
                    const trimmed = name.trim();
                    if (!trimmed) return;
                    try {
                        await createFoliaPlaylist(trimmed);
                        setStatusMessage({ type: 'success', text: t('foliaPlaylist.created', { name: trimmed }) });
                    } catch (error) {
                        console.warn('[FoliaPlaylist] Failed to create a playlist', error);
                        setStatusMessage({ type: 'error', text: t('status.playlistUpdateFailed') });
                    }
                    close();
                }}
            />
            {dialog === 'reorder' && <ReorderPlaylists {...props} onClose={close} />}
            {transfer && (
                <FoliaTransferDialog
                    // 換了一張就是另一個對話方塊：名字、選擇、進行中的狀態都從頭來。
                    key={transfer.mode === 'save' ? `save:${transfer.collection.source}:${transfer.collection.id}` : `refresh:${transfer.playlistId}`}
                    request={transfer}
                    playlists={props.playlists}
                    isDaylight={props.isDaylight}
                    onClose={closeTransfer}
                />
            )}
            {exportPlaylist && (
                <FoliaPlaylistExportDialog
                    key={`export:${exportPlaylist.id}`}
                    playlist={exportPlaylist}
                    name={exportPlaylist.isFavorite ? t('localMusic.favoritePlaylist') : exportPlaylist.name}
                    localSongs={props.localSongs}
                    isDaylight={props.isDaylight}
                    onClose={closeExport}
                />
            )}
            {importRequest && (
                <FoliaPlaylistImportDialog
                    file={importRequest.file}
                    playlists={props.playlists}
                    localSongs={props.localSongs}
                    isDaylight={props.isDaylight}
                    onDone={importRequest.done}
                />
            )}
        </>
    );
};

export default FoliaPlaylistDialogsHost;
