import type { LocalLibraryAssignment, LocalLibraryEntity, LocalLibraryEntityKind } from '../types/localLibrary';
import Dexie from 'dexie';
import { appDatabase } from './appDatabase';

// src/services/localLibraryEntityRepository.ts
// Exposes typed entity reads used by catalog transactions and local-library UI adapters.

export const getLocalLibraryEntities = async (kind?: LocalLibraryEntityKind): Promise<LocalLibraryEntity[]> => (
  kind
    ? await appDatabase.local_library_entities.where('kind').equals(kind).toArray()
    : await appDatabase.local_library_entities.toArray()
);

export const getLocalLibraryAssignments = async (): Promise<LocalLibraryAssignment[]> => (
  await appDatabase.local_library_assignments.toArray()
);

export const getLocalLibraryAssignment = async (songId: string): Promise<LocalLibraryAssignment | undefined> => (
  await appDatabase.local_library_assignments.get(songId)
);

type LocalLibraryCatalogSnapshot = {
  entities: LocalLibraryEntity[];
  assignments: LocalLibraryAssignment[];
};

const CATALOG_TABLE_NAMES = ['local_library_entities', 'local_library_assignments'] as const;
const catalogPartPrefixes = CATALOG_TABLE_NAMES.map(tableName => `idb://${appDatabase.name}/${tableName}/`);

// 進行中或已完成的目錄快照讀取；目錄兩張表任何一次寫提交後清空。
let cachedCatalogSnapshot: Promise<LocalLibraryCatalogSnapshot> | null = null;

/** 丟棄快取的目錄快照，下一次讀取重新訪問 IndexedDB。 */
export const invalidateLocalLibraryCatalogSnapshot = (): void => {
  cachedCatalogSnapshot = null;
};

// storagemutated 在寫事務提交後觸發，覆蓋 put / bulkPut / delete / clear，也覆蓋 clearAllData 刪庫重建
// （重建時 Dexie 以全部表為範圍觸發一次）和其它標籤頁經 BroadcastChannel 傳來的寫入。
// 在提交後而不是寫入時失效：寫入時失效的話，提交前開始的讀還會把舊資料重新放回快取。
// 頁面從 bfcache 恢復時 Dexie 發的是 { all }，不帶表名，期間別的標籤頁可能寫過目錄，同樣要失效。
Dexie.on('storagemutated', parts => {
  if ('all' in parts || Object.keys(parts).some(part => catalogPartPrefixes.some(prefix => part.startsWith(prefix)))) {
    invalidateLocalLibraryCatalogSnapshot();
  }
});

const readLocalLibraryCatalogSnapshot = (): Promise<LocalLibraryCatalogSnapshot> => appDatabase.transaction(
  'r',
  [appDatabase.local_library_entities, appDatabase.local_library_assignments],
  async () => ({
    entities: await appDatabase.local_library_entities.toArray(),
    assignments: await appDatabase.local_library_assignments.toArray(),
  }),
);

/**
 * Reads both entity tables in one transaction so consumers never combine different catalog revisions.
 *
 * 結果在目錄表下一次寫提交前一直複用：每次切本地歌都要讀它，兩張表隨曲庫線性增長，整表讀放在出聲前太貴。
 * 返回的陣列和物件被所有呼叫方共享，只讀使用，不要原地修改。
 * 在 Dexie 事務裡呼叫時不走快取：事務內自己的寫還沒提交，快取看不到。
 */
export const getLocalLibraryCatalogSnapshot = async (): Promise<LocalLibraryCatalogSnapshot> => {
  if (Dexie.currentTransaction) return await readLocalLibraryCatalogSnapshot();
  if (cachedCatalogSnapshot) return await cachedCatalogSnapshot;

  const pending = readLocalLibraryCatalogSnapshot();
  cachedCatalogSnapshot = pending;
  // 讀失敗不快取；讀的過程中目錄被寫過時，上面的監聽已經把 cachedCatalogSnapshot 清掉，這次結果只交給本次呼叫方。
  pending.catch(() => {
    if (cachedCatalogSnapshot === pending) cachedCatalogSnapshot = null;
  });
  return await pending;
};

export const resolveEntityRedirect = async (entityId: string): Promise<LocalLibraryEntity | undefined> => {
  const visited = new Set<string>();
  let entity = await appDatabase.local_library_entities.get(entityId);
  while (entity?.mergedInto && !visited.has(entity.id)) {
    visited.add(entity.id);
    entity = await appDatabase.local_library_entities.get(entity.mergedInto);
  }
  return entity;
};

