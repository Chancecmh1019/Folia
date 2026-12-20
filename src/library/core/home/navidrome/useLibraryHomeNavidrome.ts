import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { NavidromeConfig } from '../../../../types/navidrome';
import type { LibraryHomeCard, LibraryHomeListAction, LibraryNavidromeHomeResource } from '../homeModel.contract';
import {
    buildNavidromeSectionCards,
    NAVIDROME_HOME_SECTIONS,
    navidromeSectionEmptyKey,
    navidromeSectionLabelKey,
    resolveNavidromeHomeActions,
    type NavidromeHomeSection,
} from './navidromeHomeModel';
import { useNavidromeHomeSectionStore } from './useNavidromeHomeSectionStore';
import { navidromeApi } from '../../../../services/navidromeService';

// src/library/core/home/navidrome/useLibraryHomeNavidrome.ts
// Navidrome 頁籤的模型：概覽資源（首頁宿主持有的 core/home/navidrome/navidromeHomeLibrary.service，進頁籤時 ensure——離開頁籤
// 時宿主讓它作廢，與原先每次進頁籤都重新請求一致；換 suite 不再請求）、當前 section（store 記憶）、各 section 的
// 文案、當前 section 的卡片與重新整理動作。

export type LibraryHomeNavidrome = {
    /** 沒有配置時為 null（顯示「去設定」）。 */
    config: NavidromeConfig | null;
    section: NavidromeHomeSection;
    setSection: (section: NavidromeHomeSection) => void;
    sections: { key: NavidromeHomeSection; label: string; active: boolean }[];
    title: string;
    items: LibraryHomeCard[];
    /** 五個 section 各自的卡片（與 items 同一份；首頁的直達入口要看當前 section 之外的卡片，例如歌單裡的隨機 / 收藏）。 */
    cardsBySection: Readonly<Record<NavidromeHomeSection, LibraryHomeCard[]>>;
    isLoading: boolean;
    emptyMessage: string;
    actions: LibraryHomeListAction[];
    refresh: () => Promise<void>;
};

export const useLibraryHomeNavidrome = (resource: LibraryNavidromeHomeResource): LibraryHomeNavidrome => {
    const { t } = useTranslation();
    // 概覽資源屬於首頁宿主（homeResources.navidromeOverview）：這裡只 ensure，換 suite 掛上的新 surface 不會再讀；
    // 宿主在離開 Navidrome 頁籤或首頁時讓它作廢，下次進頁籤重讀。
    useEffect(() => {
        void resource.ensure();
    }, [resource]);
    const { config, isLoading, data } = useSyncExternalStore(resource.subscribe, resource.getSnapshot);
    const section = useNavidromeHomeSectionStore(state => state.section);
    const setSection = useNavidromeHomeSectionStore(state => state.setSection);

    // 五個 section 的卡片一起組裝、只隨資料變（與原先各自 memo 一樣）：切 section 不重挑虛擬歌單的隨機封面。
    const cardsBySection = useMemo(() => {
        const cards = { albums: [], 'recently-added': [], 'recently-played': [], playlists: [], artists: [] } as Record<NavidromeHomeSection, LibraryHomeCard[]>;
        if (!config) return cards;
        const coverArtUrl = (coverArtId: string, size?: number) => navidromeApi.getCoverArtUrl(config, coverArtId, size);
        for (const entry of NAVIDROME_HOME_SECTIONS) {
            cards[entry.key] = buildNavidromeSectionCards(entry.key, data, { t, coverArtUrl });
        }
        return cards;
    }, [config, data, t]);
    const items = cardsBySection[section];

    const sections = useMemo(() => NAVIDROME_HOME_SECTIONS.map(entry => ({
        key: entry.key,
        label: t(entry.labelKey),
        active: entry.key === section,
    })), [section, t]);

    const refresh = useCallback(() => resource.load(), [resource]);

    return {
        config,
        section,
        setSection,
        sections,
        title: t(navidromeSectionLabelKey(section)),
        items,
        cardsBySection,
        isLoading,
        emptyMessage: t(navidromeSectionEmptyKey(section)),
        actions: resolveNavidromeHomeActions(isLoading),
        refresh,
    };
};
