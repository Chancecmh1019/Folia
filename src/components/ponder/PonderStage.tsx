import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { usePonderStore } from '../../stores/usePonderStore';
import { resolveReducedMotion, useMotionSettingsStore } from '../../stores/useMotionSettingsStore';
import { usePonderSessionKeys } from '../../hooks/usePonderSessionKeys';
import { compilePonderScene } from '../../utils/ponder/compilePonderTimeline';
import { keyframeTicks } from '../../utils/ponder/ponderKeyframes';
import { resolvePonderAnchors } from '../../utils/ponder/resolvePonderAnchors';
import { fitRectsToStage } from '../../utils/ponder/fitRectsToStage';
import { ponderStageScreen } from '../../utils/ponder/ponderStageLayout';
import { refreshPonderDomRectSnapshot, type PonderDomRectSnapshot } from '../../utils/ponder/ponderDomRectSnapshot';
import { findPonderTarget } from './ponderRegistry';
import { type SettingsAnchorId } from '../../utils/settingsAnchorModel';
import { openSettingsFromPonder, openVisualizerSettingsFromPonder } from '../../services/ponder/pagePonderTarget';
import type { VisualizerSettingsSection } from '../../stores/useSettingsModalStore';
import { openPonderActionUrl } from '../../services/ponder/ponderActionUrl';
import { SettingsKitThemeContext } from '../modal/settings/kit/kitTheme';
import { ponderLayerMotion } from './ponderMotion';
import { ponderLayerTokens, ponderWindowTokens } from './ponderTheme';
import { createPonderStageNodes } from './ponderStageNodes';
import { usePonderTimeline, type PonderTimelineControls } from './usePonderTimeline';
import PonderActors from './PonderActors';
import PonderCaptionBlock from './PonderCaptionBlock';
import PonderChrome from './PonderChrome';
import PonderSkeletonLayer from './PonderSkeletonLayer';
import PonderNextChapterCue from './PonderNextChapterCue';
import PonderRelatedTargets from './PonderRelatedTargets';
import { PONDER_AUTO_ADVANCE_MS, type PonderRect } from '../../types/ponder';
import type { Theme } from '../../types';

// src/components/ponder/PonderStage.tsx
// 教程層本體。這是懶載入 chunk 的根 —— animejs 只經由 usePonderTimeline 進到這條鏈裡。
//
// 矩形在進入瞬間採一次就定住，不訂閱任何東西：底欄基線是 React 之外的 MotionValue、
// Lattice 相機也繞過 React，訂閱既拿不到正確值也違反 guardrails。視窗尺寸變了才重採一次。
//
// 退場那一小段（ponderMotion 的 base 時長）裡 store 的 session 已經是 null 了，這一層卻還要留在螢幕上。所以這裡存一份
// 最後的 session 快照，整棵樹在退場期間繼續按它渲染 —— 少了這一步，關閉時會先整屏閃成空白
// 再淡出，等於沒有退場動畫。

/** resize 後等這麼久再重採，避免拖動視窗時連續重建時間線。 */
const RESAMPLE_DEBOUNCE_MS = 250;

/** 「本頁可單獨思索的元件」那張浮層卡佔掉的右側寬度（卡寬 224 + 右邊距）。 */
const RELATED_PANEL_GUTTER_PX = 248;

/** 骨架離那塊屏的邊至少這麼遠。 */
const SCREEN_INSET_PX = 20;

const readViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

/** 時間線重建的那一刻（視窗變了）使用者是不是停著的。 */
const readPaused = () => usePonderStore.getState().isPaused;

type PonderStageProps = {
    theme?: Theme;
    isDaylight: boolean;
};

const readRect = (selector: string): PonderRect | null => {
    const element = document.querySelector(selector);
    if (!element) {
        return null;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) {
        return null;
    }
    // 圓角照量：真實介面裡是圓按鈕，骨架就該是圓的。
    const radius = window.getComputedStyle(element).borderRadius;
    return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        ...(radius && radius !== '0px' ? { radius } : {}),
    };
};

