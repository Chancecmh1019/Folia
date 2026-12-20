import { useMemo, type MutableRefObject } from 'react';
import { useLibrarySuiteChromeRegistration } from '../../core/suite/useLibrarySuiteChromeRegistration';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { locatePlayingSongOnPage } from '../../../components/app/playing-song-locator/playingSongLocator';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import type { BravaisDisplay } from './bravaisDisplay';
import { useLibraryWallLookStore } from '../../../stores/useLibraryWallLookStore';
import { nextWallLook, stepWindowsPerBlock } from './bravaisLook';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { useBravaisUiStore } from './bravaisUiStore';
import type { BravaisFrameState } from './useBravaisFrame';
import { findItemSlotNearSeam } from './useBravaisLocate';

// src/library/suites/bravais/useBravaisChromeActions.ts
// bravais 的外觀動作（B2 的 suite-chrome）：縫的三級開口（展開 / 收起成書脊 / 摺疊）、在這裡裂開縫、定位正在播放。
// B6b③ 追加透光的迴圈檔位與每塊窗數的步進。
// 後設資料（文案、關鍵詞、執行鍵）靜態宣告在 entry.ts 的 chromeActions；這裡只註冊「此刻能不能做」與「怎麼做」，
// 只在 stage 此刻可互動（當前層歸 bravais）時註冊。isAvailable 在命令面板列命令時現讀幀狀態與 store，不進 React。

export const BRAVAIS_SUITE_ID = 'bravais';

/** 透光的三條外觀動作：迴圈檔位；部分透明且沒到邊界時多開 / 少開一個窗。 */
const wallLookHandlers = (hasLayer: () => boolean) => {
    const wallLook = () => useLibraryWallLookStore.getState();
    const step = (delta: 1 | -1) => ({
        isAvailable: () => hasLayer() && stepWindowsPerBlock(wallLook(), delta) !== null,
        run: () => {
            const next = stepWindowsPerBlock(wallLook(), delta);
            if (next !== null) wallLook().setWindowsPerBlock(next);
        },
    });
    return {
        'wall-look': { isAvailable: hasLayer, run: () => wallLook().setLook(nextWallLook(wallLook().look)) },
        'more-windows': step(1),
        'fewer-windows': step(-1),
    };
};

export const useBravaisChromeActions = ({
    active,
    displayRef,
    frameRef,
    isCollapsed,
    reopenHere,
    showSlot,
    openList,
}: {
    active: boolean;
    displayRef: MutableRefObject<BravaisDisplay | null>;
    frameRef: MutableRefObject<BravaisFrameState>;
    /** 縫本該張開卻被擠到屏外收起了。 */
    isCollapsed: () => boolean;
    reopenHere: () => void;
    /** 定位到牆上的一份（stage 的 showSlot：歌曲展開聚焦卡）。 */
    showSlot: (slot: WallSlot) => void;
    /** B7：開啟列表面板。 */
    openList?: () => void;
}) => {
    const handlers = useMemo(() => {
        const level = () => useBravaisSeamStore.getState().level;
        const setLevel = useBravaisSeamStore.getState().setLevel;
        const hasLayer = () => displayRef.current !== null;
        /** 正在播放的那首離縫最近的一份（無限拼貼上有好幾份）。 */
        const nowPlayingSlot = () => {
            const display = displayRef.current;
            const key = display?.layer.nowPlayingKey;
            return display && key ? findItemSlotNearSeam(display, key, frameRef.current) : null;
        };
        /** 這一層被「定位正在播放」問時用的頁鍵（集合層才有；首頁層沒有，照舊自己在牆上找）。 */
        const locatePageKey = () => displayRef.current?.layer.locate?.pageKey ?? null;
        return {
            'seam-full': { isAvailable: () => hasLayer() && level() !== 'full', run: () => setLevel('full') },
            'seam-spine': { isAvailable: () => hasLayer() && level() !== 'spine', run: () => setLevel('spine') },
            'seam-hide': { isAvailable: () => hasLayer() && level() !== 'hidden', run: () => setLevel('hidden') },
            'seam-here': { isAvailable: () => hasLayer() && level() !== 'hidden' && isCollapsed(), run: reopenHere },
            // B7：開啟列表（grid 的 toggle-track-list 在 bravais 的對應）；只有支援面板的層、面板還沒開時可用。
            list: {
                isAvailable: () => {
                    const layer = displayRef.current?.layer;
                    return Boolean(openList && layer?.surface !== 'home' && layer?.entries?.hasPanel && useBravaisUiStore.getState().panelFor !== layer.key);
                },
                run: () => openList?.(),
            },
            // B9：開啟目錄樹（首頁「本地」有批次的那幾行；面板 = 批次模式）。
            directory: {
                isAvailable: () => {
                    const layer = displayRef.current?.layer;
                    return Boolean(openList && layer?.surface === 'home' && layer.entries?.hasPanel && useBravaisUiStore.getState().panelFor !== layer.key);
                },
                run: () => openList?.(),
            },
            // 集合層與網格的集合頁一樣問定位器（有歌在放就能按，不在牆上時狀態行說「這裡沒有」，useBravaisLocate 回答）；
            // 首頁層不參與，歌在牆上才可用。工具按鈕上方的定位按鈕（BravaisStageChrome）按下也走這裡。
            'locate-playing': {
                isAvailable: () => (locatePageKey() !== null ? usePlaybackStore.getState().currentSong !== null : nowPlayingSlot() !== null),
                run: () => {
                    const pageKey = locatePageKey();
                    if (pageKey !== null) {
                        locatePlayingSongOnPage(pageKey);
                        return;
                    }
                    const slot = nowPlayingSlot();
                    if (slot) showSlot(slot);
                },
            },
            // 透光（B6b③）：寫 app 層偏好，stage 讀它換檔（同一層的資料更新，只翻開窗 / 關窗與內容挪了的 slot）。
            ...wallLookHandlers(hasLayer),
        };
    }, [displayRef, frameRef, isCollapsed, openList, reopenHere, showSlot]);

    useLibrarySuiteChromeRegistration({ suiteId: BRAVAIS_SUITE_ID, isInteractive: active, handlers });
    // 實測意見回饋 1：右下角的定位按鈕（BravaisStageChrome）直接用同一份實現（定位正在播放），不另寫一遍。
    return handlers;
};
