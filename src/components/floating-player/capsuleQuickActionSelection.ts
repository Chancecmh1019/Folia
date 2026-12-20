import type { PlayerControlSlotActionId } from '../../types/playerControlSlots';

// src/components/floating-player/capsuleQuickActionSelection.ts
// 膠囊上方那排浮動控制元件（浮島）此刻畫哪幾個。
//
// 放什麼、按什麼順序是使用者在設定裡擺的（usePlayerChromeSettingsStore 的 playerCapsuleIsland，和兩個槽位共用一個控制元件池）。
// 這裡只做三件事：已經在槽位裡的不重複（儲存層已經保證，這裡再防一手），此刻用不了的不畫（灰掉的按鈕佔著位置，
// 還會把能用的擠出這一排），放不下時從末尾截掉。

/** 手指點開的那一排不放音量：手機有實體音量鍵，音量滑塊也不好用手指拖。 */
const MOUSE_ONLY: ReadonlySet<PlayerControlSlotActionId> = new Set(['volume']);

export type CapsuleQuickActionsInput = {
    island: readonly PlayerControlSlotActionId[];
    slots: readonly PlayerControlSlotActionId[];
    /** 此刻能不能用：槽位解析出的 disabled 取反。 */
    isAvailable: (id: PlayerControlSlotActionId) => boolean;
    /** 最多幾個；預設不截。 */
    limit?: number;
    /** 這一排是手指點開的。 */
    touch?: boolean;
};

export const resolveCapsuleQuickActions = ({
    island,
    slots,
    isAvailable,
    limit = Number.POSITIVE_INFINITY,
    touch = false,
}: CapsuleQuickActionsInput): PlayerControlSlotActionId[] => island
    .filter(id => !slots.includes(id) && !(touch && MOUSE_ONLY.has(id)) && isAvailable(id))
    .slice(0, Math.max(0, limit));
