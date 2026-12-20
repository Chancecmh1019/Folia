import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { Line, Theme } from '../../../types';
import { loadLucideIcons } from '../../../services/lucideIconResolver';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixi/pixiRuntimeHost';
import { useGlobalLyricRenderQuality, useLyricRenderQualityPin } from '../renderQuality/lyricRenderQualityPin';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import { closeMachiCameraBar, isMachiCameraBarOpen, subscribeMachiCameraBar } from './cameraBar';
import type { MachiRuntime, MachiSongContext } from './createMachiRuntime';
import MachiCameraBar from './MachiCameraBar';
import { pinMachiQualityForExport } from './machiTuning';
import type { MachiSceneId, MachiTuning } from './types';

// src/components/visualizer/machi/VisualizerMachi.tsx
// 町景的 React 外殼：掛共享 shell 與底部字幕層，把按需載入的 three.js 執行時建一次（useVisualizerPixiHost 託管，
// 它與渲染器無關），換歌、換主題、換設定（場景、時間、天氣）、暫停、靜態模式都就地推給執行時。
// WebGL 上下文丟了就換一個 epoch 重建；透明模式（播放頁透明）切換時也重建（畫布帶不帶 alpha 只能在建上下文時定）。
// 每幀的時間只在執行時的迴圈裡讀 currentTime，不進 React state。
// 播放頁上（不是預覽、宿主存得下改動）控制面板的攝影機按鈕開啟取景控制條（MachiCameraBar）：開著時底部字幕讓開；
// 拖它的滑塊時改動先記在這裡的草稿上、只推給執行時，鬆手或收起時再一次存下。

const EMPTY_LINES: Line[] = [];

/** 主題沒有圖示時招牌上用的兜底圖示。 */
export const MACHI_FALLBACK_ICONS = ['Store', 'Umbrella', 'CloudRain', 'Moon'];

/** 招牌同步畫圖示：建執行時與換歌 / 換主題前先把主題圖示和兜底圖示載入好。 */
const loadMachiIcons = (theme: Theme) => loadLucideIcons([...(theme.lyricsIcons ?? []), ...MACHI_FALLBACK_ICONS]);

interface VisualizerMachiProps extends VisualizerSharedProps {
    machiTuning: MachiTuning;
}

