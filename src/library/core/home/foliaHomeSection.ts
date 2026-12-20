import { create } from 'zustand';

// src/library/core/home/foliaHomeSection.ts
// 首頁 Folia 組的二級頁籤：歌單（聚合歌單）與標籤（速記簿「時刻」裡打的標籤，一個標籤一張卡）。
// 網格與 Bravais 共用這一個選擇（換樣式不丟）；只在這次執行裡記著，重開回到歌單。

export type FoliaHomeSection = 'playlists' | 'tags';

export const FOLIA_HOME_SECTIONS: readonly { key: FoliaHomeSection; labelKey: string }[] = [
    { key: 'playlists', labelKey: 'home.foliaSectionPlaylists' },
    { key: 'tags', labelKey: 'home.foliaSectionTags' },
];

export const isFoliaHomeSection = (value: string): value is FoliaHomeSection => value === 'playlists' || value === 'tags';

type FoliaHomeSectionState = {
    section: FoliaHomeSection;
    setSection: (section: FoliaHomeSection) => void;
};

export const useFoliaHomeSectionStore = create<FoliaHomeSectionState>(set => ({
    section: 'playlists',
    setSection: section => set({ section }),
}));
