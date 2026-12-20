import { useEffect, useState } from 'react';
import {
    getActiveTransitionCue,
    shouldDrawCue,
    subscribeToTransitionCue,
    type TransitionCue,
} from '../../../../services/automix/transitionCue';
import { useAutomixSettingsStore } from '../../../../stores/useAutomixSettingsStore';

// src/components/app/overlays/now-playing-toast/useTransitionBorderCue.ts

/** 描邊要畫的這一次混音；startAtMs 是已經走過的部分，接手在混音中途時不為 0。 */
export interface TransitionBorderCue {
    cue: TransitionCue;
    startAtMs: number;
}

/**
 * 下一刻描邊該畫什麼，給的是上一刻的答案和描邊自己那個開關。
 *
 * 問的是「現在正在跑的是哪一次」（transitionCue 裡的 active），不是「剛剛廣播的是哪一條」。
 * 差別就在這兒：是掛載晚了、還是開關剛撥上來，答案都一樣對。
 */
const nextBorderCue = (
    prev: TransitionBorderCue | null,
    switchedOn: boolean,
): TransitionBorderCue | null => {
    const running = getActiveTransitionCue();

    // 關掉自己的開關永遠優先。即使 active 此刻記的是圓環的演示，也不能為了“不打斷別人的
    // preview”而把已經關閉的描邊繼續留在螢幕上。
    if (!switchedOn) return null;

    // 寫著圓環名字的那條演示不關這裡的事：不畫它，也不能因為它把自己正在畫的這次收掉。
    // 模組裡只記得住最後廣播的那一條，而兩個開關是可能在十秒內先後撥上的。
    if (running?.cue.preview && running.cue.preview !== 'card') return prev;

    if (!running || !shouldDrawCue(running.cue, true, 'card')) return null;

    // 同一次混音重算不改起點：startAtMs 只在接手的那一刻定一次，否則每同步一次描邊就被撥回去一點。
    return prev && prev.cue === running.cue
        ? prev
        : { cue: running.cue, startAtMs: running.elapsedMs };
};

export const useTransitionBorderCue = (): TransitionBorderCue | null => {
    // 開關是活的，不是 cue 到達那一刻拍下的快照。拍快照的寫法下，混音跑到一半把開關關掉，
    // 描邊會自顧自畫完剩下的十幾秒，卡片也被 holdOpen 一起按住不退場——而螢幕圓環那邊關開關
    // 是直接解除安裝、立刻停。兩個開關該是一樣的手感。
    const switchedOn = useAutomixSettingsStore(
        state => state.transitionAnimationCard && state.transitionMode === 'automix',
    );

    const [active, setActive] = useState<TransitionBorderCue | null>(() => nextBorderCue(null, switchedOn));

    // 每次需要重新回答「現在該畫什麼」就重算一遍，而不是用收到的那條 cue：
    //   - 來了新廣播（訂閱）
    //   - 開關變了（進依賴，重新訂閱前先同步一次）
    //   - 這一次自己跑完了（下面那個定時器）
    //
    // 靠收到的那條是不行的：設定頁把開關撥上去和廣播預覽是同一個 click 裡前後兩行，React 要等
    // 這次事件結束才提交，所以那條預覽到達時這裡讀到的開關還是舊的。問「正在跑的是哪一次」就
    // 沒有這個問題——提交之後 switchedOn 變了，這個 effect 重跑，同步時那次混音還在跑。
    useEffect(() => {
        const sync = () => setActive(prev => nextBorderCue(prev, switchedOn));
        sync();
        return subscribeToTransitionCue(sync);
    }, [switchedOn]);

    // 自己跑完的那一下沒有廣播（設定頁那條演示根本不會廣播結束），按剩下的時間自己收場。
    useEffect(() => {
        if (!active) return;
        const remainingMs = Math.max(0, active.cue.seconds * 1000 - active.startAtMs);
        const timer = window.setTimeout(() => setActive(null), remainingMs);
        return () => window.clearTimeout(timer);
    }, [active]);

    return active;
};
