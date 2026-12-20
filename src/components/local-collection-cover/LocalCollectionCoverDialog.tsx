import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, ImageOff, ImageUp, Loader2, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LocalSong } from '../../types';
import type { LocalGridViewCollectionDescriptor } from '../../library/core/collection/collection.contract';
import {
    localCollectionCoverKey,
    resolveLocalCollectionPosterFolder,
    toLocalCoverSong,
    type CollectionCoverSong,
    type LocalCollectionCoverOrigin,
} from '../../library/core/collection/cover/localCollectionCover';
import { localCollectionCovers } from '../../library/core/collection/cover/localCollectionCovers.service';
import {
    findLocalFolderPoster,
    loadLocalSongCoverBlob,
    prepareLocalCollectionCoverImage,
    type LocalFolderPosterLookup,
} from '../../services/localCollectionCoverSources';
import { useLocalCollectionCoverUrls } from '../../library/core/collection/cover/useLocalCollectionCoverUrls';
import { getLocalCoverUrl } from '../../library/core/home/localHomeModel';
import { getLocalCoverAssetUrl } from '../../services/localCoverAssetUrl';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { errorMessage } from '../../utils/errorText';
import ThemedDialog from '../shared/ThemedDialog';
import { SheetButton } from '../shared/Sheet';
import LocalCollectionCoverSongPicks, { COVER_PICK_THUMBNAIL_SIZE } from './LocalCollectionCoverSongPicks';

// src/components/local-collection-cover/LocalCollectionCoverDialog.tsx
// 本地資料夾 / 專輯 / 歌單的「設定封面」對話方塊：用資料夾裡的 poster.png、上傳一張圖、選集合裡一首歌的封面，
// 或恢復預設（自動封面）。圖片在這一刻讀出來、縮好、存下（core/collection/cover），之後集合封面固定，
// 與歌曲檔案和集合裡的歌都無關。宿主（library/app/GridViewOverlayHost）在變更埠的 editCover 裡開啟它。

type PosterState = { status: 'checking' } | LocalFolderPosterLookup;

type LocalCollectionCoverDialogProps = {
    collection: LocalGridViewCollectionDescriptor;
    /** 集合裡的本地歌，按集合的順序（找 poster 的資料夾、自動封面用）。 */
    songs: LocalSong[];
    /**
     * 「用一首歌的封面」的候選歌。不給時就是 songs；Folia 聚合歌單給的是全部條目（混著各個來源，
     * core 的 buildFoliaPlaylistCoverSongs）。
     */
    coverSongs?: readonly CollectionCoverSong[];
    isDaylight: boolean;
    onClose: () => void;
};

const KIND_KEYS: Record<string, string> = {
    folder: 'localCollectionCover.kindFolder',
    album: 'localCollectionCover.kindAlbum',
    playlist: 'localCollectionCover.kindPlaylist',
};