const VisualizerMachi: React.FC<VisualizerMachiProps> = (props) => {
    const {
        machiTuning,
        currentTime,
        currentLineIndex,
        lines,
        theme,
        audioPower,
        audioBands,
        showText = true,
        lyricsFontScale = 1,
        staticMode = false,
        paused = false,
        isPreviewMode = false,
        seed = 'machi',
        songTitle,
        songArtist,
        songAlbum,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        subtitleOverlayLayout,
        subtitleTheme,
        subtitleFontScale,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
        onVisualizerTuningChange,
    } = props;
    // 透明模式：町景不畫天空，只留街景本身。樣式小圖也把背景標成透明，那只是「不畫共用背景」，小圖照樣畫天空。
    const transparent = !isPreviewMode && (props.background?.transparent ?? false);
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const [runtimeFailed, setRuntimeFailed] = useState(false);
    // 歌詞畫布的全域性解析度與抗鋸齒擋位：畫質裡跟隨全域性的兩項用它。影片匯出釘住了 1× 時，町景自己選的解析度、抗鋸齒和自動降級
    // 也不算（下面 shownTuning，pinMachiQualityForExport）。
    const renderQuality = useGlobalLyricRenderQuality();
    const renderPinned = useLyricRenderQualityPin() !== null;
    const [contextEpoch, setContextEpoch] = useState(0);
    // 取景控制條：只在播放頁上（預覽不接拖拽，也沒有地方存改動；畫面在主頁後面當背景時也不出）。
    const onPlayerPage = useAppViewStore(state => state.view === 'player');
    const cameraBarAvailable = onPlayerPage && !isPreviewMode && Boolean(onVisualizerTuningChange);
    const cameraBarOpen = useSyncExternalStore(subscribeMachiCameraBar, isMachiCameraBarOpen, isMachiCameraBarOpen) && cameraBarAvailable;
    const [shownScene, setShownScene] = useState<MachiSceneId | null>(null);
    // 取景控制條拖動中的改動（還沒存）：畫面用存下的 tuning 疊上它。
    const barDraftRef = useRef<Partial<MachiTuning> | null>(null);
    const [barDraft, setBarDraft] = useState<Partial<MachiTuning> | null>(null);
    const shownTuning = useMemo(() => {
        const tuning = barDraft ? { ...machiTuning, ...barDraft } : machiTuning;
        if (!renderPinned) return tuning;
        const quality = pinMachiQualityForExport(tuning.quality);
        return quality === tuning.quality ? tuning : { ...tuning, quality };
    }, [machiTuning, barDraft, renderPinned]);

    // 執行時建立期間這些輸入可能已經變了；create 完成後按最新值補一次。
    const latestRef = useRef({ theme, paused, showText, staticMode, machiTuning, shownTuning, renderQuality, onVisualizerTuningChange });
    latestRef.current = { theme, paused, showText, staticMode, machiTuning, shownTuning, renderQuality, onVisualizerTuningChange };

    const previewFromBar = useCallback((patch: Partial<MachiTuning>) => {
        barDraftRef.current = { ...barDraftRef.current, ...patch };
        setBarDraft(barDraftRef.current);
    }, []);
    // 把草稿（連同這一下的改動）存下；沒有要存的就什麼也不做。
    const commitFromBar = useCallback((patch?: Partial<MachiTuning>) => {
        const draft = { ...barDraftRef.current, ...patch };
        barDraftRef.current = null;
        setBarDraft(null);
        if (Object.keys(draft).length > 0) latestRef.current.onVisualizerTuningChange?.(draft);
    }, []);
    const flushBar = useCallback(() => commitFromBar(), [commitFromBar]);

    // 真正在畫的歌：切歌時滯後於 props，免得對著還沒到的歌詞換牌面（songHandover.ts）。
    const committedSong = useVisualizerSongCommit({ seed, lines, currentTime, readyGraceMs: 3000 });
    const committedLines = committedSong.isInstrumental ? EMPTY_LINES : committedSong.lines;

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    const songContext = useMemo<MachiSongContext>(() => ({
        seed: committedSong.seed ?? 'machi',
        lines: committedLines,
        isInstrumental: committedSong.isInstrumental,
        title: songTitle ?? '',
        artist: songArtist ?? '',
        album: songAlbum ?? '',
    }), [committedLines, committedSong.isInstrumental, committedSong.seed, songAlbum, songArtist, songTitle]);

    const runtimeRef = useVisualizerPixiHost<MachiRuntime, MachiSongContext>({
        hostRef,
        label: 'Machi',
        // 只有真正需要新 WebGL 上下文的輸入；歌、主題、暫停、靜態模式都就地推給執行時。
        rebuildKey: [currentTime, audioPower, audioBands, isPreviewMode, transparent, contextEpoch],
        song: songContext,
        create: async (host, song, signal) => {
            const [{ MachiRuntime: Runtime }] = await Promise.all([
                import('./createMachiRuntime'),
                loadMachiIcons(latestRef.current.theme),
            ]);
            const latest = latestRef.current;
            const runtime = await Runtime.create({
                host,
                song,
                theme: latest.theme,
                tuning: latest.shownTuning,
                renderQuality: latest.renderQuality,
                currentTime,
                audioPower,
                audioBands,
                paused: latest.paused,
                staticMode: latest.staticMode,
                showText: latest.showText,
                previewMode: isPreviewMode,
                transparent,
                // 自定義視角下拖動停穩了：新視角存進 tuning 裡這個場景的那一份（宿主經 onVisualizerTuningChange 存）。
                onViewChange: (view, scene) => {
                    const latest = latestRef.current;
                    latest.onVisualizerTuningChange?.({ camera: 'custom', views: { ...latest.machiTuning.views, [scene]: view } } satisfies Partial<MachiTuning>);
                },
                onSceneShown: setShownScene,
                fallbackIcons: MACHI_FALLBACK_ICONS,
                onContextLost: () => setContextEpoch(epoch => epoch + 1),
                signal,
            });
            const current = latestRef.current;
            runtime.setTheme(current.theme);
            runtime.setTuning(current.shownTuning);
            runtime.setRenderQuality(current.renderQuality);
            runtime.setShowText(current.showText);
            runtime.setStaticMode(current.staticMode);
            runtime.setPaused(current.paused);
            return runtime;
        },
        swap: async (runtime, song) => {
            await loadMachiIcons(latestRef.current.theme);
            runtime.swapSong(song);
        },
        destroy: runtime => runtime.destroy(),
        onFailedChange: setRuntimeFailed,
    });

    useEffect(() => {
        let cancelled = false;
        void loadMachiIcons(theme).then(() => {
            if (!cancelled) runtimeRef.current?.setTheme(theme);
        });
        return () => { cancelled = true; };
    }, [theme, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setTuning(shownTuning);
    }, [shownTuning, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setRenderQuality(renderQuality);
    }, [renderQuality, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setShowText(showText);
    }, [showText, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setStaticMode(staticMode);
    }, [staticMode, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setPaused(paused);
    }, [paused, runtimeRef]);

    // 離開播放頁、播放頁的町景畫面拆掉（換了別的歌詞樣式）時收起取景控制條。
    useEffect(() => {
        if (!cameraBarAvailable) return undefined;
        return () => closeMachiCameraBar();
    }, [cameraBarAvailable]);

    // 取景控制條收起（不論從哪收起）時，還沒存的拖動改動存下。
    useEffect(() => {
        if (!cameraBarOpen) commitFromBar();
    }, [cameraBarOpen, commitFromBar]);

    // 暫停時迴圈停著，拖動進度要手動補一幀。
    useEffect(() => currentTime.on('change', () => {
        if (paused || staticMode) runtimeRef.current?.renderOnce();
    }), [currentTime, paused, staticMode, runtimeRef]);

    const fallbackFontFamily = resolveThemeFontStack(theme);
    const fallbackFontWeight = resolveThemeFontWeight(theme, 700);
    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
            renderBackground={false}
        >
            <div className="absolute inset-0 z-10 overflow-hidden">
                {/* 拖拽旋轉、縮放要收到指標，所以這一層不是 pointer-events-none；預覽裡不接拖拽。 */}
                <div
                    ref={hostRef}
                    className={`absolute inset-0 z-10 ${isPreviewMode ? 'pointer-events-none' : ''}`}
                    aria-hidden="true"
                />
                {runtimeFailed && (
                    <div
                        className="pointer-events-none absolute inset-0 flex items-center justify-center px-10 text-center"
                        style={{
                            color: theme.primaryColor,
                            fontFamily: fallbackFontFamily,
                            fontWeight: fallbackFontWeight,
                            fontSize: `clamp(2rem, ${5.4 * lyricsFontScale}vw, 5.6rem)`,
                        }}
                    >
                        {showText && !committedSong.isInstrumental ? (activeLine?.fullText || t('ui.waitingForMusic')) : null}
                    </div>
                )}
            </div>

            {cameraBarOpen && shownScene && onVisualizerTuningChange && (
                <MachiCameraBar
                    tuning={shownTuning}
                    scene={shownScene}
                    theme={theme}
                    t={t}
                    isPlayerChromeHidden={isPlayerChromeHidden}
                    onPreview={previewFromBar}
                    onCommit={flushBar}
                    onTuningChange={commitFromBar}
                    onClose={closeMachiCameraBar}
                />
            )}

            <VisualizerSubtitleOverlay
                showText={showText && !cameraBarOpen}
                activeLine={activeLine}
                recentCompletedLine={recentCompletedLine}
                nextLines={nextLines}
                theme={theme}
                subtitleTheme={subtitleTheme}
                translationFontSize={subtitleFontSizes.translationFontSize}
                upcomingFontSize={subtitleFontSizes.upcomingFontSize}
                subtitleFontScale={subtitleFontScale}
                subtitleOverlayOpacity={subtitleOverlayOpacity}
                subtitleOverlayBackground={subtitleOverlayBackground}
                subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                isPlayerChromeHidden={isPlayerChromeHidden}
                hideTranslationSubtitle={hideTranslationSubtitle}
                subtitleOverlayLayout={subtitleOverlayLayout}
            />
        </VisualizerShell>
    );
};

export default VisualizerMachi;
