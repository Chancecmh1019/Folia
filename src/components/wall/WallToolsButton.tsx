import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent, useTransform, type MotionStyle } from 'framer-motion';
import { CircleHelp, Command, Layers3, Settings2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLatticeSettingsStore } from '../../stores/useLatticeSettingsStore';
import { openCommandPalette } from '../../stores/useAppViewStore';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { usePlayerBottomBarBottomPx } from '../../hooks/usePlayerBottomBarBottomPx';
import { holdCompanionHover, releaseCompanionHover, useBottomDockStore, useIsDockCompactWithCapsule } from '../../stores/useBottomDockStore';
import { SlideActionButton } from '../shared/SlideActionButton';
import { WallToolsQuickRow, WallToolsRow, type WallToolsEntry, type WallToolsQuickAction } from './WallToolsRows';
import { useWallToolsCommonActions } from './useWallToolsCommonActions';
import { WallToolsQueueIsland } from './WallToolsQueueIsland';
import { useWallToolsHost } from './wallToolsHost';
import './WallToolsButton.css';

// src/components/wall/WallToolsButton.tsx
// 海報牆右下角的工具按鈕（Lattice 與 bravais 共用）：點按開啟錨定的玻璃面板，向左滑開啟命令面板。
// 面板從上到下：一排純圖示快捷格 → 音量 → 牆自己的條目 → 海報疊色 → 開燈 / 關燈與幫助。
// 兩面牆結構一致，只有和場景有關的部分由使用方傳入：按鈕上方的定位按鈕（above）、快捷排裡的 destination
// （bravais 前往 Lattice、Lattice 回到首頁）、自己的條目（bravais 的「牆面外觀」與透光、Lattice 的牆面形態與切歌自動聚焦）
// 和幫助內容。洗牌、主題、佇列、播放器、設定五格與音量滑條是公共部分，由 useWallToolsCommonActions 從宿主（wallToolsHost）組裝；
// 快捷格的固定順序是 shuffle-queue / generate-theme / queue / destination / open-player / open-settings，缺的跳過。
// 面板與佇列浮島（WallToolsQueueIsland，由快捷排的「佇列」格開合、偏好記在 useLatticeSettingsStore）都放在
// .lattice-tools-stack 裡、都在 rootRef 之內：點外部關閉天然把浮島算作「裡面」。stack 是 column-reverse：DOM 裡面板在前、
// 浮島在後（Tab 順序面板 → 浮島 → 按鈕），視覺上浮島在面板上方。浮島只在面板開啟、偏好展開、有宿主且不在私人 FM 時顯示；
// Esc 先由浮島撤自己的那一步（拖拽、內聯輸入、清空待確認，preventDefault），沒有可撤的才收起面板與浮島（偏好不變）。
// 疊色與燈光讀寫同一個 useLatticeSettingsStore——一套牆面外觀設定同時作用於 Lattice 與資料庫牆。
// 從 LatticeFocusButton 抽出（實測意見回饋 1），條目的行元件在 WallToolsRows。
// 翻牌交接（設計稿 §7「進入佇列」）：App 在首頁層與 Lattice 之上掛一個 WallToolsDock，兩面牆的按鈕都「認領」進同一個
// dock、由它畫出唯一的一顆——進 / 出 Lattice 時按鈕節點不重建、原地不動，只換條目與幫助（idPrefix 變了就先收起面板）。
// 沒有 dock 的地方（元件探針、Ponder 的合成介面）照舊就地渲染。

export type { WallToolsEntry, WallToolsQuickAction };

/** 快捷格的槽：給函式時只在面板開啟著渲染時求值（可用性隨時變，例如正在播放的那首在不在牆上）。 */
export type WallToolsQuickSlot = WallToolsQuickAction | (() => WallToolsQuickAction);

export type WallToolsButtonProps = {
    /** 面板與幫助的 id 字首（`<字首>-panel` / `<字首>-help`）。 */
    idPrefix: string;
    /** 按鈕的 title 與面板的可訪問名。 */
    label: string;
    isDaylight: boolean;
    /** 快捷排第四格（播放器、設定之前）：這面牆的去處（bravais 是 open-lattice，Lattice 是 go-home）；不給時沒有這一格。 */
    destination?: WallToolsQuickSlot;
    /** 音量下面那幾行（牆自己的條目）；給函式時只在面板開啟著渲染時求值（條目的可用性隨時變）。 */
    entries: readonly WallToolsEntry[] | (() => readonly WallToolsEntry[]);
    /** 幫助列表的內容（若干 `<li>`）。 */
    help: ReactNode;
    /**
     * 按鈕正上方、面板之下的一樣東西（Lattice 的定位按鈕，與集合頁的同一個）：與按鈕排成一列，面板與浮島整體上移讓開。
     * Lattice 與 bravais 都給（有歌在放時）。
     */
    above?: ReactNode;
    /**
     * 在 dock 裡時要不要認領（預設要）：牆此刻不顯示（首頁層被蓋住、當前層不歸這面牆）時不認領，dock 裡就沒有它這一份。
     * 不在 dock 裡（就地渲染）時不看它。
     */
    claimed?: boolean;
};

