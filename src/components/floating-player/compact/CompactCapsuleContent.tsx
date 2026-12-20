import React from 'react';
import { useTranslation } from 'react-i18next';
import type { MotionValue } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import ProgressBar from '../../ProgressBar';
import { PlayerState } from '../../../types';
import TrackTitleNavigator from '../TrackTitleNavigator';
import PlayerControlSlotButton from '../PlayerControlSlotButton';
import CapsuleQuickActions from '../CapsuleQuickActions';
import { HifiProgressRow } from '../../hifi/HifiBadge';
import { useIsHifiRoute } from '../../hifi/useHifiSignalPath';
import type { PlayerControlSlotActionId, PlayerControlSlotContext } from '../playerControlSlotActions';
import type { TrackNavigation } from '../../FloatingPlayerControls';
import type { WallLocateAction } from '../../../stores/useBottomDockStore';
import type { NowPlayingToastSong } from '../../app/overlays/NowPlayingToast';
import {
    CompactCollapsedView,
    CompactCover,
    CompactExpandedView,
    type CompactCapsuleCard,
    type CompactCapsuleInfo,
    type CompactCapsuleMeta,
} from './CompactCapsuleViews';

// src/components/floating-player/compact/CompactCapsuleContent.tsx
// 緊湊檔膠囊裡的內容：把寬屏膠囊用的那批零件（ProgressBar、TrackTitleNavigator、槽位按鈕、快捷操作、HiFi 進度行）
// 交給 CompactCapsuleViews 排成收起和展開兩種樣子。FloatingPlayerControls 只決定用哪一種。

type CompactCapsuleContentProps = {
    expanded: boolean;
    info: CompactCapsuleInfo | null;
    card: CompactCapsuleCard | null;
    /** 卡片此刻展示的那首（預告時是下一首）。 */
    cardSong: NowPlayingToastSong | null;
    locate: WallLocateAction | null;
    hasCompanion: boolean;
    currentSong: { name: string; } | null;
    playerState: PlayerState;
    currentTime: MotionValue<number>;
    duration: number;
    canTogglePlay: boolean;
    onSeek: (time: number) => void;
    onTogglePlay: () => void;
    noTrackText: string;
    primaryColor: string;
    secondaryColor: string;
    trackColor: string;
    isDaylight: boolean;
    controlsDisabled: boolean;
    trackNavigation: TrackNavigation | null;
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    slotContext: PlayerControlSlotContext;
    onCustomizePrimary: (anchorRect: DOMRect) => void;
    onCustomizeSecondary: (anchorRect: DOMRect) => void;
    /** 快捷操作那一行：null 是不出，touch 是手指點出來的（44px 一格）。 */
    quick: { touch: boolean; limit: number; } | null;
};

