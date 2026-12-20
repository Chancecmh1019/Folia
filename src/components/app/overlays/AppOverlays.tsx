import React, { useMemo } from 'react';
import FloatingPlayerControls from '../../FloatingPlayerControls';
import SearchWorkspace from '../search/SearchWorkspace';
import DevDebugOverlay from '../../DevDebugOverlay';
import MemoryMonitorWindow from '../../debug/MemoryMonitorWindow';
import NowPlayingToast from './NowPlayingToast';
import HifiSignalPathPanel from '../../hifi/HifiSignalPathPanel';
import type { AppOverlaysModel } from './buildAppOverlaysModel';
import { countRender } from '../../../dev/renderCount';
import { useLatticeControlsStore } from '../../../stores/useLatticeControlsStore';
import { useBottomDockStore } from '../../../stores/useBottomDockStore';
import { useBottomLayoutTracking } from '../../../hooks/useBottomLayoutTracking';
import { useNowPlayingCardLayoutStore } from './now-playing-toast/nowPlayingCardLayoutStore';
import { useTrackEndCountdownStore, withTrackEndCountdown } from './now-playing-toast/trackEndCountdownStore';
import { useTransitionBorderCue } from './now-playing-toast/useTransitionBorderCue';

// Centralized app-level overlay renderer so App.tsx does not mount leaf overlays directly.
type AppOverlaysProps = {
    model: AppOverlaysModel;
};

const AppOverlays: React.FC<AppOverlaysProps> = ({ model }) => {
    countRender('AppOverlays');
    const isCurrentSongPosterVisible = useLatticeControlsStore(state => state.isCurrentSongPosterVisible);
    // 主視窗按寬度在緊湊檔和桌面檔之間切換（progress-bar v3）。緊湊檔裡卡片收進膠囊左端，這裡不再單獨畫它；
    // 拖卡片位置的時候例外（那是給寬屏用的位置，得讓人看見卡片才能拖）。
    useBottomLayoutTracking();
    const isCompact = useBottomDockStore(state => state.layout === 'compact');
    const isPositioningCard = useNowPlayingCardLayoutStore(state => state.isPositioning);
    const { searchOverlay, debugOverlay, memoryMonitor } = model;
    // 模型裡的 isNextUp 只算混音。普通曲末的倒計時每首歌翻兩次，放在 App 裡每翻一次整棵重渲染一遍，
    // 所以在這裡讀，合進卡片和膠囊拿到的 props；沒在倒計時就原樣傳下去。
    const isTrackEndCountdownActive = useTrackEndCountdownStore(state => state.active);
    const nowPlayingToast = useMemo(
        () => withTrackEndCountdown(model.nowPlayingToast, isTrackEndCountdownActive),
        [model.nowPlayingToast, isTrackEndCountdownActive],
    );
    const floatingControls = useMemo(() => {
        const controls = model.floatingControls;
        const card = withTrackEndCountdown(controls?.card, isTrackEndCountdownActive);
        return controls && card !== controls.card ? { ...controls, card } : controls;
    }, [model.floatingControls, isTrackEndCountdownActive]);

    const showsCapsule = Boolean(floatingControls)
        && (floatingControls?.currentView !== 'lattice' || !isCurrentSongPosterVisible);
    // 緊湊檔裡卡片在膠囊左端；膠囊不在（播放頁關掉了進度條、Lattice 上當前歌海報蓋著）時卡片退回寬屏的樣子，
    // 不能兩邊都不畫。膠囊在但隱身了（播放頁控制元件自動隱藏、純歌詞頁）時，卡片必須在場的幾種情況（常駐、
    // 預告下一首、混音描邊）也退回寬屏的樣子；限時顯示的那次報幕不退，否則每次控制元件一隱藏卡片就重新彈一次。
    const transitionCue = useTransitionBorderCue();
    const cardMustStay = nowPlayingToast !== null && nowPlayingToast !== undefined
        && (nowPlayingToast.mode === 'always' || nowPlayingToast.isNextUp === true || transitionCue !== null);
    const capsuleCarriesCard = isCompact && showsCapsule && !floatingControls?.hideControlBar
        && !(floatingControls?.isHidden && cardMustStay);

    return (
        <>
            {searchOverlay && <SearchWorkspace {...searchOverlay} />}

            {debugOverlay && <DevDebugOverlay {...debugOverlay} />}

            {memoryMonitor && <MemoryMonitorWindow {...memoryMonitor} />}

            {floatingControls && showsCapsule && <FloatingPlayerControls {...floatingControls} />}

            {nowPlayingToast && (!capsuleCarriesCard || isPositioningCard) && <NowPlayingToast {...nowPlayingToast} />}

            {/* The one HiFi signal-path sheet: the badge, the controls tab tile and the palette command open it through hifiPanelStore. */}
            <HifiSignalPathPanel />
        </>
    );
};

export default React.memo(AppOverlays);
