import React, { useState } from 'react';
import { motionValue } from 'framer-motion';
import FloatingPlayerControls from '../../src/components/FloatingPlayerControls';
import VisualizerSubtitleOverlay from '../../src/components/visualizer/VisualizerSubtitleOverlay';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import { PlayerBottomBarLayoutContext } from '../../src/components/floating-player/PlayerBottomBarLayoutContext';
import { playerBottomBarLiveOffset } from '../../src/stores/motionSignals';
import { usePlayerBottomBarLayoutStore } from '../../src/stores/usePlayerBottomBarLayoutStore';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX } from '../../src/utils/playerBottomBarLayout';
import { PlayerState } from '../../src/types';
import type { PlayerControlSlotActionId } from '../../src/components/floating-player/playerControlSlotActions';
import { GridListSearchButton } from '../../src/components/shared/GridListSearchButton';
import SwitcherPill from '../../src/components/login/SwitcherPill';
import type { ProbeDefinition } from './definition';
import { probeAccountController } from './probeAccountController';
// dev/probes/playerBottomBar.probe.tsx

const currentTime = motionValue(42);

const PILL_ACCOUNT = probeAccountController([{
    providerId: 'netease',
    displayName: 'NetEase Cloud Music',
    shortName: 'NetEase',
    availability: { configured: true },
    status: 'anonymous',
    user: null,
    collections: [],
}], 'netease');

/**
 * 底部基線的兩件事只在真實瀏覽器裡暴露：
 * 1. 定位模式下 pointer-events 是否真的擋住了進度條的 seek（層疊 + 命中測試）
 * 2. 拖動寫 MotionValue 後，膠囊是否由 bottom 真正位移且不觸發 React 重渲染
 * 探針把 liveOffset 的當前值映象到 data 屬性上，好讓用例斷言它。
 */
const PlayerBottomBarProbe: React.FC = () => {
    const isPositioning = usePlayerBottomBarLayoutStore(state => state.isPositioning);
    const startPositioning = usePlayerBottomBarLayoutStore(state => state.startPositioning);
    const [committedOffset, setCommittedOffset] = useState(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX);
    const [seekCount, setSeekCount] = useState(0);
    const [playerNavigations, setPlayerNavigations] = useState(0);
    const [slotHits, setSlotHits] = useState<string[]>([]);
    const [slotPrimary, setSlotPrimary] = useState<PlayerControlSlotActionId>('loop');
    const [slotSecondary, setSlotSecondary] = useState<PlayerControlSlotActionId>('lyrics-timeline');
    const [offsetMirror, setOffsetMirror] = useState(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX);
    // 控制條自動隱藏：字幕要平滑讓位，用例靠取樣這段過渡判斷有沒有動畫
    const [chromeHidden, setChromeHidden] = useState(false);
    // 模擬「命令此刻不可用」（首頁、Personal FM 等），介面類槽位應該置灰而不是靜默失敗
    const [commandsInvocable, setCommandsInvocable] = useState(true);

    // 只在探針裡做這種映象；產品程式碼不允許把這個值寫進 React state。
    React.useEffect(() => playerBottomBarLiveOffset.on(
        'change',
        value => setOffsetMirror(Math.round(value)),
    ), []);

    return (
        <div
            className="relative h-screen bg-zinc-900"
            data-probe-positioning={isPositioning ? 'on' : 'off'}
            data-probe-offset={offsetMirror}
            data-probe-committed={committedOffset}
            data-probe-seeks={seekCount}
            data-probe-player-navigations={playerNavigations}
            data-probe-slot-hits={slotHits.join(',')}
        >
            <div className="absolute left-4 top-4 z-[80] flex flex-wrap gap-2">
                <button type="button" data-probe-action="start" onClick={startPositioning}>start positioning</button>
                <button type="button" data-probe-action="slot-like" onClick={() => setSlotPrimary('like')}>slot1=like</button>
                <button type="button" data-probe-action="slot-queue" onClick={() => setSlotSecondary('queue')}>slot2=queue</button>
                <button type="button" data-probe-action="toggle-chrome" onClick={() => setChromeHidden(v => !v)}>toggle chrome</button>
                <button type="button" data-probe-action="block-commands" onClick={() => setCommandsInvocable(false)}>block commands</button>
            </div>

            {/* 預覽裡的字幕：不在 Provider 內，必須始終停在預設位置，不受底欄偏移影響 */}
            <div data-probe-subtitle-preview className="absolute inset-0">
                <VisualizerSubtitleOverlay
                    showText
                    activeLine={{ startTime: 0, endTime: 9, fullText: 'Preview line', translation: 'Preview subtitle' } as never}
                    recentCompletedLine={null}
                    nextLines={[]}
                    theme={DEFAULT_THEME}
                    translationFontSize="1rem"
                    upcomingFontSize="0.9rem"
                />
            </div>

            {/* 播放頁宿主裡的字幕：位置跟著同一條基線，控制條進出時走 spring */}
            <PlayerBottomBarLayoutContext.Provider value={true}>
            <div data-probe-subtitle-host className="absolute inset-0">
                <VisualizerSubtitleOverlay
                    showText
                    activeLine={{ startTime: 0, endTime: 9, fullText: 'Probe line', translation: 'Probe subtitle' } as never}
                    recentCompletedLine={null}
                    nextLines={[]}
                    theme={DEFAULT_THEME}
                    translationFontSize="1rem"
                    upcomingFontSize="0.9rem"
                    isPlayerChromeHidden={chromeHidden}
                />
            </div>
            </PlayerBottomBarLayoutContext.Provider>

            <FloatingPlayerControls
                currentSong={{ name: 'Probe Song' }}
                playerState={PlayerState.PLAYING}
                currentTime={currentTime}
                duration={200}
                loopMode="all"
                currentView="player"
                audioSrc="probe://audio"
                canTogglePlay
                lyrics={null}
                onSeek={() => setSeekCount(count => count + 1)}
                onTogglePlay={() => { }}
                onToggleLoop={() => setSlotHits(hits => [...hits, 'loop'])}
                onNavigateToPlayer={() => setPlayerNavigations(count => count + 1)}
                isDaylight={false}
                slotPrimary={slotPrimary}
                slotSecondary={slotSecondary}
                slotContext={{
                    onShuffle: () => setSlotHits(hits => [...hits, 'shuffle']),
                    canShuffle: true,
                    onLike: () => setSlotHits(hits => [...hits, 'like']),
                    isLiked: false,
                    likeDisabled: false,
                    invokeCommandById: (id: string) => setSlotHits(hits => [...hits, `cmd:${id}`]),
                    canInvokeCommandById: () => commandsInvocable,
                }}
                onCommitBottomBarOffset={setCommittedOffset}
            />

            {/* 詳情頁右下操作按鈕也消費同一抬升量。 */}
            <GridListSearchButton
                isDaylight={false}
                accentColor={DEFAULT_THEME.accentColor}
                listTitle="Probe list"
                searchTitle="Probe search"
                onOpenList={() => { }}
            />
            <SwitcherPill account={PILL_ACCOUNT} onBackToPlayer={() => { }} />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'playerBottomBar',
    title: '浮動播放條 · 底部基線定位與按鈕槽位',
    description: '定位模式下的拖動、虛線範圍框、seek 是否被擋住，以及兩個可自定義槽位的點選去向。',
    Component: PlayerBottomBarProbe,
};

export default definition;
