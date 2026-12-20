import { CalendarDays, Cloud, Heart, ListMusic, Radio, RadioTower, Shuffle, Star, type LucideIcon } from 'lucide-react';
import type { LibraryHomeSpecialKind } from '../../core/home/homeSpecialCards';

// src/library/suites/bravais/bravaisSpecialIcons.ts
// 特殊集合的小圖示：牆上磁貼的型別標籤（強調色底 + 圖示）與直達入口挪進「⋯」選單時的那一行用同一個，看得出是同一張。
// fb11 起縫裡中段的直達入口是豎排文字，不再用圖示。

export const BRAVAIS_SPECIAL_ICONS: Record<LibraryHomeSpecialKind, LucideIcon> = {
    liked: Heart,
    cloud: Cloud,
    'personal-fm': Radio,
    'fm-station': RadioTower,
    daily: CalendarDays,
    'all-songs': ListMusic,
    'local-favorites': Heart,
    'navidrome-random': Shuffle,
    'navidrome-favorites': Star,
};