const PonderStage: React.FC<PonderStageProps> = ({ theme, isDaylight }) => {
    const { t } = useTranslation();
    const calm = useMotionSettingsStore(state => resolveReducedMotion(state, 'uiMicroMotion'));
    const liveSession = usePonderStore(state => state.session);
    const isPaused = usePonderStore(state => state.isPaused);
    const closePonder = usePonderStore(state => state.closePonder);
    const openPonder = usePonderStore(state => state.openPonder);
    const stepScene = usePonderStore(state => state.stepScene);
    const setPaused = usePonderStore(state => state.setPaused);

    // 退場期間 liveSession 已經是 null，但這一層還要按最後那次會話繼續渲染到退場播完。
    const lastSessionRef = useRef(liveSession);
    if (liveSession) {
        lastSessionRef.current = liveSession;
    }
    const session = liveSession ?? lastSessionRef.current;
    const isLeaving = liveSession === null;

    const target = session ? findPonderTarget(session.targetId) : null;

    // 章節按「此刻講不講得通」過濾：目標是按元件劃分的，一個元件裡卻不是每件事都始終存在 ——
    // 兩個槽位可以放十個動作中的任意兩個，沒放隨機時就不該有「隨機其實是洗一次牌」這一章。
    // 只在進入或換目標時求值一次，教程跑著的時候章節數不會變。
    const scenes = useMemo(
        () => (target ? target.scenes.filter(candidate => candidate.isAvailable?.() !== false) : []),
        [target],
    );
    const scene = scenes[session?.sceneIndex ?? 0] ?? null;

    const nodesRef = useRef(createPonderStageNodes());
    const [rects, setRects] = useState<Record<string, PonderRect>>({});
    // 視窗尺寸和骨架矩形同一個口徑：進入時採一次，視窗變了才和矩形一起重採。
    const [viewport, setViewport] = useState(readViewport);
    // 骨架畫在上面的那塊屏。列了相關元件就在兩側給那張浮層卡讓出位置，卡才不壓在屏上。
    const screen = useMemo(
        () => ponderStageScreen(viewport, target?.relatedTargetIds ? RELATED_PANEL_GUTTER_PX : 0),
        [viewport, target],
    );
    const [sampleToken, setSampleToken] = useState(0);
    const domRectSnapshotRef = useRef<PonderDomRectSnapshot>({});
    const snapshotTargetIdRef = useRef<string | null>(null);
    const sampledTokenRef = useRef(-1);

    // 換場景或換目標時，節點表必須先清空 —— 上一場景的字幕節點已經解除安裝，留著會讓
    // 時間線對著 detached 節點寫屬性。
    useLayoutEffect(() => {
        nodesRef.current = createPonderStageNodes();
    }, [session?.targetId, session?.sceneIndex]);

    useLayoutEffect(() => {
        if (!scene || !target || !session) {
            return;
        }
        const targetChanged = snapshotTargetIdRef.current !== session.targetId;
        if (targetChanged) {
            // A different target has unrelated selectors and geometry; never mix both snapshots.
            domRectSnapshotRef.current = {};
            snapshotTargetIdRef.current = session.targetId;
            sampledTokenRef.current = -1;
        }
        if (sampledTokenRef.current !== sampleToken) {
            // Capture every chapter now, while hover-only controls are still mounted. On resize,
            // update what is measurable and retain the last good rect for anything now collapsed.
            domRectSnapshotRef.current = refreshPonderDomRectSnapshot(
                target.scenes,
                readRect,
                domRectSnapshotRef.current,
            );
            sampledTokenRef.current = sampleToken;
        }
        // 先按真實位置解析，再把整幅圖等比裝進那塊屏。
        // 必須在這裡一次性做完：骨架、聚焦框、游標全都消費這同一份 rects，
        // 任何一處單獨變換都會讓它們互相錯位。
        setRects(fitRectsToStage({
            rects: resolvePonderAnchors(scene.anchors, {
                readRect: selector => domRectSnapshotRef.current[selector] ?? null,
                viewport,
            }),
            viewport,
            chrome: {
                top: screen.top,
                bottom: viewport.height - screen.top - screen.height,
                left: screen.left,
                right: viewport.width - screen.left - screen.width,
            },
            gap: SCREEN_INSET_PX,
        }));
    }, [scene, sampleToken, session, target, viewport, screen]);

    useEffect(() => {
        if (!scene) {
            return;
        }
        let timer: number | null = null;
        const handleResize = () => {
            if (timer !== null) window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                timer = null;
                setViewport(readViewport());
                setSampleToken(token => token + 1);
            }, RESAMPLE_DEBOUNCE_MS);
        };
        window.addEventListener('resize', handleResize);
        return () => {
            window.removeEventListener('resize', handleResize);
            if (timer !== null) window.clearTimeout(timer);
        };
    }, [scene]);

    const plan = useMemo(() => (scene ? compilePonderScene(scene) : null), [scene]);
    const ticks = useMemo(() => (plan ? keyframeTicks(plan) : []), [plan]);

    // 一章播完停下，由卡片接手。isFinished 是離散事實，可以進 state。
    const [isFinished, setIsFinished] = useState(false);
    // 讀條被取消過沒有。取消是單向的：這一章裡一旦取消，就不再自己往下走。
    const [autoAdvanceCancelled, setAutoAdvanceCancelled] = useState(false);
    useLayoutEffect(() => {
        setIsFinished(false);
        setAutoAdvanceCancelled(false);
    }, [session?.targetId, session?.sceneIndex]);
    const handleComplete = useCallback(() => setIsFinished(true), []);

    const hasNextScene = Boolean(scenes[(session?.sceneIndex ?? 0) + 1]);
    const isAutoAdvancing = isFinished && hasNextScene && !isPaused && !autoAdvanceCancelled && !isLeaving;

    /**
     * 讀條走完就進下一章。
     *
     * 暫停、把指標移到「下一章」上、或者在讀條期間按任意鍵都會取消它 —— 這三件事
     * 都說明使用者此刻在看這一屏，而不是在等下一章。
     */
    useEffect(() => {
        if (!isAutoAdvancing) {
            return;
        }
        const timer = window.setTimeout(() => stepScene(1, scenes.length), PONDER_AUTO_ADVANCE_MS);
        return () => window.clearTimeout(timer);
    }, [isAutoAdvancing, stepScene, scenes.length]);

    // 按鍵的取消由 usePonderSessionKeys 轉發進來：它在 capture 階段把認不出的鍵
    // stopImmediatePropagation 掉，在外面再掛一個 keydown 監聽是收不到的。
    const cancelAutoAdvance = useCallback(() => setAutoAdvanceCancelled(true), []);

    // 時間線回到了前面（重播、跳關鍵幀、視窗變了重建）：「這一章播完了」就不再成立，「下一章」和讀條都該收起來。
    const handleRewind = useCallback(() => {
        setIsFinished(false);
        setAutoAdvanceCancelled(false);
    }, []);

    const emptyPlan = useMemo(() => ({ totalMs: 0, entries: [], keyframes: [] }), []);
    const controlsRef = usePonderTimeline({
        plan: plan ?? emptyPlan,
        rects,
        nodesRef,
        readPaused,
        onComplete: handleComplete,
        onRewind: handleRewind,
    });

    usePonderSessionKeys({
        // 退場那幾幀按 liveSession 判：會話已經關了，鍵盤就該立刻還給底下的介面。
        isActive: Boolean(liveSession),
        sceneCount: scenes.length,
        controlsRef,
        onAnyKey: cancelAutoAdvance,
    });

    /** 螢幕上的關鍵幀跳轉：時間線那頭已經停了，這裡把播放鍵的圖示同步成暫停態。 */
    const seekKeyframe = (seek: (controls: PonderTimelineControls) => void) => {
        const controls = controlsRef.current;
        if (!controls) return;
        seek(controls);
        setPaused(true);
    };

    // 畫在視窗之外的套件部件（提示氣泡）靠它知道深淺。
    const kitTheme = useMemo(() => ({ isDaylight, theme }), [isDaylight, theme]);

    if (!session || !target || !scene || !plan) {
        return null;
    }

    const layer = ponderLayerMotion(calm);
    const nextScene = scenes[session.sceneIndex + 1];

    /** 從頭播這一章。暫停著的時候按重播也是「播」，播放鍵要跟著變回去。 */
    const restartChapter = () => {
        controlsRef.current?.restart();
        setPaused(false);
    };

    const runAction = () => {
        if (!scene.action) return;
        // 外鏈不關教程：看完文件回來還想接著看這一章。
        if (scene.action.kind === 'openUrl') {
            openPonderActionUrl(scene.action.url);
            return;
        }
        if (scene.action.kind === 'openVisualizerSettings') {
            openVisualizerSettingsFromPonder(scene.action.section as VisualizerSettingsSection);
            return;
        }
        // 順序和「還要收掉哪幾層」都在 openSettingsFromPonder 裡 ——
        // 設定視窗是整個應用裡最低的浮層，漏關一層就會把它蓋住。
        openSettingsFromPonder(scene.action.anchorId as SettingsAnchorId);
    };

    return (
        <motion.div
            {...layer.backdrop}
            // 接管鍵盤：底下那些全域性熱鍵靠這個屬性讓路，這也是 G 不會在教程裡再次觸發的原因。
            // 退場期間就該摘掉 —— 教程已經關了，底下的熱鍵不必再等退場播完。
            data-folia-keyboard-window={isLeaving ? undefined : 'true'}
            data-testid="ponder-stage"
            // z-[220]：壓過狀態 toast（210），教程是全屏接管，不該被任何東西蓋住。
            // backdrop-blur 讓底下的真實介面退成一團輪廓而不是仍然可讀的文字：
            // 保留「這是同一個地方」的空間感，又不至於和骨架搶注意力。
            className={`fixed inset-0 z-[220] overflow-hidden bg-[var(--pd-veil)] backdrop-blur-md ${isLeaving ? 'pointer-events-none' : ''}`}
            style={ponderLayerTokens(isDaylight, theme)}
            role="dialog"
            aria-modal="true"
            aria-label={t(target.titleKey)}
        >
            <div className="st-window absolute inset-0 text-[color:var(--st-t1)]" style={ponderWindowTokens(isDaylight, theme, calm)}>
                <SettingsKitThemeContext.Provider value={kitTheme}>
                    {/* 畫面：一塊屏，骨架和會動的那幾個都畫在它上面。位移和縮放只掛在這一層：底襯要一直鋪滿，
                        跟著縮會在四邊露出沒蓋住的真實介面；外框那幾處只跟著底襯淡入。 */}
                    <motion.div {...layer.panel} data-ponder-stage-content className="absolute inset-0">
                        <div
                            data-ponder-screen
                            className="absolute rounded-[14px] bg-[var(--st-pv)] shadow-[0_0_0_1px_var(--st-line),0_30px_70px_rgba(0,0,0,0.28)]"
                            style={screen}
                        />
                        <PonderSkeletonLayer
                            rects={rects}
                            anchors={scene.anchors}
                            nodes={nodesRef.current}
                            theme={theme}
                            isDaylight={isDaylight}
                        />
                        <PonderActors plan={plan} rects={rects} anchors={scene.anchors} nodes={nodesRef.current} screen={screen} />
                    </motion.div>
                    <PonderChrome
                        title={t(target.titleKey)}
                        chapters={scenes.map(candidate => t(candidate.titleKey))}
                        sceneIndex={session.sceneIndex}
                        // 播完了也畫成「播放」：這時再按它是從頭看這一章。
                        isPaused={isPaused || isFinished}
                        ticks={ticks}
                        nodes={nodesRef.current}
                        screen={screen}
                        calm={calm}
                        // 點當前這一段是重播這一章；點別的段換到那一章。
                        onSelectChapter={index => (
                            index === session.sceneIndex ? restartChapter() : openPonder(session.targetId, index)
                        )}
                        onTogglePlay={() => {
                            const controls = controlsRef.current;
                            if (controls) setPaused(controls.toggle());
                        }}
                        onRestart={restartChapter}
                        onSeekToTick={index => seekKeyframe(controls => controls.seekToTick(index))}
                        onPrevKeyframe={() => seekKeyframe(controls => controls.seekPrevKeyframe())}
                        onNextKeyframe={() => seekKeyframe(controls => controls.seekNextKeyframe())}
                        onExit={closePonder}
                    >
                        <PonderCaptionBlock
                            sceneIndex={session.sceneIndex}
                            sceneCount={scenes.length}
                            sceneTitle={t(scene.titleKey)}
                            plan={plan}
                            nodes={nodesRef.current}
                            calm={calm}
                            actionLabel={scene.action ? t(scene.action.labelKey) : null}
                            onRunAction={runAction}
                            cue={isFinished && (
                                <PonderNextChapterCue
                                    nextSceneTitle={nextScene ? t(nextScene.titleKey) : null}
                                    onNextScene={() => stepScene(1, scenes.length)}
                                    autoAdvanceMs={isAutoAdvancing ? PONDER_AUTO_ADVANCE_MS : null}
                                    onCancelAutoAdvance={cancelAutoAdvance}
                                />
                            )}
                        />
                    </PonderChrome>
                    <PonderRelatedTargets
                        target={target}
                        accent={theme?.accentColor || (isDaylight ? '#27272a' : '#fafafa')}
                        isDaylight={isDaylight}
                    />
                </SettingsKitThemeContext.Provider>
            </div>
        </motion.div>
    );
};

export default PonderStage;
