import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTrackTitlePreview, type TrackNavSide } from '../../hooks/useTrackTitlePreview';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import { useSupportsFinePointer } from '../../hooks/useSupportsFinePointer';
// src/components/floating-player/TrackTitleNavigator.tsx

const PREVIEW_OPACITY = 0.55;

export interface TrackTitleNavigatorProps {
    title: string;
    /** 當前曲目的穩定身份；相鄰兩首同名時 title 不變，只能靠它識別換歌 */
    trackKey: string;
    prevTitle: string | null;
    nextTitle: string | null;
    canPrev: boolean;
    canNext: boolean;
    onPrev: () => void;
    onNext: () => void;
    prevLabel: string;
    nextLabel: string;
    color: string;
    isDaylight?: boolean;
    disabled?: boolean;
}

/**
 * 浮動播放條的標題區：懸浮時在標題兩側浮出上一首/下一首箭頭，
 * 指標靠近某一側時標題淡出、半透明預覽該方向的曲目標題，移開即還原。
 * 切歌后的確認視窗行為見 useTrackTitlePreview。
 *
 * 只有箭頭按鈕自身會觸發切歌並阻止冒泡；標題區其餘部分的點選照常冒泡給膠囊，
 * 保留「點選進度條導航到 player 頁」的既有行為。
 */
const TrackTitleNavigator: React.FC<TrackTitleNavigatorProps> = ({
    title,
    trackKey,
    prevTitle,
    nextTitle,
    canPrev,
    canNext,
    onPrev,
    onNext,
    prevLabel,
    nextLabel,
    color,
    isDaylight = false,
    disabled = false,
}) => {
    const {
        displayTitle,
        previewTitle,
        shownPreview,
        enterSeq,
        slide,
        enterZone,
        leaveZone,
        beginSwitch,
    } = useTrackTitlePreview({ title, trackKey, prevTitle, nextTitle, disabled });
    // 主指標是觸屏時沒有懸停可言，箭頭常顯，等同開了“始終顯示切歌按鈕”（progress-bar v3）。
    const supportsFinePointer = useSupportsFinePointer();
    const alwaysShowArrows = usePlayerChromeSettingsStore(state => state.alwaysShowTrackSwitchButtons) || !supportsFinePointer;

    const isPreview = previewTitle !== null;
    const zoneClass = 'absolute inset-y-0 flex items-center';
    const arrowClass = [
        'pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full',
        'transition-opacity duration-200 hover:opacity-100!',
        alwaysShowArrows ? 'opacity-70' : 'opacity-0 group-hover/title:opacity-70',
        isDaylight ? 'hover:bg-black/10' : 'hover:bg-white/15',
    ].join(' ');
    const textClass = 'w-full truncate text-center text-sm font-bold';

    const renderArrow = (side: TrackNavSide) => {
        if (disabled || (side === 'prev' ? !canPrev : !canNext)) {
            return null;
        }

        const label = side === 'prev' ? prevLabel : nextLabel;
        const target = side === 'prev' ? prevTitle : nextTitle;
        const Icon = side === 'prev' ? ChevronLeft : ChevronRight;

        return (
            <button
                type="button"
                aria-label={label}
                title={target || label}
                className={arrowClass}
                style={{ color }}
                // 手指沒有懸停，預告改成按住：按下就預告那一側的曲名，抬起（click）切歌，滑出箭頭取消。
                // 觸屏按下時瀏覽器會把指標隱式捕獲到按鈕上，先放掉，滑出去才會有 pointerleave、抬起也不再算點到按鈕。
                onPointerDown={(e) => {
                    if (e.pointerType !== 'touch') return;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    enterZone(side);
                }}
                onPointerLeave={(e) => {
                    if (e.pointerType === 'touch') leaveZone();
                }}
                onPointerCancel={(e) => {
                    if (e.pointerType === 'touch') leaveZone();
                }}
                onClick={(e) => {
                    // 必須攔住冒泡：膠囊自身的 onClick 會導航到 player 頁
                    e.stopPropagation();
                    beginSwitch(side);
                    (side === 'prev' ? onPrev : onNext)();
                }}
            >
                <Icon size={16} strokeWidth={2.4} />
            </button>
        );
    };

    return (
        <div className="group/title relative min-w-0 select-none px-1">
            {/* 感應區比箭頭寬，指標「靠近」箭頭即可預覽；區內非箭頭處的點選不攔截。
                只認滑鼠和筆：手指點完後瀏覽器補發的 mouseenter 會讓預告一直掛著，手指的預告走箭頭上的按住。 */}
            <div
                className={`${zoneClass} left-0 w-14 justify-start pl-1`}
                onPointerEnter={(e) => { if (e.pointerType !== 'touch') enterZone('prev'); }}
                onPointerLeave={(e) => { if (e.pointerType !== 'touch') leaveZone(); }}
            >
                {renderArrow('prev')}
            </div>
            <div
                className={`${zoneClass} right-0 w-14 justify-end pr-1`}
                onPointerEnter={(e) => { if (e.pointerType !== 'touch') enterZone('next'); }}
                onPointerLeave={(e) => { if (e.pointerType !== 'touch') leaveZone(); }}
            >
                {renderArrow('next')}
            </div>

            <div className="pointer-events-none relative h-6">
                {/* 整個文字塊必須 pointer-events-none：它是 position:relative 且 DOM 序在感應區之後，
                    定位元素後來居上會蓋住兩側箭頭，導致懸浮和點選全部失效。
                    左右各讓出 w-14 也是同一原因——絕對定位相對 padding box，inset-0 會鋪到箭頭上。 */}
                {/* 當前曲目層：key 只在需要入場動畫時遞增（且單調），不會和退場中的同 key 元素撞車。
                    點箭頭後 displayTitle 立刻變成目標曲名，與預覽層同文同位，看上去就是文字由半透明提亮 */}
                <AnimatePresence initial={false} mode="sync">
                    <motion.div
                        key={enterSeq}
                        className="absolute inset-y-0 left-14 right-14 flex items-center"
                        initial={{ opacity: 0, x: slide }}
                        animate={{ opacity: isPreview ? 0 : 1, x: 0 }}
                        exit={{ opacity: 0, x: -slide }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                    >
                        <span className={textClass} style={{ color }}>{displayTitle}</span>
                    </motion.div>
                </AnimatePresence>

                {/* 預覽層：純 CSS opacity 交叉淡入，不參與 key 變化 */}
                <div
                    aria-hidden
                    className="absolute inset-y-0 left-14 right-14 flex items-center transition-opacity duration-200"
                    style={{ opacity: isPreview ? PREVIEW_OPACITY : 0 }}
                >
                    <span className={textClass} style={{ color }}>{shownPreview}</span>
                </div>
            </div>
        </div>
    );
};

export default TrackTitleNavigator;
