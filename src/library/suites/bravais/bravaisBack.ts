// src/library/suites/bravais/bravaisBack.ts
// 左上角隱藏式返回（WallBackButton）此刻做什麼（設計稿 §7.5「浮層控制元件」，純規則）。使用者實測：它原先在首頁與集合層都是
// 「回到播放頁」，與縫裡的 ‹ 不一致；首頁上沒有歌時點它到的是空的播放頁（深色主題下一片黑）。現在：
// - 不在首頁根層時，與縫裡的 ‹ 同一個返回：面板開著先關面板（列表 / 目錄樹，與 ‹、Esc 一致），集合層的表單態先撤銷表單，
//   否則是這一層的「完成」（onDone：翻牌、N1 摺疊往返都由宿主的同一條路徑處理）；
// - 首頁根層（縫裡沒有 ‹）：有正在播放 / 已載入的歌才回播放頁，沒有就不顯示這顆按鈕（null）。

/**
 * 「有沒有可回的播放頁」：有正在播放 / 已載入的歌（usePlaybackStore.currentSong）。左上角返回與首頁「⋯」裡的「回到播放頁」
 * 都按它顯示 / 隱藏（fb8：「⋯」裡的那項原來總是顯示，沒有歌時點它進的是空的播放頁）。
 */
export const selectBravaisHasCurrentSong = (state: { currentSong: unknown }): boolean => state.currentSong !== null;

export type BravaisBackStep = 'panel' | 'form' | 'layer' | 'player';

export const resolveBravaisBackStep = ({
    hasPanel,
    hasForm,
    canLeaveLayer,
    hasPlayer,
}: {
    /** 這一層的面板（集合層的列表、首頁的目錄樹）開著。 */
    hasPanel: boolean;
    /** 集合層的表單態（新建歌單、重新命名……）。 */
    hasForm: boolean;
    /** 這一層有「完成」（onDone，首頁沒有）。 */
    canLeaveLayer: boolean;
    /** 有正在播放 / 已載入的歌，且宿主給了「回到播放頁」。 */
    hasPlayer: boolean;
}): BravaisBackStep | null => {
    if (hasPanel) return 'panel';
    if (hasForm) return 'form';
    if (canLeaveLayer) return 'layer';
    return hasPlayer ? 'player' : null;
};
