import type { RecentPlay } from '../home/explore/recentPlays';

// src/components/app/scratchpad/historyDays.ts
// 速記簿第二頁「播放歷史」的純函式：幾份播放記錄（各線上平臺、本地、Navidrome）合成一條（新的在前），再按天分段。
// 記錄本身是 Folia 自己的那一份（home/explore/recentPlays.ts，探索頁「最近播放」也讀它）：按來源與賬戶分開存，列最近七天。

/** 幾個平臺的播放記錄合成一條，最後一次播放晚的在前；同一首（同一個播放鍵）只留一次。 */
export const mergeRecentPlays = (
    lists: readonly (readonly RecentPlay[])[],
    keyOf: (play: RecentPlay) => string,
): RecentPlay[] => {
    const seen = new Set<string>();
    return lists.flat()
        .sort((one, other) => other.at - one.at)
        .filter(play => {
            const key = keyOf(play);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

export type HistoryDay = {
    /** 那一天本地零點的時間戳，也當分段的 key。 */
    start: number;
    /** 今天、昨天，或更早的某一天（標題按日期寫）。 */
    kind: 'today' | 'yesterday' | 'earlier';
    plays: RecentPlay[];
};

const startOfDay = (at: number) => {
    const date = new Date(at);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
};

/** 按本地日曆的天分段（零點為界：列表上寫著幾點幾分，跨零點的那一晚照日期分開才對得上）。plays 須新的在前。 */
export const groupPlaysByDay = (plays: readonly RecentPlay[], now: number): HistoryDay[] => {
    const today = startOfDay(now);
    const yesterday = startOfDay(today - 1);
    const days: HistoryDay[] = [];
    for (const play of plays) {
        const start = startOfDay(play.at);
        let day = days[days.length - 1];
        if (!day || day.start !== start) {
            day = { start, kind: start >= today ? 'today' : start === yesterday ? 'yesterday' : 'earlier', plays: [] };
            days.push(day);
        }
        day.plays.push(play);
    }
    return days;
};