/** dock 的登記處（WallToolsDock 提供）：按鈕把自己的 props 認領進去，dock 畫最後認領的那一份。 */
export type WallToolsDockRegistry = {
    claim: (id: string, props: WallToolsButtonProps) => void;
    release: (id: string) => void;
};

export const WallToolsDockContext = createContext<WallToolsDockRegistry | null>(null);

const resolveSlot = (slot: WallToolsQuickSlot | undefined): WallToolsQuickAction | null => (
    slot ? (typeof slot === 'function' ? slot() : slot) : null
);

/** 按鈕與面板本身（dock 裡與就地渲染都畫這一份）。 */
export function WallToolsSurface({ idPrefix, label, isDaylight, destination, entries, help, above }: WallToolsButtonProps) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [showHelp, setShowHelp] = useState(false);
    // 面板正在隨這次開啟浮現：浮島與它同時掛上時晚一拍出現（下面的面板先到，浮島跟上）；面板入場動畫結束後復位，
    // 之後在開著的面板上點「佇列」格展開浮島不再等。
    const [islandTrailsPanel, setIslandTrailsPanel] = useState(false);
    // dock 裡換了牆（Ctrl+B 進 / 出 Lattice、翻牌交接）：idPrefix 變了就收起面板，不讓新牆接著開著舊牆的面板。
    const [shownPrefix, setShownPrefix] = useState(idPrefix);
    if (shownPrefix !== idPrefix) {
        setShownPrefix(idPrefix);
        setIsOpen(false);
        setShowHelp(false);
    }
    const rootRef = useRef<HTMLDivElement>(null);
    const lightsOn = useLatticeSettingsStore(state => state.latticeLightsOn);
    const handleToggleLatticeLights = useLatticeSettingsStore(state => state.handleToggleLatticeLights);
    const tintEnabled = useLatticeSettingsStore(state => state.latticePosterTintEnabled);
    const handleToggleLatticePosterTint = useLatticeSettingsStore(state => state.handleToggleLatticePosterTint);
    const isWideLayout = useMediaQuery('(min-width: 640px)');
    const bottomPx = usePlayerBottomBarBottomPx(isWideLayout ? 24 : 16);
    // 緊湊檔（視窗窄於 960，progress-bar v3）：按鈕掛到進度條膠囊的右端（bottomDock.css 平移根節點，面板與浮島跟著走），
    // 上方那顆定位按鈕不畫，定位改由膠囊左端的封面按（Lattice / bravais 把定位動作登記進 useBottomDockStore）。
    const isDocked = useIsDockCompactWithCapsule();
    useEffect(() => {
        useBottomDockStore.getState().setCompanion(`wall-tools:${idPrefix}`, true);
        return () => {
            useBottomDockStore.getState().setCompanion(`wall-tools:${idPrefix}`, false);
            releaseCompanionHover(true);
        };
    }, [idPrefix]);
    useEffect(() => {
        useBottomDockStore.getState().setCompanionOpen('wall-tools', isOpen);
        return () => useBottomDockStore.getState().setCompanionOpen('wall-tools', false);
    }, [isOpen]);
    // stack 的 max-height 要減掉按鈕此刻的底距（隨底欄抬升量變），經 CSS 變數交給樣式。
    const bottomVar = useTransform(bottomPx, value => `${value}px`);
    const host = useWallToolsHost();

    const close = () => {
        setIsOpen(false);
        setShowHelp(false);
    };

    useEffect(() => {
        if (!isOpen) return undefined;

        const handlePointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
                setIsOpen(false);
                setShowHelp(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                // 面板裡的東西（佇列浮島的拖拽、內聯輸入）已經用掉了這次 Esc：只撤那一步，面板不收。
                if (event.defaultPrevented) return;
                // 這次 Esc 只用來收起面板：牆自己的 Esc 階梯（bravais 在 window 上聽、認 defaultPrevented）不再處理它。
                event.preventDefault();
                setIsOpen(false);
                setShowHelp(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const handleOpenCommandPalette = () => {
        close();
        openCommandPalette();
    };

    const panelId = `${idPrefix}-panel`;
    const helpId = `${idPrefix}-help`;
    const queueIslandId = `${idPrefix}-queue-island`;
    const common = useWallToolsCommonActions({ queueIslandId });
    const showQueueIsland = isOpen && common.queueIslandShown && host !== null;
    const rows = isOpen ? (typeof entries === 'function' ? entries() : entries) : [];
    // 快捷排的固定順序：洗牌、主題、佇列、去處、播放器、設定；缺的跳過。
    const quick: WallToolsQuickAction[] = isOpen
        ? [common.shuffle, common.theme, common.queue, resolveSlot(destination), common.openPlayer, common.settings]
            .filter((action): action is WallToolsQuickAction => action !== null)
        : [];
    // 疊色開關兩邊都有（顏色與強度的細調仍在設定頁與命令面板）。
    const tintRow: WallToolsEntry = {
        kind: 'toggle',
        id: 'poster-tint',
        icon: Layers3,
        label: t('options.latticePosterTint'),
        checked: tintEnabled,
        onToggle: handleToggleLatticePosterTint,
    };

    return (
        <motion.div
            ref={rootRef}
            style={{ '--wall-tools-bottom': bottomVar } as unknown as MotionStyle}
            className={`lattice-tools group dock-companion dock-companion--wall-tools ${isDocked ? 'is-docked' : ''} ${above && !isDocked ? 'has-above' : ''} ${isDaylight ? 'is-daylight' : ''}`}
            // 掛在膠囊上時滑鼠停在這裡膠囊也算懸停；只認滑鼠和筆，手指點完補發的 mouseenter 不算。
            onPointerEnter={(event) => { if (isDocked && event.pointerType !== 'touch') holdCompanionHover(); }}
            onPointerLeave={(event) => { if (event.pointerType !== 'touch') releaseCompanionHover(); }}
        >
            {/* 面板與佇列浮島疊在按鈕上方的一列裡（column-reverse：面板在下、浮島在上）：定位在 stack 上，面板自己不再 absolute。 */}
            <div className={showQueueIsland ? 'lattice-tools-stack has-queue-island' : 'lattice-tools-stack'}>
                <AnimatePresence initial={false}>
                    {isOpen && (
                        <motion.div
                            id={panelId}
                            role="menu"
                            aria-label={label}
                            initial={{ opacity: 0, scale: 0.9, originX: 1, originY: 1 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                            onAnimationComplete={() => setIslandTrailsPanel(false)}
                            className={quick.length > 0 ? 'lattice-tools-panel has-quick-actions' : 'lattice-tools-panel'}
                        >
                            {quick.length > 0 && <WallToolsQuickRow actions={quick} onDone={close} />}
                            <WallToolsRow entry={common.volume} onDone={close} />
                            {rows.map(entry => <WallToolsRow key={entry.id} entry={entry} onDone={close} />)}
                            <WallToolsRow entry={tintRow} onDone={close} />
                            <div className="lattice-tools-help-section" role="none">
                                <button
                                    type="button"
                                    role="menuitemcheckbox"
                                    aria-checked={lightsOn}
                                    aria-label={t('home.latticeLights')}
                                    className="lattice-tools-lights-toggle"
                                    onClick={() => handleToggleLatticeLights(!lightsOn)}
                                >
                                    <span className={lightsOn ? 'is-active' : ''}>{t('home.latticeLightsOn')}</span>
                                    <span className={lightsOn ? '' : 'is-active'}>{t('home.latticeLightsOff')}</span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="lattice-tools-action lattice-tools-help-trigger"
                                    aria-label={t('home.latticeHelp')}
                                    title={t('home.latticeHelp')}
                                    aria-expanded={showHelp}
                                    aria-controls={helpId}
                                    onClick={() => setShowHelp(visible => !visible)}
                                >
                                    <CircleHelp aria-hidden="true" />
                                </button>
                                <AnimatePresence initial={false}>
                                    {showHelp && (
                                        <motion.div
                                            id={helpId}
                                            role="note"
                                            className="lattice-tools-help"
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.18, ease: 'easeOut' }}
                                        >
                                            <ul>{help}</ul>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
                <AnimatePresence initial={false}>
                    {showQueueIsland && <WallToolsQueueIsland key="queue-island" id={queueIslandId} host={host} trailsPanel={islandTrailsPanel} onClosePanel={close} />}
                </AnimatePresence>
            </div>

            {!isDocked && above}
            <SlideActionButton
                docked={isDocked}
                keepTouchTargetVisible
                icon={isOpen ? X : Settings2}
                title={label}
                onActivate={() => {
                    setIslandTrailsPanel(!isOpen);
                    setIsOpen(open => {
                        if (open) setShowHelp(false);
                        return !open;
                    });
                }}
                slideIcon={Command}
                slideTitle={t('options.gridSlideTargetCommandPalette')}
                onSlide={handleOpenCommandPalette}
                isDaylight={isDaylight}
                accentColor="var(--text-accent)"
                accentForeground="var(--text-on-accent, #ffffff)"
            />
        </motion.div>
    );
}

/**
 * 牆用的入口：外面有 dock 時把 props 認領進去、自己不畫（dock 畫唯一的一顆）；沒有 dock 時就地渲染。
 * 在 AnimatePresence 裡退場途中（Lattice 整層淡出）就撤回認領，免得按鈕在已經離開的牆上多停一會兒。
 */
export default function WallToolsButton(props: WallToolsButtonProps) {
    const dock = useContext(WallToolsDockContext);
    const id = useId();
    const present = useIsPresent();
    const claimed = (props.claimed ?? true) && present;
    // 每次提交都把最新的 props 交給 dock（條目、幫助隨牆的狀態變）；不認領時撤回。
    useLayoutEffect(() => {
        if (!dock) return;
        if (claimed) dock.claim(id, props);
        else dock.release(id);
    });
    useLayoutEffect(() => (dock ? () => dock.release(id) : undefined), [dock, id]);
    return dock ? null : <WallToolsSurface {...props} />;
}
