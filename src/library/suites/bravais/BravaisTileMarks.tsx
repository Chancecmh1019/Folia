import React, { type MouseEvent } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisItem } from './bravaisLayer';
import { BRAVAIS_SPECIAL_ICONS } from './bravaisSpecialIcons';

// src/library/suites/bravais/BravaisTileMarks.tsx
// 首頁磁貼右上角的兩種記號（B9，設計稿 §10.5）：
// - 眼睛按鈕：只有歌單類卡片有（core 判定可隱藏），平時懸停才出現，管理隱藏視圖裡常駐（stage 根節點的
//   is-managing-hidden）；點它切換隱藏（directory-toggle-hidden），不冒泡到磁貼的點選。
// - 勾：批次模式裡選中的卡片（未選中的由磁貼本身灰度 + 半透明）。
// - X：集合頁刪除模式裡的歌曲磁貼（item.removable），常駐；點它把這首移出歌單（進草稿，見 useBravaisDeleteMode）。
// 左上角的型別標籤也在這裡（BravaisTileBadge）：特殊集合的標籤是強調色底 + 小圖示。

/**
 * 左上角的型別標籤（Lattice 的 .lattice-poster-badge）。特殊集合（item.special：我喜歡的音樂、私人 FM、全部歌曲…）的標籤
 * 換一身：強調色底、底色字，前面一個小圖示（與縫裡直達入口同一個，bravaisSpecialIcons），掛 is-special 與
 * data-bravais-special；文字仍是種類（歌單 / 電臺 / 資料夾），讀屏不念圖示。普通卡片原樣。
 * 歌曲的序號（item.badgeIsIndex：集合頁、歌手頁的歌曲）掛 is-index：「只顯示正在播放的序號」開著時，牆面根上的
 * has-badge-current-only 把不是正在播放的那些藏起來（wall.css）；帶文字的型別標籤（首頁卡片、探索頁）照舊。
 */
export const BravaisTileBadge: React.FC<{ item: BravaisItem; current: boolean }> = ({ item, current }) => {
    const Icon = item.special ? BRAVAIS_SPECIAL_ICONS[item.special] : null;
    return (
        <span
            className={`lattice-poster-badge${item.badgeIsIndex ? ' is-index' : ''}${current ? ' is-current' : ''}${Icon ? ' is-special' : ''}`}
            data-bravais-special={item.special}
        >
            {Icon && <Icon aria-hidden className="bravais-badge-icon" />}
            {item.badge}
        </span>
    );
};

type BravaisTileMarksProps = {
    item: BravaisItem;
    onToggleHidden?: () => void;
    onRemove?: () => void;
};

const BravaisTileMarks: React.FC<BravaisTileMarksProps> = ({ item, onToggleHidden, onRemove }) => {
    const { t } = useTranslation();
    const removeLabel = t('libraryBravaisCollection.deleteModeRemoveItem', { title: item.title });
    const remove = (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        onRemove?.();
    };
    const hidden = Boolean(item.hidden);
    const label = t(hidden ? 'libraryBravaisHome.unhide' : 'libraryBravaisHome.hide');
    const toggle = (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        onToggleHidden?.();
    };
    return (
        <>
            {item.hideable && onToggleHidden && (
                <button
                    type="button"
                    className={`bravais-tile-eye${hidden ? ' is-hidden' : ''}`}
                    data-bravais-action="toggle-hidden"
                    aria-pressed={hidden}
                    aria-label={label}
                    title={label}
                    onClick={toggle}
                >
                    {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </button>
            )}
            {item.removable && onRemove && (
                <button
                    type="button"
                    className="bravais-tile-remove"
                    data-bravais-action="remove-entry"
                    aria-label={removeLabel}
                    title={removeLabel}
                    tabIndex={-1}
                    onClick={remove}
                    onDoubleClick={event => event.stopPropagation()}
                >
                    <X aria-hidden />
                </button>
            )}
            {item.selected && (
                <span className="bravais-tile-check" data-bravais-selected aria-hidden>
                    <Check />
                </span>
            )}
        </>
    );
};

export default BravaisTileMarks;
