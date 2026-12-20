// src/utils/shuffledCopy.ts
// 均勻打亂（Fisher–Yates）出一份新陣列，不動原陣列。集合的「隨機播放」用它把整批歌打亂後再交給播放器；
// 與佇列的「打亂」（usePlaybackQueueController.shuffleQueue）是同一種洗法，只是沒有要釘在最前面的當前歌。

/** 返回 `items` 打亂後的副本。`random` 返回 [0, 1)，預設 Math.random（單測傳固定序列）。 */
export const shuffledCopy = <T>(items: readonly T[], random: () => number = Math.random): T[] => {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(random() * (index + 1));
        [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
    }
    return result;
};
