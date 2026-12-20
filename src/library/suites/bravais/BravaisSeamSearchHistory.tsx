import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

// src/library/suites/bravais/BravaisSeamSearchHistory.tsx
// 縫裡那個全域性搜尋框的搜尋歷史：貼在「搜尋」按鈕下面，一條一個標籤，標籤點了就再搜一次，
// 右邊的叉刪這一條，右上角「清空」刪整份。資料是全域性那一份（useSearchNavigationStore 的 searchHistory）。
// 這裡不用 Tailwind 的玻璃面板，樣式在 bravaisHome.css 的 `.bravais-search-history`：縫裡的底色是牆的，
// 只能靠 currentColor 混出來，和首頁那層浮在 3D 牆上的面板不是一回事。

type BravaisSeamSearchHistoryProps = {
    items: readonly string[];
    onPick: (query: string) => void;
    onRemove: (query: string) => void;
    onClear: () => void;
};

const BravaisSeamSearchHistory: React.FC<BravaisSeamSearchHistoryProps> = ({ items, onPick, onRemove, onClear }) => {
    const { t } = useTranslation();
    if (items.length === 0) return null;

    return (
        <div className="bravais-search-history" data-bravais-search-history>
            <div className="bravais-search-history-head">
                <span>{t('home.searchHistory')}</span>
                <button type="button" data-bravais-seam-action="clear-search-history" onClick={onClear}>
                    {t('home.searchHistoryClear')}
                </button>
            </div>
            <div className="bravais-search-history-tags">
                {items.map(item => (
                    <span key={item} className="bravais-search-history-tag">
                        <button
                            type="button"
                            className="bravais-search-history-pick"
                            data-bravais-seam-action="pick-search-history"
                            onClick={() => onPick(item)}
                            title={item}
                        >
                            {item}
                        </button>
                        <button
                            type="button"
                            className="bravais-search-history-remove"
                            aria-label={t('home.searchHistoryRemove', { query: item })}
                            title={t('home.searchHistoryRemove', { query: item })}
                            onClick={() => onRemove(item)}
                        >
                            <X aria-hidden />
                        </button>
                    </span>
                ))}
            </div>
        </div>
    );
};

export default BravaisSeamSearchHistory;
