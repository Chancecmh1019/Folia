import { type MouseEvent } from 'react';
import { NotebookPen, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { collectToScratchpad } from '../../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { isStagePlaybackSong } from '../../../utils/appPlaybackGuards';
import type { LatticeSongTile } from './latticeModel';

// src/components/app/lattice/LatticeQuickActions.tsx
// Lattice 牆上歌曲海報右上角、指標停在海報上才出現的兩顆按鈕：加入速記簿、收藏到歌單（應用的歌單選擇器，含「我喜歡」）。
// 與資料庫牆 bravais 的磁貼懸浮按鈕（BravaisTileQuickActions）同一組動作；顯隱只靠 CSS（Lattice.css 的 .lattice-quick），
// 不為懸停多一次 React 渲染。按鈕在海報裡：牆的拖動（useWallPointerPan）和海報的點選（展開）都跳過按鈕，不用另攔。

/** 太小的海報不放：兩顆按鈕會把封面蓋滿。 */
const LATTICE_QUICK_ACTIONS_MIN_WIDTH = 120;

type LatticeQuickActionsProps = {
    tile: LatticeSongTile;
    /** 海報的寬（世界座標），太小不畫。 */
    width: number;
    /** 展開的海報上才進 Tab 順序：牆上幾百張海報每張多兩個 Tab 停靠點，鍵盤在牆上就走不動了。 */
    expanded: boolean;
};

const LatticeQuickActions = ({ tile, width, expanded }: LatticeQuickActionsProps) => {
    const { t } = useTranslation();
    if (width < LATTICE_QUICK_ACTIONS_MIN_WIDTH) return null;
    const { song } = tile;
    const buttons = [
        ...(!isStagePlaybackSong(song)
            ? [{
                id: 'collect',
                label: t('scratchpad.collect'),
                icon: NotebookPen,
                // 收進來的一行小字寫從哪來的：佇列海報是播放佇列，探索頁的海報是它所在的那一欄。
                run: () => collectToScratchpad([song], tile.label === undefined
                    ? { label: t('scratchpad.originQueue') }
                    : tile.heading ? { label: t('scratchpad.originExploreSection', { section: tile.heading }) } : undefined),
            }]
            : []),
        ...(canOpenPlaylistPickerFor(song)
            ? [{ id: 'save-to-playlist', label: t('playlist.saveToPlaylist'), icon: Star, run: () => openAddSongsToPlaylist([song]) }]
            : []),
    ];
    if (buttons.length === 0) return null;
    return (
        <span className="lattice-quick">
            {buttons.map(({ id, label, icon: Icon, run }) => (
                <button
                    key={id}
                    type="button"
                    className="lattice-quick-button"
                    data-lattice-action={id}
                    aria-label={label}
                    title={label}
                    tabIndex={expanded ? 0 : -1}
                    onClick={(event: MouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        // 滑鼠點的：焦點交還給牆（留在按鈕上的話按鈕一直亮著，方向鍵也歸它）。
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

export default LatticeQuickActions;
