import type { DailyStyleGroup, DailyStyleSelection } from '../../../types/onlineMusic';

// src/library/core/collection/dailyStyle.ts
// 每日推薦的風格推薦（#938）在選擇器裡的兩條規則，網格和 Bravais 共用：選中的風格怎麼寫成一行字，
// 點一個風格之後選擇變成什麼樣（一次只能選同一組裡的風格，點了別的組的風格就從那一組重新選）。

/** 選中的風格寫成「電音 · 二次元」；分組還沒取到時認不出名字的風格不寫，一個都認不出時返回 ''。 */
export const describeDailyStyle = (
    groups: readonly DailyStyleGroup[],
    selection: DailyStyleSelection | null,
): string => {
    if (!selection) return '';
    const tags = groups.find(group => group.id === selection.groupId)?.tags ?? [];
    return selection.tagIds
        .map(id => tags.find(tag => tag.id === id)?.name)
        .filter((name): name is string => Boolean(name))
        .join(' · ');
};

/** 點了 groupId 組裡的 tagId：同組的選中就取消、沒選中就加上；別的組的風格換成只有它。 */
export const toggleDailyStyleTag = (
    selection: DailyStyleSelection | null,
    groupId: string,
    tagId: string,
): DailyStyleSelection => {
    if (!selection || selection.groupId !== groupId) return { groupId, tagIds: [tagId] };
    return selection.tagIds.includes(tagId)
        ? { groupId, tagIds: selection.tagIds.filter(id => id !== tagId) }
        : { groupId, tagIds: [...selection.tagIds, tagId] };
};

/** 兩個選擇是不是同一組的同一些風格（不看順序）。 */
export const sameDailyStyle = (left: DailyStyleSelection | null, right: DailyStyleSelection | null): boolean => {
    if (!left || !right) return left === right;
    return left.groupId === right.groupId
        && left.tagIds.length === right.tagIds.length
        && left.tagIds.every(id => right.tagIds.includes(id));
};
