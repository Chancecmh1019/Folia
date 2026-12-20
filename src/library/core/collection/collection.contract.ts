import type { LocalLibraryGroup } from '../../../types';
import type {
    OnlineProviderId,
    ProviderArtistSummary,
    ProviderCollection,
    ProviderUser,
} from '../../../types/onlineMusic';

// src/library/core/collection/collection.contract.ts
// 集合描述的契約：首頁、搜尋、播放器面板開啟集合時交給導航棧和集合檢視的那份資料。
// 原先定義在 components/app/home/gridViewCollectionAdapters.ts，store 為了拿型別不得不反向依賴元件目錄；
// 放到 types 之後，元件、store、Library Core 都從這裡取；R1 起隨 Library Core 歸到 core（原 src/types/libraryCollection.ts，現 core/collection/collection.contract.ts）。

export type GridViewCollectionSource = 'online' | 'local' | 'navidrome';

/**
 * 根集合從哪裡開啟（導航棧的 origin）：首頁卡片、搜尋結果、播放器面板。返回到底時落回這裡；
 * 'home' 時網格的反向移形換影可以落回首頁那張卡。原定義在 stores/useCollectionNavigationStore（那裡仍轉出）。
 */
export type CollectionNavigationOrigin = 'home' | 'search' | 'player';
export type NavidromeGridViewCollectionType = 'album' | 'playlist' | 'artist' | 'random' | 'favorites';

export interface BaseGridViewCollectionDescriptor {
    source: GridViewCollectionSource;
    id: string | number;
    name: string;
    type: string;
    coverUrl?: string;
    description?: string;
    trackCount?: number;
    albumCount?: number;
    isOwned?: boolean;
    artists?: ProviderArtistSummary[];
    aliases?: string[];
    publishedAt?: number;
    publisher?: string;
    playCount?: number;
    updatedAt?: number;
    tracksUpdatedAt?: number;
    isLiked?: boolean;
    providerData?: ProviderCollection['providerData'];
    creator?: ProviderUser;
    albumArtist?: string;
    albumYear?: number;
    albumGenre?: string;
    /** 專輯總時長，單位秒（Navidrome 的 album.duration）。 */
    albumDuration?: number;
    albumCompany?: string;
    albumPublishTime?: number;
}

export interface LocalGridViewCollectionDescriptor extends BaseGridViewCollectionDescriptor {
    source: 'local';
    type: LocalLibraryGroup['type'];
    id: string;
    songIds: string[];
    entityId?: string;
    playlistId?: string;
    isVirtual?: boolean;
    /**
     * 由集合裡的歌推出來的自動封面（宿主在交給集合層的描述上寫；沒有時為 null）。設了自定義集合封面時 coverUrl 是那張，
     * 這裡仍是自動的：畫曲目本身（專輯牆）的地方用它，集合封面不影響集合裡的歌。沒寫（undefined）時就是 coverUrl。
     */
    automaticCoverUrl?: string | null;
}

export interface NavidromeGridViewCollectionDescriptor extends BaseGridViewCollectionDescriptor {
    source: 'navidrome';
    type: NavidromeGridViewCollectionType;
    id: string;
    editable?: boolean;
}

export interface OnlineGridViewCollectionDescriptor extends BaseGridViewCollectionDescriptor {
    source: 'online';
    providerId: OnlineProviderId;
    raw?: any;
}

export type GridViewCollectionDescriptor =
    | OnlineGridViewCollectionDescriptor
    | LocalGridViewCollectionDescriptor
    | NavidromeGridViewCollectionDescriptor;

/** 與渲染形態無關的名字；新程式碼用它，舊的 GridView* 名字保留作相容。 */
export type LibraryCollectionDescriptor = GridViewCollectionDescriptor;

/**
 * 集合導航棧的快照：根集合從哪裡開啟，以及從根到當前層的每一層（可能有重複的集合，規則見 core/collection/collectionNavigation）。
 * 原定義在 stores/useCollectionNavigationStore（那裡仍轉出）；純規則要用它，所以放在契約裡。
 */
export type CollectionNavigationSnapshot = {
    origin: CollectionNavigationOrigin;
    stack: GridViewCollectionDescriptor[];
};

/** 判定集合身份需要的最少欄位：線上集合必須帶 provider。 */
export type LibraryCollectionIdentity =
    | Pick<OnlineGridViewCollectionDescriptor, 'source' | 'providerId' | 'type' | 'id'>
    | Pick<LocalGridViewCollectionDescriptor | NavidromeGridViewCollectionDescriptor, 'source' | 'type' | 'id'>;