const CompactCapsuleContent: React.FC<CompactCapsuleContentProps> = ({
    expanded,
    info,
    card,
    cardSong,
    locate,
    hasCompanion,
    currentSong,
    playerState,
    currentTime,
    duration,
    canTogglePlay,
    onSeek,
    onTogglePlay,
    noTrackText,
    primaryColor,
    secondaryColor,
    trackColor,
    isDaylight,
    controlsDisabled,
    trackNavigation,
    slotPrimary,
    slotSecondary,
    slotContext,
    onCustomizePrimary,
    onCustomizeSecondary,
    quick,
}) => {
    const { t } = useTranslation();
    const isHifiRoute = useIsHifiRoute();
    const isPlaying = playerState === PlayerState.PLAYING;

    // 收起和展開各畫一顆播放鍵，但大小、位置完全一樣（都在最下一行的右端），換形態時看不出換過，不滑也不閃。
    const playButton = (size: 'sm' | 'lg') => (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
            }}
            disabled={!canTogglePlay || controlsDisabled}
            aria-label={isPlaying ? t('player.pause') : t('player.play')}
            title={isPlaying ? t('player.pause') : t('player.play')}
            className={`flex shrink-0 items-center justify-center rounded-full border-none shadow-lg transition-transform ${size === 'lg' ? 'h-12 w-12' : 'h-10 w-10'} ${controlsDisabled ? 'cursor-not-allowed opacity-45' : 'hover:scale-105'}`}
            style={{ backgroundColor: primaryColor, color: 'var(--bg-color)' }}
        >
            {isPlaying
                ? <Pause size={size === 'lg' ? 20 : 17} fill="currentColor" />
                : <Play size={size === 'lg' ? 20 : 17} fill="currentColor" className="ml-0.5" />}
        </button>
    );

    const progressBar = (variant: 'line' | 'full', collapsed: boolean) => (
        <ProgressBar
            currentTime={currentTime}
            duration={duration}
            onSeek={onSeek}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            trackColor={trackColor}
            disabled={controlsDisabled}
            collapsed={collapsed}
            variant={variant === 'line' ? 'line' : 'default'}
        />
    );

    // 卡片在場（不是“不顯示”）時膠囊裡有封面；牆上封面就是定位按鈕。卡片不顯示、牆上又要能定位時只畫定位按鈕。
    const locateOnly = locate ? <CompactCover coverUrl={null} isDaylight={isDaylight} locate={locate} locateOnly /> : null;
    const cover = card !== null && card.mode !== 'never' && cardSong !== null
        ? (
            <CompactCover
                coverUrl={cardSong.coverUrl}
                isDaylight={isDaylight}
                locate={locate}
                onActivate={card.onActivate}
                activateLabel={card.activateLabel}
            />
        )
        : locateOnly;

    if (!expanded) {
        return (
            <CompactCollapsedView
                info={info}
                cover={cover}
                // 進度態（卡片限時退場或不顯示）在牆上也要能定位：左端留一顆定位按鈕。
                progressLeading={info ? null : locateOnly}
                renderProgress={variant => progressBar(variant, true)}
                playButton={playButton('sm')}
                hasCompanion={hasCompanion}
                primaryColor={primaryColor}
            />
        );
    }

    const titleRow = trackNavigation ? (
        <TrackTitleNavigator
            title={currentSong?.name || noTrackText}
            trackKey={trackNavigation.currentTrackKey}
            prevTitle={trackNavigation.prevTitle}
            nextTitle={trackNavigation.nextTitle}
            canPrev={trackNavigation.canPrev}
            canNext={trackNavigation.canNext}
            onPrev={trackNavigation.onPrev}
            onNext={trackNavigation.onNext}
            prevLabel={trackNavigation.prevLabel}
            nextLabel={trackNavigation.nextLabel}
            color={primaryColor}
            isDaylight={isDaylight}
            disabled={controlsDisabled}
        />
    ) : (
        <div className="truncate text-center text-sm font-bold select-none" style={{ color: primaryColor }}>
            {currentSong?.name || noTrackText}
        </div>
    );
    // 封面旁邊的字跟著封面走：卡片不在場（沒有封面）就不寫。預告時封面是下一首的，字也寫下一首，帶“接下來播放”小標。
    const isNextUp = card !== null && card.isNextUp && card.nextUp !== null;
    const meta: CompactCapsuleMeta | null = card !== null && card.mode !== 'never' && cardSong !== null
        ? isNextUp
            ? { label: t('ui.stageTrackPillNext'), primary: cardSong.title, secondary: cardSong.artist }
            : cardSong.artist
                ? { label: null, primary: cardSong.artist, secondary: cardSong.album ?? null }
                : { label: null, primary: cardSong.album ?? null, secondary: null }
        : null;
    const progressRow = isHifiRoute
        ? <HifiProgressRow className="w-full" isDaylight={isDaylight} disabled={controlsDisabled}>{progressBar('full', false)}</HifiProgressRow>
        : progressBar('full', false);

    return (
        <CompactExpandedView
            quickRow={quick ? (
                <CapsuleQuickActions
                    slotPrimary={slotPrimary}
                    slotSecondary={slotSecondary}
                    context={slotContext}
                    isDaylight={isDaylight}
                    touch={quick.touch}
                    limit={quick.limit}
                    inline
                />
            ) : null}
            titleRow={titleRow}
            progressRow={progressRow}
            cover={cover}
            meta={meta}
            primaryColor={primaryColor}
            slotPrimary={(
                <PlayerControlSlotButton
                    actionId={slotPrimary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    onCustomize={onCustomizePrimary}
                />
            )}
            slotSecondary={(
                <PlayerControlSlotButton
                    actionId={slotSecondary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    onCustomize={onCustomizeSecondary}
                />
            )}
            playButton={playButton('sm')}
            hasCompanion={hasCompanion}
        />
    );
};

export default CompactCapsuleContent;