const LocalCollectionCoverDialog: React.FC<LocalCollectionCoverDialogProps> = ({ collection, songs, coverSongs, isDaylight, onClose }) => {
    const { t } = useTranslation();
    const coverKey = localCollectionCoverKey(collection);
    const overrides = useLocalCollectionCoverUrls();
    const customCoverUrl = coverKey ? overrides.get(coverKey) : undefined;
    const pickSongs = useMemo(
        () => coverSongs ?? songs.map(song => toLocalCoverSong(song, getLocalCoverAssetUrl, COVER_PICK_THUMBNAIL_SIZE)),
        [coverSongs, songs],
    );
    // 自動封面與首頁卡片同一條規則：本地歌的封面優先，一首本地歌都沒有時用第一首帶封面的條目的那張。
    const automaticCoverUrl = useMemo(
        () => getLocalCoverUrl(songs, getLocalCoverAssetUrl) ?? pickSongs.find(song => song.covers.length > 0)?.covers[0],
        [pickSongs, songs],
    );
    const previewUrl = customCoverUrl ?? automaticCoverUrl;
    const posterFolder = useMemo(() => resolveLocalCollectionPosterFolder(collection, songs), [collection, songs]);
    const [poster, setPoster] = useState<PosterState | null>(posterFolder ? { status: 'checking' } : null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // 開啟時看一眼資料夾裡有沒有 poster（不要許可權：沒給時顯示「允許讀取」，點按鈕時再要）。
    useEffect(() => {
        if (!posterFolder) {
            setPoster(null);
            return;
        }
        let cancelled = false;
        setPoster({ status: 'checking' });
        findLocalFolderPoster(posterFolder)
            .then(result => { if (!cancelled) setPoster(result); })
            .catch(lookupError => {
                console.warn('[LocalCollectionCover] Failed to look for poster.png:', lookupError);
                if (!cancelled) setPoster({ status: 'unavailable' });
            });
        return () => { cancelled = true; };
    }, [posterFolder]);

    // 讀圖 → 縮好 → 存下；成功後關掉對話方塊並提示一句，失敗時留在對話方塊裡說原因。
    const apply = async (origin: LocalCollectionCoverOrigin, read: () => Promise<Blob>) => {
        if (!coverKey || busy) return;
        setBusy(true);
        setError(null);
        try {
            const source = await read();
            let image: Blob;
            try {
                image = await prepareLocalCollectionCoverImage(source);
            } catch (decodeError) {
                console.warn('[LocalCollectionCover] The chosen image could not be decoded:', decodeError);
                throw new Error(t('localCollectionCover.notImage'));
            }
            await localCollectionCovers.set(coverKey, image, origin);
            setStatusMessage({ type: 'success', text: t('localCollectionCover.saved') });
            onClose();
        } catch (applyError) {
            console.warn(`[LocalCollectionCover] Failed to set the cover of ${coverKey} from ${origin}:`, applyError);
            setError(t('localCollectionCover.failed', { error: errorMessage(applyError) }));
        } finally {
            setBusy(false);
        }
    };

    const applyPoster = () => {
        if (!posterFolder) return;
        // 點的這一刻重新讀一遍（開啟對話方塊之後檔案可能換過）；沒有許可權就在這次點選裡要。
        void apply('poster', async () => {
            const result = await findLocalFolderPoster(posterFolder, { requestAccess: true });
            setPoster(result);
            if (result.status !== 'found') throw new Error(t(posterHintKey(result)));
            return result.file;
        });
    };

    const restore = async () => {
        if (!coverKey || busy) return;
        setBusy(true);
        setError(null);
        try {
            await localCollectionCovers.clear(coverKey);
            setStatusMessage({ type: 'success', text: t('localCollectionCover.restored') });
            onClose();
        } catch (restoreError) {
            console.warn(`[LocalCollectionCover] Failed to restore the cover of ${coverKey}:`, restoreError);
            setError(t('localCollectionCover.failed', { error: errorMessage(restoreError) }));
        } finally {
            setBusy(false);
        }
    };

    const posterDisabled = busy || !poster || poster.status === 'checking' || poster.status === 'missing' || poster.status === 'unavailable';

    return (
        <ThemedDialog
            isOpen
            onClose={onClose}
            isDaylight={isDaylight}
            size="m"
            fill
            title={t('localCollectionCover.title', { name: collection.name })}
            description={t('localCollectionCover.description', { kind: t(KIND_KEYS[collection.type] ?? KIND_KEYS.folder) })}
            closeDisabled={busy}
            footerNote={busy
                ? <span className="flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" />{t('localCollectionCover.saving')}</span>
                : error && <span className="text-[color:var(--st-err)]">{error}</span>}
            footer={customCoverUrl ? (
                <SheetButton onClick={() => void restore()} disabled={busy}>
                    <RotateCcw size={14} className="mr-1.5 inline" />
                    {t('localCollectionCover.restore')}
                </SheetButton>
            ) : undefined}
        >
            <div className="mb-3.5 flex shrink-0 items-center gap-3.5">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--st-fill)] shadow-[0_0_0_1px_var(--st-line)]">
                    {previewUrl
                        ? <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                        : <ImageOff size={22} className="text-[color:var(--st-t3)]" />}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="text-[13px] text-[color:var(--st-t2)]">
                        {customCoverUrl
                            ? t('localCollectionCover.currentCustom')
                            : previewUrl ? t('localCollectionCover.currentAutomatic') : t('localCollectionCover.noCover')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {posterFolder && (
                            <SheetButton onClick={applyPoster} disabled={posterDisabled}>
                                <FolderOpen size={14} className="mr-1.5 inline" />
                                {t('localCollectionCover.usePoster')}
                            </SheetButton>
                        )}
                        <SheetButton onClick={() => fileInputRef.current?.click()} disabled={busy}>
                            <ImageUp size={14} className="mr-1.5 inline" />
                            {t('localCollectionCover.upload')}
                        </SheetButton>
                    </div>
                    {poster && (
                        <div className="text-xs text-[color:var(--st-t3)]">
                            {poster.status === 'found'
                                ? t('localCollectionCover.posterFound', { name: poster.file.name })
                                : t(posterHintKey(poster))}
                        </div>
                    )}
                </div>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) void apply('upload', async () => file);
                    }}
                />
            </div>
            <LocalCollectionCoverSongPicks
                songs={pickSongs}
                disabled={busy}
                onPick={song => void apply('song', () => loadLocalSongCoverBlob(song.covers, song.id))}
            />
        </ThemedDialog>
    );
};

/** poster 查詢結果（找到以外）對應的提示。 */
const posterHintKey = (state: PosterState): string => {
    if (state.status === 'checking') return 'localCollectionCover.posterChecking';
    if (state.status === 'no-access') return 'localCollectionCover.posterNoAccess';
    if (state.status === 'unavailable') return 'localCollectionCover.posterUnavailable';
    return 'localCollectionCover.posterMissing';
};

export default LocalCollectionCoverDialog;
