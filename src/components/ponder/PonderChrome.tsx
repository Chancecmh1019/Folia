import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lightbulb, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PonderStageScreen } from '../../utils/ponder/ponderStageLayout';
import { ponderTransition } from './ponderMotion';
import { PONDER_ICON_BUTTON_CLASS, PONDER_TEXT_BUTTON_CLASS } from './ponderTheme';
import PonderChapterTimeline from './PonderChapterTimeline';
import { PONDER_QUIET_CAP, PonderKeyCombo } from './PonderKeyCap';
import type { PonderStageNodes } from './ponderStageNodes';

// src/components/ponder/PonderChrome.tsx
// 教程層的外框，三處：頂上一條標題欄（思索 + 這一課的名字，右邊是退出）；畫面正下方一行
// 播放控制（上一關鍵幀、播放/暫停、下一關鍵幀、按章節切開的時間線、重播），它下面是文字那一塊
// （children）；最底下一行鍵點陣圖例。
//
// 章節和關鍵幀這兩套導航畫在同一條時間線上：點一段換章，點一個點跳到那個關鍵幀。
// 鍵盤上 ←/→ 跳關鍵幀、[ ] 換章、空格暫停，圖例只寫這三樣；Esc 畫在退出按鈕上。
//
// @note 以前這裡有兩套導航並存：螢幕上的 ◀▶ 切章節，鍵盤 ←/→ 跳關鍵幀，容易讓人誤解。
// 現在螢幕上那對按鈕和鍵盤 ←/→ 是同一件事（跳關鍵幀）；換章只有兩條路：在時間線上點一段，
// 或者按 [ ]。原版 Create 裡底部箭頭也是跳關鍵幀，這一點現在和它一致了。

type PonderChromeProps = {
    title: string;
    /** 各章的名字，按順序。 */
    chapters: string[];
    sceneIndex: number;
    isPaused: boolean;
    /** 當前這一章每個關鍵幀的比例位置，0..1。 */
    ticks: number[];
    nodes: PonderStageNodes;
    /** 畫面那塊屏：播放控制和文字排在它正下方，和它同寬。 */
    screen: PonderStageScreen;
    calm: boolean;
    onSelectChapter: (index: number) => void;
    onTogglePlay: () => void;
    onRestart: () => void;
    onSeekToTick: (index: number) => void;
    /** 螢幕上的 ←/→：觸屏沒有方向鍵，時間線上的點又小，得有一對按得準的按鈕。 */
    onPrevKeyframe: () => void;
    onNextKeyframe: () => void;
    onExit: () => void;
    /** 文字那一塊：章節行和字幕。 */
    children: React.ReactNode;
};

/**
 * 最底下那行圖例。鍵和它的說明成對出現，順序按「播放時最先要用到的」排。
 *
 * 寫在元件外面是因為它是一張固定的表，不隨任何 props 變；也免得每次渲染重建一遍陣列。
 */
const LEGEND = [
    { combo: '← →', labelKey: 'ponder.legend.keyframe' },
    { combo: '[ ]', labelKey: 'ponder.legend.chapter' },
    { combo: 'Space', labelKey: 'ponder.legend.pause' },
];

const PonderChrome: React.FC<PonderChromeProps> = ({
    title,
    chapters,
    sceneIndex,
    isPaused,
    ticks,
    nodes,
    screen,
    calm,
    onSelectChapter,
    onTogglePlay,
    onRestart,
    onSeekToTick,
    onPrevKeyframe,
    onNextKeyframe,
    onExit,
    children,
}) => {
    const { t } = useTranslation();
    const PlayIcon = isPaused ? Play : Pause;

    return (
        <>
            <div className="absolute left-6 right-5 top-0 flex h-[60px] items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-2 text-sm text-[color:var(--st-t2)]">
                    <Lightbulb size={16} className="shrink-0" />
                    <span className="shrink-0">{t('ponder.title')}</span>
                    <b className="truncate font-semibold text-[color:var(--st-t1)]">{title}</b>
                </div>
                {/* 觸屏沒有 Esc，所以它是一顆看得出能點的按鈕，鍵帽只是順帶說明。 */}
                <button type="button" data-testid="ponder-exit" onClick={onExit} className={PONDER_TEXT_BUTTON_CLASS}>
                    <PonderKeyCombo combo="Esc" {...PONDER_QUIET_CAP} />
                    {t('ponder.legend.exit')}
                </button>
            </div>

            <div
                className="pd-rise-in absolute"
                style={{ left: screen.left, top: screen.top + screen.height + 8, width: screen.width }}
            >
                <div className="flex h-10 items-center gap-3.5">
                    <div className="-ml-2 flex flex-none items-center gap-1.5">
                        <button
                            type="button"
                            data-testid="ponder-prev-keyframe"
                            onClick={onPrevKeyframe}
                            disabled={ticks.length === 0}
                            className={PONDER_ICON_BUTTON_CLASS}
                            aria-label={t('ponder.prevKeyframe')}
                        >
                            <SkipBack size={16} />
                        </button>
                        <button
                            type="button"
                            onClick={onTogglePlay}
                            className="pd-t-quick grid h-9 w-9 place-items-center rounded-full bg-[var(--st-accent)] text-[color:var(--st-on-accent)] transition-transform active:scale-95"
                            aria-label={t('ponder.playPause')}
                        >
                            {/* 兩個圖示疊在一處交替，按鈕不跟著變寬。 */}
                            <AnimatePresence initial={false}>
                                <motion.span
                                    key={isPaused ? 'play' : 'pause'}
                                    initial={{ opacity: 0, scale: calm ? 1 : 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: calm ? 1 : 0.8 }}
                                    transition={ponderTransition('quick', calm)}
                                    className="grid [grid-area:1/1]"
                                >
                                    <PlayIcon size={16} fill="currentColor" />
                                </motion.span>
                            </AnimatePresence>
                        </button>
                        <button
                            type="button"
                            data-testid="ponder-next-keyframe"
                            onClick={onNextKeyframe}
                            disabled={ticks.length === 0}
                            className={PONDER_ICON_BUTTON_CLASS}
                            aria-label={t('ponder.nextKeyframe')}
                        >
                            <SkipForward size={16} />
                        </button>
                    </div>
                    <PonderChapterTimeline
                        chapters={chapters}
                        current={sceneIndex}
                        ticks={ticks}
                        nodes={nodes}
                        onSelectChapter={onSelectChapter}
                        onSeekToTick={onSeekToTick}
                    />
                    <button
                        type="button"
                        onClick={onRestart}
                        className={`${PONDER_ICON_BUTTON_CLASS} -mr-2 flex-none`}
                        aria-label={t('ponder.replay')}
                    >
                        <RotateCcw size={16} />
                    </button>
                </div>
                {children}
            </div>

            {/* 圖例：鍵畫成鍵帽，說明是說明。 */}
            <div
                data-ponder-legend
                className="pointer-events-none absolute inset-x-0 bottom-[34px] flex flex-wrap items-center justify-center gap-x-[22px] gap-y-1.5 text-[11px] text-[color:var(--st-t3)]"
            >
                {LEGEND.map(entry => (
                    <span key={entry.labelKey} className="inline-flex items-center gap-1.5">
                        <PonderKeyCombo combo={entry.combo} {...PONDER_QUIET_CAP} />
                        {t(entry.labelKey)}
                    </span>
                ))}
            </div>
        </>
    );
};

export default PonderChrome;
