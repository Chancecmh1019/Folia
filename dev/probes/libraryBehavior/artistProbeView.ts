import { ArtistGridInfoCutInPanel } from '../../../src/library/suites/grid/artist/ArtistGridInfoCutInPanel';
import { SidePanelList } from '../../../src/components/shared/SidePanelList';
import { GridListSearchButton } from '../../../src/components/shared/GridListSearchButton';
import { listLibrarySuites, resolveLibrarySurface } from '../../../src/library/registry';
import { getLibraryBrowseSession } from '../../../src/library/core/shared/useLibraryBrowseSessionStore';
import { artistAlbumEntryKey, artistSessionKey, artistSongEntryKey } from '../../../src/library/core/artist/artistSurface';
import { PolaroidCard } from '../../../src/library/suites/grid/shared/PolaroidCard';
import type { SongResult } from '../../../src/types';
import { getPlaybackSongKey } from '../../../src/utils/appPlaybackGuards';
import { isSongUnavailable } from '../../../src/services/onlineMusic/songAvailability';
import type { LibraryArtistResource, LibraryArtistSnapshot } from '../../../src/library/core/artist/artist.contract';
import type { LibraryCollectionDescriptor } from '../../../src/library/core/collection/collection.contract';
import { artistAlbumLink, filterArtistAlbums } from '../../../src/library/core/artist/artistModel';
import { findPresentComponent, findPresentComponents, firstHostElement, propsOf, type ProbeFiber } from '../homeBehavior/reactFiberProbe';
import type { ProbeArtistAlbum, ProbeArtistView } from './probeApi';

// dev/probes/libraryBehavior/artistProbeView.ts
// 歌手頁的語義檢視（`__libraryProbe.artist()`）與幾個歌手頁動作。P4.1 起歌手資料在宿主持有的歌手資源裡：
// artist() 找到在場（不在退場中）的歌手頁 surface——任何一套 suite 的（registry 裡各 suite 解析出的 artist 元件，
// lazy 元件按 elementType 認）——讀宿主交給它的資源（`resource` prop）的快照，再按瀏覽會話裡的篩選詞
// （P4.2 起歌手頁的 query 在會話裡，鍵是資源的 key）用 core 的 filterArtistAlbums 算出「當前顯示的專輯」，
// 專輯的連結提示用 core 的 artistAlbumLink（網格專輯卡帶的就是它）。網格的面板開合仍從元件樹上讀（TUI 沒有這兩個
// 面板，恆為 false）。簽名與 P4.0 相同，status 多了 error。

/** 歌手頁 surface 上探針要讀的兩個 prop（宿主交給任何 suite 的同一份契約輸入）。 */
type ArtistViewProps = { collection?: LibraryCollectionDescriptor; resource?: LibraryArtistResource | null };

/** 在場（不在退場中）的歌手頁 surface 例項，不論哪套 suite 渲染。 */
const artistFiber = (): ProbeFiber | null => {
    const components = [...new Set(listLibrarySuites().map(suite => resolveLibrarySurface('artist', suite.id).component))];
    return components.flatMap(component => findPresentComponents(component))[0] ?? null;
};

/** 在場歌手頁的資源（宿主持有的那一個）。 */
export const presentArtistResource = (): LibraryArtistResource | null => (
    propsOf<ArtistViewProps>(artistFiber())?.resource ?? null
);

const statusOf = (snapshot: LibraryArtistSnapshot): ProbeArtistView['status'] => {
    if (snapshot.status === 'idle' || snapshot.status === 'loading') return 'loading';
    if (snapshot.status === 'error') return 'error';
    if (!snapshot.detail) return 'empty';
    const sync = snapshot.albumSync;
    if (sync.state === 'syncing' || (sync.state === 'interrupted' && sync.reason === 'paused')) return 'syncing';
    if (sync.state === 'interrupted') return 'interrupted';
    return 'ready';
};

/** 當前在場歌手頁的語義檢視；沒有歌手頁時為 null。 */
export const readArtistView = (): ProbeArtistView | null => {
    const fiber = artistFiber();
    if (!fiber) return null;
    const props = propsOf<ArtistViewProps>(fiber);
    const collection = props?.collection;
    const snapshot = props?.resource?.getSnapshot() ?? null;
    const query = collection ? getLibraryBrowseSession(artistSessionKey(collection, props?.resource)).query : '';
    const detail = snapshot?.status === 'ready' ? snapshot.detail : null;
    const songs = detail ? snapshot!.topSongs : [];
    // 網格只在有詳情時擺卡片；專輯按當前篩選。
    const shownAlbums = detail ? filterArtistAlbums(snapshot!.albums, query ?? '') : [];
    const albums: ProbeArtistAlbum[] = shownAlbums.map(album => {
        const link = artistAlbumLink(album, {
            source: collection?.source ?? 'online',
            providerId: collection?.source === 'online' ? collection.providerId : undefined,
        });
        return {
            id: String(link.id),
            name: String(link.name ?? ''),
            link: { source: link.source, providerId: link.providerId, type: link.type },
        };
    });

    const cutIn = propsOf<{ isOpen: boolean }>(findPresentComponent(ArtistGridInfoCutInPanel, fiber));
    const sidePanel = propsOf<{ isOpen: boolean }>(findPresentComponent(SidePanelList, fiber));

    return {
        name: collection?.name ?? '',
        status: snapshot ? statusOf(snapshot) : 'loading',
        detail: detail
            ? { name: detail.name, cover: detail.coverUrl ?? null, hasBio: Boolean(detail.description) }
            : null,
        topSongIds: songs.map(getPlaybackSongKey),
        playableTopSongIds: songs.filter(song => !isSongUnavailable(song)).map(getPlaybackSongKey),
        albumIds: albums.map(album => album.id),
        albums,
        query,
        panels: { sidePanel: Boolean(sidePanel?.isOpen), cutIn: Boolean(cutIn?.isOpen) },
    };
};

