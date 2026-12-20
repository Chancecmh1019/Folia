import React, { type MouseEvent } from 'react';
import { NotebookPen, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisItem } from './bravaisLayer';
import type { BravaisFocusCardActions } from './BravaisFocusCardBody';

// src/library/suites/bravais/BravaisTileQuickActions.tsx
// 歌曲磁貼與聚焦卡右上角懸浮才出現的兩顆按鈕：加入速記簿、收藏到歌單（應用的歌單選擇器，含「我喜歡」）。
// 顯隱只靠 CSS（磁貼 :hover / 鍵盤聚焦，bravaisCollection.css 的 .bravais-tile-quick），不為懸停多一次 React 渲染；
// 能不能做由 surface 判定（canCollect / canSaveToPlaylist），一顆都沒有就不畫。點選不冒泡到磁貼（磁貼的點選是展開）。
// 按鈕與聚焦卡的「⋯」同一種（bravais-chrome-button：靜止時只有圖示，懸停才出現圓角框），不用深色圓底。

/** 太小的磁貼（拼貼裡的 1×1 碎片）不放：兩顆按鈕會把封面蓋滿。 */
export const BRAVAIS_QUICK_ACTIONS_MIN_WIDTH = 120;

type BravaisTileQuickActionsProps = {
    slotKey: string;
    item: BravaisItem;
    actions: Pick<BravaisFocusCardActions, 'canCollect' | 'collect' | 'canSaveToPlaylist' | 'saveToPlaylist'>;
    /** 聚焦卡上：右上角已有「⋯」，排到它左邊。 */
    beside?: 'more';
};

const BravaisTileQuickActions: React.FC<BravaisTileQuickActionsProps> = ({ slotKey, item, actions, beside }) => {
    const { t } = useTranslation();
    if (item.kind !== 'track' || item.unavailable) return null;
    const buttons = [
        ...(actions.canCollect(item.key)
            ? [{ id: 'collect', label: t('scratchpad.collect'), icon: NotebookPen, run: () => actions.collect(slotKey) }]
            : []),
        ...(actions.canSaveToPlaylist(item.key)
            ? [{ id: 'save-to-playlist', label: t('playlist.saveToPlaylist'), icon: Star, run: () => actions.saveToPlaylist(slotKey) }]
            : []),
    ];
    if (buttons.length === 0) return null;
    return (
        <span className="bravais-tile-quick" data-beside={beside}>
            {buttons.map(({ id, label, icon: Icon, run }) => (
                <button
                    key={id}
                    type="button"
                    className="bravais-chrome-button"
                    data-bravais-action={id}
                    aria-label={label}
                    title={label}
                    onClick={(event: MouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        // 滑鼠點的：焦點交還給牆（留在按鈕上的話方向鍵、Enter 都歸它，按鈕也一直亮著）。
                        if (event.detail > 0) event.currentTarget.blur();
                        run();
                    }}
                >
                    <Icon aria-hidden />
                </button>
            ))}
        </span>
    );
};

export default BravaisTileQuickActions;
