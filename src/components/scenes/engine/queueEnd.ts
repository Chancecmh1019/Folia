// src/components/scenes/engine/queueEnd.ts
// 「歌單放完了」這一下：最後一首放到結尾、佇列停下時調 announceQueueEnd（usePlaybackQueueController 的 stopAtQueueEnd，
// 只在 playedToEnd 時；放不了而跳過、出錯停下的都不算）。場景宿主聽它，交給場景的 queueEnd 事件。

const listeners = new Set<() => void>();

export const announceQueueEnd = () => {
    listeners.forEach(listener => listener());
};

export const onQueueEnd = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
