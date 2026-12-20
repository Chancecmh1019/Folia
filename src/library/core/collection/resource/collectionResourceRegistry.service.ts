import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { CollectionResource } from '../../shared/resource.contract';
import { createResourceRegistry, type ResourceRegistry, type ResourceRegistryOptions } from '../../shared/resourceRegistry.service';

// src/library/core/collection/resource/collectionResourceRegistry.service.ts
// 資源的生命週期：誰在用、什麼時候停、什麼時候可以複用。
//
// - peekOrCreate 在渲染期呼叫，只建立物件、不發請求（請求由 ensure 觸發）；
// - retain 在 effect 裡呼叫並返回釋放函式。StrictMode 會同步地「掛載 → 解除安裝 → 掛載」，
//   所以釋放後先等一個寬限期，期間重新 retain 就什麼都不發生，不會重複請求；
// - 只被 peek、一直沒被 retain 的例項（渲染被丟棄）過一段時間後銷燬；
// - 最後一個使用者離開後資源先暫停；能複用的線上資源放進一個有界的 LRU，其餘直接銷燬。
//   複用與否由資源自己判斷（版本相同、快照有效或無版本集合仍在短時複用期內、已載入完或中斷），
//   所以複用不會繞過原先「重進時按曲目更新時間或記憶體複用時限校驗快取」的規則。
// P4.1 起機制本身挪到 resourceRegistry（歌手資源共用），這裡只定「只有在線資源進 LRU」。

export type CollectionResourceRegistryOptions = ResourceRegistryOptions;

export type CollectionResourceRegistry = ResourceRegistry<CollectionResource, LibraryCollectionDescriptor>;

export const createCollectionResourceRegistry = (
    options: CollectionResourceRegistryOptions = {},
): CollectionResourceRegistry => createResourceRegistry<CollectionResource, LibraryCollectionDescriptor>({
    ...options,
    retainable: resource => resource.kind === 'online',
});

/** 應用裡共用的那一個。 */
export const collectionResourceRegistry = createCollectionResourceRegistry();
