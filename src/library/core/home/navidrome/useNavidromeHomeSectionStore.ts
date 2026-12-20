import { create } from 'zustand';
import { DEFAULT_NAVIDROME_HOME_SECTION, isNavidromeHomeSection, type NavidromeHomeSection } from './navidromeHomeModel';

// src/library/core/home/navidrome/useNavidromeHomeSectionStore.ts
// Navidrome 頁簽上次停在哪個 section（原先是 NavidromeGrid3DView 的元件狀態，掛載時讀一次 localStorage、
// 每次切換寫回）。提到 store 後任何 suite 的首頁讀寫同一份；localStorage 鍵與取值原樣保留，舊的記憶不會丟。

const NAVIDROME_LAST_SECTION_KEY = 'folia_navidrome_last_section';

const readStoredSection = (): NavidromeHomeSection => {
    if (typeof window === 'undefined') return DEFAULT_NAVIDROME_HOME_SECTION;
    try {
        const saved = localStorage.getItem(NAVIDROME_LAST_SECTION_KEY);
        if (isNavidromeHomeSection(saved)) return saved;
    } catch (e) {
        console.warn('[NavidromeGrid3DView] Failed to restore navidrome last section:', e);
    }
    return DEFAULT_NAVIDROME_HOME_SECTION;
};

const writeStoredSection = (section: NavidromeHomeSection) => {
    try {
        localStorage.setItem(NAVIDROME_LAST_SECTION_KEY, section);
    } catch (e) {
        console.warn('[NavidromeGrid3DView] Failed to save navidrome last section:', e);
    }
};

type NavidromeHomeSectionState = {
    section: NavidromeHomeSection;
    setSection: (section: NavidromeHomeSection) => void;
    /** 從儲存重新讀一遍（探針模擬重啟時用）。 */
    hydrate: () => void;
};

export const useNavidromeHomeSectionStore = create<NavidromeHomeSectionState>((set, get) => ({
    section: readStoredSection(),
    setSection: (section) => {
        writeStoredSection(section);
        if (get().section !== section) set({ section });
    },
    hydrate: () => set({ section: readStoredSection() }),
}));
