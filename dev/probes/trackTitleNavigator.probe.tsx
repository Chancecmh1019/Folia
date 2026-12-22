import React, { useCallback, useRef, useState } from 'react';
import { motionValue } from 'framer-motion';
import FloatingPlayerControls from '../../src/components/FloatingPlayerControls';
import { PlayerState } from '../../src/types';
import type { ProbeDefinition } from './definition';
// dev/probes/trackTitleNavigator.probe.tsx

const QUEUE = ['Alpha Song', 'Bravo Song', 'Charlie Song', 'Delta Song'];
/**
 * 刻意模擬 playSong 的非同步：真實應用裡點箭頭後 currentSong/trackKey 要晚幾幀才更新。
 * 沒有這段延遲，「點選後閃一下舊曲名」這個 bug 根本復現不出來。
 */
const SWITCH_LATENCY_MS = 260;

const currentTime = motionValue(42);

const TrackTitleNavigatorProbe: React.FC = () => {
    const [index, setIndex] = useState(1);
    const timerRef = useRef<number | null>(null);

    const scheduleSwitch = useCallback((delta: number) => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
            setIndex(current => Math.min(QUEUE.length - 1, Math.max(0, current + delta)));
            timerRef.current = null;
        }, SWITCH_LATENCY_MS);
    }, []);

    return (
        <div className="relative h-screen" data-probe-track={QUEUE[index]} data-probe-index={index}>
            <FloatingPlayerControls
                currentSong={{ name: QUEUE[index] }}
                playerState={PlayerState.PLAYING}
                currentTime={currentTime}
                duration={200}
                loopMode="all"
                currentView="player"
                audioSrc="probe://audio"
                canTogglePlay
                lyrics={null}
                onSeek={() => {}}
                onTogglePlay={() => {}}
                onToggleLoop={() => {}}
                onNavigateToPlayer={() => {}}
                isDaylight={false}
                slotPrimary="loop"
                slotSecondary="lyrics-timeline"
                slotContext={{
                    onShuffle: () => {},
                    canShuffle: false,
                    onLike: () => {},
                    isLiked: false,
                    likeDisabled: true,
                    invokeCommandById: () => {},
                    canInvokeCommandById: () => true,
                }}
                onCommitBottomBarOffset={() => {}}
                trackNavigation={{
                    currentTrackKey: `probe:${index}`,
                    onPrev: () => scheduleSwitch(-1),
                    onNext: () => scheduleSwitch(1),
                    canPrev: index > 0,
                    canNext: index < QUEUE.length - 1,
                    prevTitle: QUEUE[index - 1] ?? null,
                    nextTitle: QUEUE[index + 1] ?? null,
                    prevLabel: 'Previous track',
                    nextLabel: 'Next track',
                }}
            />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'trackTitleNavigator',
    title: '浮動播放條 · 標題切歌箭頭',
    description: '懸浮預覽相鄰曲名、切歌確認視窗、箭頭命中區。帶 260ms 非同步切歌延遲。',
    Component: TrackTitleNavigatorProbe,
};

export default definition;
