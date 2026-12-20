import type { SongResult } from '../../../types';
import type { MediaId, ProviderCollection } from '../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';

// src/library/core/shared/resource.contract.ts
// Library Core 的公共契約：集合資源（載入狀態與已取得的曲目）。能力、埠、變更動作和瀏覽會話的契約
// 在同目錄的 capability / ports / mutations / session 裡（原先都在 src/types/libraryUi.ts）。
// 這裡只有資料與語義標記，不出現 ReactNode、DOM 幾何或動畫值；任何 renderer 都按同一份契約消費。

export type CollectionResourceKind = 'online' | 'navidrome' | 'static';

/** idle：還沒開始；loading：首屏或重新載入中（已有曲目會保留）；ready / error：本輪結束。 */
export type CollectionLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * 存判別式而不是成品文案：翻譯在渲染時做，切換語言才能跟著變。`cause` 是丟擲來的那個錯（線上集合）：renderer 可以拿它
 * 把失敗分成有名字的情況再說（網格用 services/onlineMusic/failure 的 onlineFailureOf）；`message` 是那個錯的原話。
 */
export type CollectionLoadError =
    | { kind: 'not-public'; cause?: unknown }
    | { kind: 'generic'; message: string; cause?: unknown };

/** 後臺補頁：沒有 / 進行中 / 在某個上游 offset 處中斷（可續傳）。 */
export type CollectionSyncState =
    | { status: 'none' }
    | { status: 'syncing' }
    | { status: 'interrupted'; message: string; offset: number; cause?: unknown };

/**
 * 這次更新該怎麼渲染：urgent 立即提交；background 是可打斷的整表更新（大歌單的分頁），
 * renderer 應放進 transition，必要時（例如拖拽中）可以暫存到合適的時機再提交。
 */
export type CollectionUpdateHint = 'urgent' | 'background';

/**
 * 集合的詳情，renderer 把它蓋在集合描述上畫頁頭。線上集合是平臺給的 ProviderCollection；Navidrome 專輯是 getAlbum 讀回來的
 * 專輯資訊（沒有 providerId，帶專輯歌手、年份、流派、時長）：從歌曲跳到專輯時描述裡只有 id 和名字，頁頭靠它補全。
 */
export type CollectionDetail =
    & Omit<ProviderCollection, 'providerId'>
    & { providerId?: ProviderCollection['providerId'] }
    & Pick<LibraryCollectionDescriptor, 'albumArtist' | 'albumYear' | 'albumGenre' | 'albumDuration'>;

export interface CollectionResourceSnapshot {
    readonly key: string;
    readonly kind: CollectionResourceKind;
    /** 當前載入所對應的集合版本（見 collectionRevision）。 */
    readonly revision: string;
    readonly status: CollectionLoadStatus;
    /** 已取得的曲目；每次變化都是新陣列，從不原地修改。 */
    readonly tracks: SongResult[];
    readonly error: CollectionLoadError | null;
    /**
     * 只在 error 不為空時有意義：這次失敗的是「同一版本的集合從頭重讀」，而手上的曲目是上一次整張讀完的那份——
     * 列表仍然是全的（定位正在播放的歌可以答「不在這裡」）。集合版本變了之後的重讀失敗不算：手上的那份已知過期。
     */
    readonly tracksWhole?: boolean;
    readonly sync: CollectionSyncState;
    /** 集合的詳情（封面、簡介、總數等；Navidrome 只有專輯有），沒有時為 null。 */
    readonly detail: CollectionDetail | null;
    readonly hint: CollectionUpdateHint;
    /** 每次從頭載入都會遞增；renderer 據此丟掉暫存的舊頁。 */
    readonly generation: number;
}

export type CollectionResourceContext = {
    currentUserId?: MediaId | null;
};

export interface CollectionResource {
    readonly key: string;
    readonly kind: CollectionResourceKind;
    getSnapshot(): CollectionResourceSnapshot;
    /** 返回退訂函式。 */
    subscribe(listener: () => void): () => void;
    /** 讓資源對齊這份集合描述；同一版本重複呼叫不會重複請求。 */
    ensure(descriptor: LibraryCollectionDescriptor, context: CollectionResourceContext): void;
    /** 跳過快取從頭重新載入；正在載入時忽略。 */
    reload(): void;
    /** 從中斷的 offset 續傳後臺補頁。 */
    resumeSync(): void;
    /** 釋放後再次開啟同一集合時，能否直接沿用這份已載入的結果。 */
    canReuse(descriptor: LibraryCollectionDescriptor): boolean;
    /** 不再有人看：停止進行中的請求與補頁，保留已取得的資料。 */
    pause(): void;
    dispose(): void;
    /**
     * 權威提交：變更動作層（core/collection/mutations/collectionMutations.service）在上游確認後呼叫。立即記下刪除
     * （後續分頁不會再帶回來）、立即提交併以 urgent 通知，並讓快取失效；返回的 Promise 在快取寫完後完成。
     * 介面上的退出動畫是 renderer 自己的事（網格用快照門的展示保持按住當前一幀），資源不等它。
     */
    removeTracks(match: (track: SongResult) => boolean): Promise<void>;
    /**
     * 只刪第 index 個條目（重複條目裡的這一個，例如 Navidrome 按原始下標刪歌）；該位置已不是
     * expectedKey（playback key）時拒絕並返回 false。線上資源按歌去重、按墓碑過濾後續分頁，
     * 單個重複條目記不了墓碑，所以同一首還有別的條目時也拒絕（線上刪除按歌走 removeTracks）。
     */
    removeAt(index: number, expectedKey: string): boolean;
    /** 把第 index 首替換為 next；該位置已不是 expectedKey 時拒絕並返回 false。 */
    replaceTrackAt(index: number, expectedKey: string, next: SongResult): boolean;
    /** 用 load 的結果整體替換曲目（例如切換每日推薦的日期），不分頁、不寫快取；失敗時保持原樣並返回 false。 */
    replaceAll(load: () => Promise<SongResult[]>): Promise<boolean>;
}
