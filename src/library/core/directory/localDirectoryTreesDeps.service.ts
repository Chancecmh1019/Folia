import { loadLocalLibraryDirectoryTrees } from '../../../services/localLibraryDirectoryTree';
import type { LocalDirectoryTreesDeps } from './localDirectoryTrees.service';

// src/library/core/directory/localDirectoryTreesDeps.service.ts
// 本地資料夾樹的預設裝配：經曲庫服務讀匯入根的快照（services/localLibraryDirectoryTree）。單測注入假 loadTrees。

export const localDirectoryTreesDeps: LocalDirectoryTreesDeps = {
    loadTrees: songs => loadLocalLibraryDirectoryTrees(songs),
};
