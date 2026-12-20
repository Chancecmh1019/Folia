import type { LibraryHiddenScope } from '../directory/directory.contract';
import type { LibraryHomeTabKey } from './homeModel.contract';
import { resolveHomeDirectoryKey, resolveHomeHiddenScope } from './homeSources';
import { localHomeSectionOfRow } from './localHomeModel';
import { useNavidromeHomeSectionStore } from './navidrome/useNavidromeHomeSectionStore';

// src/library/core/home/useLibraryHomeDirectory.ts
// 首頁當前列表是哪個目錄：目錄會話 key 與隱藏作用域（規則在 core/home/homeSources）。本地 section 來自應用的
// 本地導航狀態（activeRow），Navidrome section 來自它的 store。首頁只在這裡算一次，交給三個列表檢視。

export const useLibraryHomeDirectory = ({
    tab,
    providerId,
    localRow,
}: {
    tab: LibraryHomeTabKey;
    providerId: string;
    localRow: number;
}): { directoryKey: string; hiddenScope: LibraryHiddenScope } => {
    const navidromeSection = useNavidromeHomeSectionStore(state => state.section);
    return {
        directoryKey: resolveHomeDirectoryKey({
            tab,
            providerId,
            localSection: localHomeSectionOfRow(localRow).key,
            navidromeSection,
        }),
        hiddenScope: resolveHomeHiddenScope(tab, providerId),
    };
};
