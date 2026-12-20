import { useCallback, useEffect, useRef, useState } from 'react';
// src/hooks/useTrackTitlePreview.ts

/** 切歌后先把新曲目名亮出來的確認視窗時長 */
export const SWITCH_CONFIRM_MS = 1100;

export type TrackNavSide = 'prev' | 'next';

type UseTrackTitlePreviewParams = {
    /** 當前曲目標題（真實 props，切歌后會晚幾幀才更新） */
    title: string;
    /** 當前曲目的穩定身份；相鄰兩首同名時標題字串不變，只能靠它識別換歌 */
    trackKey: string;
    prevTitle: string | null;
    nextTitle: string | null;
    disabled?: boolean;
};

export type TrackTitlePreview = {
    /** 標題區當前應顯示的文本；點箭頭後立刻變為樂觀接管的目標曲名 */
    displayTitle: string;
    /** 當前應顯示的預覽文本，已計入確認視窗抑制；無預覽時為 null */
    previewTitle: string | null;
    /** 淡出過程中保留的上一次預覽文本，避免文字先跳成空再消失 */
    shownPreview: string;
    /** 入場動畫的 key；只在「新標題不是剛才預覽過的那個」時才遞增 */
    enterSeq: number;
    /** 方向性入場位移，正值表示新標題從右側進入 */
    slide: number;
    enterZone: (side: TrackNavSide) => void;
    leaveZone: () => void;
    beginSwitch: (side: TrackNavSide) => void;
};

const SLIDE_PX = 14;

/**
 * 浮動播放條標題區的顯示狀態機。
 *
 * 三件事：
 *
 * 1. 預覽：指標進入左右感應區時，半透明顯示該方向的相鄰曲名。
 *
 * 2. 確認視窗：一旦換歌就進入視窗，視窗內不顯示預覽，只留新曲名。視窗結束時指標若仍停在
 *    感應區，再恢復預覽。連點會重置視窗（靠 confirmSeq），於是快速連跳會逐首把曲名念出來，
 *    而不是立刻跳到「再下一首」——那會讓人誤以為預覽的就是正在播放的歌。
 *
 * 3. 樂觀接管：點箭頭時預覽裡顯示的就是即將播放的那首，立即把它當作當前標題接管
 *    （pendingTitle）。playSong 是非同步的，title prop 要晚幾幀才更新；不接管的話會先閃一下
 *    舊曲名再滑進新曲名。真實 props 到達後若與預測一致，就不遞增 enterSeq，也就不播入場
 *    動畫——那段文字本來就已經在螢幕上了。只有預測落空（FM 現拉、佇列變動）才滑入新標題。
 *
 * 全部是離散狀態，只在指標進出、點選、換歌、視窗到期時各變化一次，不做逐幀追蹤。
 */
export const useTrackTitlePreview = ({
    title,
    trackKey,
    prevTitle,
    nextTitle,
    disabled = false,
}: UseTrackTitlePreviewParams): TrackTitlePreview => {
    const [hoverSide, setHoverSide] = useState<TrackNavSide | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);
    const [confirmSeq, setConfirmSeq] = useState(0);
    const [enterSeq, setEnterSeq] = useState(0);
    const [pendingTitle, setPendingTitle] = useState<string | null>(null);
    const [shownPreview, setShownPreview] = useState('');
    const lastSideRef = useRef<TrackNavSide>('next');
    const prevTrackKeyRef = useRef(trackKey);

    const beginSwitch = useCallback((side: TrackNavSide) => {
        lastSideRef.current = side;
        // 相鄰曲名未知時（FM 走到佇列末尾會現拉）留 null，退回等真實 props 到達再滑入
        setPendingTitle(side === 'prev' ? prevTitle : nextTitle);
        setIsConfirming(true);
        setConfirmSeq(seq => seq + 1);
    }, [nextTitle, prevTitle]);

    // 必須比對上一次的 trackKey 值，不能用「我掛載過沒」這類布林守衛：StrictMode 下 effect 會跑
    // 兩次而 ref 不會重置，布林守衛在第二次就失效，於是每次掛載都被誤判成換歌。
    // ExpandedView 每次膠囊展開都重新掛載，那會導致標題一顯示就播入場動畫。
    //
    // pendingTitle 進依賴是安全的：它變化時 trackKey 沒變，會走上面的提前返回。
    useEffect(() => {
        if (prevTrackKeyRef.current === trackKey) {
            return;
        }
        prevTrackKeyRef.current = trackKey;
        if (pendingTitle !== title) {
            setEnterSeq(seq => seq + 1);
        }
        setPendingTitle(null);
        setIsConfirming(true);
        setConfirmSeq(seq => seq + 1);
    }, [pendingTitle, title, trackKey]);

    // confirmSeq 進依賴是為了讓連點重新計時，而不是沿用上一次沒走完的視窗
    useEffect(() => {
        if (!isConfirming) {
            return;
        }
        const timer = window.setTimeout(() => setIsConfirming(false), SWITCH_CONFIRM_MS);
        return () => window.clearTimeout(timer);
    }, [confirmSeq, isConfirming]);

    const neighborTitle = hoverSide === 'prev' ? prevTitle : hoverSide === 'next' ? nextTitle : null;
    const previewTitle = disabled || isConfirming ? null : neighborTitle;

    useEffect(() => {
        if (previewTitle) {
            setShownPreview(previewTitle);
        }
    }, [previewTitle]);

    const enterZone = useCallback((side: TrackNavSide) => setHoverSide(side), []);
    const leaveZone = useCallback(() => setHoverSide(null), []);

    return {
        displayTitle: pendingTitle ?? title,
        previewTitle,
        shownPreview,
        enterSeq,
        slide: lastSideRef.current === 'next' ? SLIDE_PX : -SLIDE_PX,
        enterZone,
        leaveZone,
        beginSwitch,
    };
};
