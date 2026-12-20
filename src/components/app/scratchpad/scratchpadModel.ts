import type { TFunction } from 'i18next';
import type { LucideIcon } from 'lucide-react';
import type { SongResult } from '../../../types';
import { omni } from '../../../services/onlineMusic/omni';
import { getPlaybackSourceRef } from '../../../utils/appPlaybackGuards';
import { canOpenPlaylistPickerFor } from '../../../stores/useAddToPlaylistStore';

// src/components/app/scratchpad/scratchpadModel.ts
// 列表與畫布共用的小判斷：一首歌的來源怎麼稱呼、它所在的組能不能進歌單；以及按鈕的描述（組頭、行內、浮動選單都用它）。

/** 來源的稱呼（組頭與行上的小標籤）。 */
export const scratchpadSourceLabel = (song: SongResult, t: TFunction): string => {
    const source = getPlaybackSourceRef(song);
    if (source.kind === 'online') return omni.getProviderLabel(source.providerId);
    if (source.kind === 'navidrome') return t('navidrome.title');
    return t('scratchpad.sourceLocal');
};

/** 這首（以及和它同組的歌）能不能交給歌單選擇器（含「我喜歡」）；規則與資料庫卡片上的按鈕是同一條。 */
export const canAddScratchpadSongToPlaylist = canOpenPlaylistPickerFor;

/** 一顆按鈕：組頭、行內與選中後的浮動選單都按它畫。 */
export type ScratchpadAction = {
    id: string;
    label: string;
    icon: LucideIcon;
    run: () => void;
    disabled?: boolean;
    /** 懸停提示（預設是 label）：不能用時說明為什麼。 */
    title?: string;
};

/** 展開整頁右邊那一列的操作提示：每頁四條（拖空白框選、Ctrl + 點加選，再加這一頁能做的兩件事）。「時刻」頁單擊是開啟，加選用 Ctrl + 點。 */
export const scratchpadTips = (
    tab: 'notes' | 'history' | 'queue' | 'comments',
    t: TFunction,
    modifier: string,
    canReorder = true,
): { key: string; label: string }[] => {
    const tip = (key: string, label: string) => ({ key: t(`scratchpad.${key}`, { mod: modifier }), label: t(`scratchpad.${label}`) });
    const common = [tip('tipMarqueeKey', 'tipMarquee'), tip('tipAddKey', 'tipAdd')];
    if (tab === 'notes') return [...common, tip('tipReorderKey', 'tipReorderGroup'), tip('tipEscKey', 'tipEsc')];
    if (tab === 'history') return [...common, tip('tipPlayKey', 'tipPlay'), tip('tipDeleteKey', 'tipDelete')];
    // 「時刻」頁：單擊卡片是看這首（不是選它），組頭整理標籤。
    if (tab === 'comments') return [...common, tip('tipOpenKey', 'tipOpen'), tip('tipTagKey', 'tipTag')];
    return [...common, ...(canReorder ? [tip('tipReorderKey', 'tipReorder')] : []), tip('tipPlayKey', 'tipPlay')];
};
