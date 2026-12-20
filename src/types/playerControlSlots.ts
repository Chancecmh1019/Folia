// src/types/playerControlSlots.ts
// 進度條膠囊上使用者能擺的控制元件：右側兩個槽位，和指標停在膠囊上時浮出的那一排（浮島）。
// 兩處共用一個控制元件池，一個控制元件只能在一處（槽位或浮島），不在兩處同時出現。
//
// 只放 id、預設值、校驗和擺放規則：store 需要它們來持久化，但不該為此依賴元件層的圖示模組。
// 圖示和 handler 解析在 src/components/floating-player/playerControlSlotActions.ts。

export type PlayerControlSlotActionId =
    | 'loop'
    | 'prev'
    | 'next'
    | 'shuffle'
    | 'like'
    | 'lyrics-timeline'
    | 'volume'
    | 'queue'
    | 'song-wall'
    | 'sleep-timer'
    | 'locate'
    | 'mark-moment'
    | 'add-to-playlist'
    | 'subtitles'
    | 'lyric-style';

export const PLAYER_CONTROL_SLOT_ACTION_IDS: readonly PlayerControlSlotActionId[] = [
    'loop',
    'prev',
    'next',
    'shuffle',
    'like',
    'lyrics-timeline',
    'volume',
    'queue',
    'song-wall',
    'sleep-timer',
    'locate',
    'mark-moment',
    'add-to-playlist',
    'subtitles',
    'lyric-style',
];

/** 預設保持改動前的樣子：迴圈模式 + 歌詞時間軸。 */
export const DEFAULT_PLAYER_CONTROL_SLOT_PRIMARY: PlayerControlSlotActionId = 'loop';
export const DEFAULT_PLAYER_CONTROL_SLOT_SECONDARY: PlayerControlSlotActionId = 'lyrics-timeline';

/** 浮島最多放幾個（不算最右那個固定的命令面板按鈕）。 */
export const CAPSULE_ISLAND_MAX = 8;

/** 浮島預設放的：改成使用者自己擺之前，命令登入檔裡宣告上浮島的那七條，按原來的順序。 */
export const DEFAULT_CAPSULE_ISLAND: readonly PlayerControlSlotActionId[] = [
    'volume',
    'like',
    'add-to-playlist',
    'shuffle',
    'subtitles',
    'mark-moment',
    'lyric-style',
];

export const isPlayerControlSlotActionId = (value: unknown): value is PlayerControlSlotActionId => (
    typeof value === 'string' && (PLAYER_CONTROL_SLOT_ACTION_IDS as readonly string[]).includes(value)
);

/** 膠囊上的控制元件擺成什麼樣：兩個槽位各一個，浮島一排（有順序）。 */
export type PlayerControlLayout = {
    primary: PlayerControlSlotActionId;
    secondary: PlayerControlSlotActionId;
    island: readonly PlayerControlSlotActionId[];
};

export type PlayerControlSlotSide = 'primary' | 'secondary';

/**
 * 把一個控制元件放到哪兒：
 * - slot：放進這個槽位；
 * - island：插進浮島第 index 個位置（index 按拿走它之後的那一排數）；
 * - island-swap：和浮島第 index 個互換（槽位裡的控制元件拖到浮島上：槽位不能空著，只能換）；
 * - pool：放回沒擺出來的那些（只有浮島裡的能放回去）。
 */
export type PlayerControlPlacement =
    | { kind: 'slot'; slot: PlayerControlSlotSide }
    | { kind: 'island'; index: number }
    | { kind: 'island-swap'; index: number }
    | { kind: 'pool' };

/** 存下來的浮島清單讀回來：認不得的、重複的、已經在槽位裡的去掉，多的截掉。不是陣列時用預設。 */
export const normalizeCapsuleIsland = (
    value: unknown,
    slots: readonly PlayerControlSlotActionId[],
): PlayerControlSlotActionId[] => {
    const source = Array.isArray(value) ? value : DEFAULT_CAPSULE_ISLAND;
    const seen = new Set<string>(slots);
    const island: PlayerControlSlotActionId[] = [];
    for (const entry of source) {
        if (!isPlayerControlSlotActionId(entry) || seen.has(entry)) continue;
        seen.add(entry);
        island.push(entry);
        if (island.length >= CAPSULE_ISLAND_MAX) break;
    }
    return island;
};

/** 這個控制元件現在在哪兒。 */
export const locatePlayerControl = (
    layout: PlayerControlLayout,
    id: PlayerControlSlotActionId,
): PlayerControlSlotSide | number | 'pool' => {
    if (layout.primary === id) return 'primary';
    if (layout.secondary === id) return 'secondary';
    const index = layout.island.indexOf(id);
    return index >= 0 ? index : 'pool';
};

/**
 * 把 id 放到 placement 之後的樣子；這一步不成立（放回原處、槽位會空、浮島滿了）時得 null。
 * 規則只有一條：一個控制元件只在一處。放進槽位時，原來那個控制元件和它互換位置（從另一個槽位、從浮島來的），
 * 從池子裡來的則把原來那個換回池子。
 */
export const placePlayerControl = (
    layout: PlayerControlLayout,
    id: PlayerControlSlotActionId,
    placement: PlayerControlPlacement,
): PlayerControlLayout | null => {
    const from = locatePlayerControl(layout, id);
    switch (placement.kind) {
        case 'slot': {
            const side = placement.slot;
            const other: PlayerControlSlotSide = side === 'primary' ? 'secondary' : 'primary';
            const displaced = layout[side];
            if (from === side) return null;
            if (from === other) return { ...layout, [side]: id, [other]: displaced };
            if (typeof from === 'number') {
                const island = [...layout.island];
                island[from] = displaced;
                return { ...layout, [side]: id, island };
            }
            return { ...layout, [side]: id };
        }
        case 'island': {
            if (from === 'primary' || from === 'secondary') return null;
            const rest = layout.island.filter(entry => entry !== id);
            if (from === 'pool' && rest.length >= CAPSULE_ISLAND_MAX) return null;
            const index = Math.max(0, Math.min(rest.length, Math.round(placement.index)));
            if (from === index) return null;
            return { ...layout, island: [...rest.slice(0, index), id, ...rest.slice(index)] };
        }
        case 'island-swap': {
            if (from !== 'primary' && from !== 'secondary') return null;
            if (placement.index < 0 || placement.index >= layout.island.length) return null;
            const target = layout.island[placement.index];
            const island = [...layout.island];
            island[placement.index] = id;
            return { ...layout, [from]: target, island };
        }
        case 'pool':
        default: {
            if (typeof from !== 'number') return null;
            return { ...layout, island: layout.island.filter(entry => entry !== id) };
        }
    }
};