/** 讓在場歌手頁的資源從頭重新載入（與錯誤態的重試同一個入口）；沒有歌手頁時返回 false。 */
export const reloadArtist = (): boolean => {
    const resource = presentArtistResource();
    if (!resource) return false;
    resource.reload();
    return true;
};

type GridItemLike = {
    id: string | number;
    rawCollection?: Record<string, unknown> & { id: string | number; name?: string };
};

type SidePanelProps = {
    items: GridItemLike[];
    renderItem: (item: GridItemLike, index: number, style: Record<string, unknown>) => { props: { onClick?: () => void } };
};

/**
 * 開啟歌手頁上的一張專輯。網格：與點專輯側欄那一行同一個回撥（先把相機挪過去，320ms 後壓棧）。TUI：雙擊那一行
 * （專輯列表是視窗化的，行不在 DOM 裡時退回 surface 收到的 onOpenAlbum，連結提示用 core 的 artistAlbumLink——
 * 與 TUI 自己開啟專輯時交給宿主的同一份）。
 */
export const openArtistAlbum = (albumId: string): boolean => {
    const fiber = artistFiber();
    if (!fiber) return false;
    const panel = propsOf<SidePanelProps>(findPresentComponent(SidePanelList, fiber));
    if (!panel) {
        const row = firstHostElement(fiber)?.querySelector<HTMLElement>(`[data-library-entry="${CSS.escape(artistAlbumEntryKey({ id: albumId }))}"]`);
        if (row) {
            row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            return true;
        }
        const props = propsOf<ArtistViewProps & { onOpenAlbum?: (id: string | number, album?: unknown) => void }>(fiber);
        const album = props?.resource?.getSnapshot().albums.find(candidate => String(candidate.id) === albumId);
        if (!album || !props?.collection || !props.onOpenAlbum) return false;
        const link = artistAlbumLink(album, {
            source: props.collection.source,
            providerId: props.collection.source === 'online' ? props.collection.providerId : undefined,
        });
        props.onOpenAlbum(link.id, link);
        return true;
    }
    const index = panel.items.findIndex(item => String(item.rawCollection?.id ?? item.id) === albumId);
    if (index < 0) return false;
    const row = panel.renderItem(panel.items[index], index, {});
    if (!row.props.onClick) return false;
    row.props.onClick();
    return true;
};

/** 瀏覽會話裡在場歌手頁的語義焦點（條目鍵 song:… / album:…）；沒有歌手頁時為 null。 */
export const readArtistFocus = (): string | null => {
    const props = propsOf<ArtistViewProps>(artistFiber());
    if (!props?.collection) return null;
    return getLibraryBrowseSession(artistSessionKey(props.collection, props.resource)).focusedEntryKey;
};

/** 網格歌手頁此刻聚焦的那張卡的條目鍵（頭像 / 簡介卡或不是網格時為 null）。 */
export const readArtistGridFocus = (): string | null => {
    const focused = findPresentComponents(PolaroidCard, artistFiber())
        .map(card => propsOf<{ isFocused?: boolean; item?: { rawTrack?: SongResult; rawCollection?: { id: string | number } } }>(card))
        .find(props => props?.isFocused);
    if (!focused?.item) return null;
    if (focused.item.rawTrack) return artistSongEntryKey(focused.item.rawTrack);
    if (focused.item.rawCollection) return artistAlbumEntryKey(focused.item.rawCollection);
    return null;
};

/** 開啟網格歌手頁的專輯側欄或資訊面板（側欄按鈕的回撥；標題是一個可點的按鈕）；TUI 沒有這兩個面板，返回 false。 */
export const openArtistPanel = (panel: 'side' | 'cut-in'): boolean => {
    const fiber = artistFiber();
    if (!fiber) return false;
    if (panel === 'side') {
        const button = propsOf<{ onOpenList: () => void }>(findPresentComponent(GridListSearchButton, fiber));
        if (!button) return false;
        button.onOpenList();
        return true;
    }
    const title = firstHostElement(fiber)?.querySelector<HTMLButtonElement>('button[aria-expanded]');
    if (!title) return false;
    title.click();
    return true;
};
