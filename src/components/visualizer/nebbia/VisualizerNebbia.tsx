import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Line } from '../../../types';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import { ARRIVING_MARK } from '../preview/frozenPicture';
import { useFirstFrameDrawn } from '../styleTransition/firstFrame';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import { useLyricRenderQuality } from '../renderQuality/useLyricRenderQuality';
import { NebbiaRuntime } from './createNebbiaRuntime';
import { nebbiaSeesThrough } from './nebbiaBehind';
import { DEFAULT_NEBBIA_TUNING, type NebbiaTuning } from './types';

// src/components/visualizer/nebbia/VisualizerNebbia.tsx
// 霧箋的 React 外殼：掛共享 shell / 字幕層，執行時建一次，換歌、tuning、主題、暫停都就地推給它。
// 每幀的時間只在執行時的迴圈裡讀 currentTime，不進 React state。WebGL2 不可用或上下文丟了，就退回只顯示當前這句。
// 窗外換成共用背景（或播放頁透明）時畫布要帶透明通道，只能新建上下文；窗外在街景和水族箱之間換時著色器要按另一套編：都是執行時整個重建。
const EMPTY_LINES: Line[] = [];

type Props = VisualizerSharedProps & { nebbiaTuning?: NebbiaTuning };

const VisualizerNebbia: React.FC<Props> = (props) => {
    const {
        currentTime, currentLineIndex, lines, theme, audioPower, audioBands,
        showText = true, lyricsFontScale = 1, staticMode = false, paused = false, seed = 'nebbia', songTitle, songArtist,
        isPlayerChromeHidden = false, hideTranslationSubtitle = false, isPreviewMode = false,
        subtitleOverlayLayout, subtitleTheme, subtitleFontScale, subtitleOverlayOpacity, subtitleOverlayBackground, subtitleUpcomingLyricsBlur,
        isDaylight = false, nebbiaTuning = DEFAULT_NEBBIA_TUNING,
    } = props;
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const runtimeRef = useRef<NebbiaRuntime | null>(null);
    const [failed, setFailed] = useState(false);
    // WebGL 上下文丟了又回來時加一，重建執行時
    const [generation, setGeneration] = useState(0);
    // 著色器在後臺編，第一幀之前畫布是空的：拿這一刻做小圖的（frozenPicture.ts）等它畫出來
    const [drawn, setDrawn] = useState(false);
    const firstFrameDrawn = useFirstFrameDrawn();
    // 解析度（#929）：全屏著色器沒有 MSAA，只跟解析度倍數；預覽的小圖保持原來的畫素密度
    const renderQuality = useLyricRenderQuality(nebbiaTuning.render);
    const renderScale = isPreviewMode ? 1 : renderQuality.scale;
    const seeThrough = nebbiaSeesThrough(nebbiaTuning, props.background, props.isPreviewMode);
    // 透出後面時（播放頁透明）窗外不畫，但選了水族箱時水珠裡折射的還是水族箱（水母照樣遊，車不顛）；選了共用背景就折射街景
    const scene = nebbiaTuning.behind === 'aquarium' ? 'aquarium' : 'night';
    const glass = nebbiaTuning.glass;

    // 真正在畫的歌：切歌時滯後於 props，免得對著還沒到的歌詞排版（songHandover.ts）
    const committed = useVisualizerSongCommit({ seed, lines, currentTime, readyGraceMs: 3000 });
    const committedLines = committed.isInstrumental ? EMPTY_LINES : committed.lines;
    const song = useMemo(
        () => ({ lines: committedLines, seed: committed.seed ?? 'nebbia', title: songTitle, artist: songArtist }),
        [committedLines, committed.seed, songTitle, songArtist],
    );

    const latest = useRef({ theme, tuning: nebbiaTuning, renderScale, song, lyricsFontScale, showText, isDaylight, paused, staticMode, firstFrameDrawn });
    latest.current = { theme, tuning: nebbiaTuning, renderScale, song, lyricsFontScale, showText, isDaylight, paused, staticMode, firstFrameDrawn };

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return undefined;
        let runtime: NebbiaRuntime;
        try {
            const l = latest.current;
            runtime = new NebbiaRuntime({
                host,
                seeThrough,
                scene,
                glass,
                currentTime,
                vocal: audioBands.vocal,
                onFirstFrame: () => { setDrawn(true); latest.current.firstFrameDrawn(); },
                onFailed: () => { setFailed(true); setDrawn(true); latest.current.firstFrameDrawn(); },
                onRestored: () => setGeneration(value => value + 1),
            }, l.theme, l.tuning, l.renderScale);
            runtime.setFontScale(l.lyricsFontScale);
            runtime.setShowText(l.showText);
            runtime.setDaylight(l.isDaylight);
            runtime.setPlayback(l.paused, l.staticMode);
            runtime.setSong(l.song);
        } catch (error) {
            console.warn('[Nebbia] runtime failed to start', error);
            setFailed(true);
            setDrawn(true);
            latest.current.firstFrameDrawn();
            return undefined;
        }
        runtimeRef.current = runtime;
        setFailed(false);
        return () => {
            runtimeRef.current = null;
            runtime.destroy();
        };
    }, [audioBands.vocal, currentTime, generation, glass, scene, seeThrough]);

    useEffect(() => { runtimeRef.current?.setSong(song); }, [song]);
    useEffect(() => { runtimeRef.current?.setTuning(nebbiaTuning); }, [nebbiaTuning]);
    useEffect(() => { runtimeRef.current?.setRenderScale(renderScale); }, [renderScale]);
    useEffect(() => { runtimeRef.current?.setTheme(theme); }, [theme]);
    useEffect(() => { runtimeRef.current?.setFontScale(lyricsFontScale); }, [lyricsFontScale]);
    useEffect(() => { runtimeRef.current?.setShowText(showText); }, [showText]);
    useEffect(() => { runtimeRef.current?.setDaylight(isDaylight); }, [isDaylight]);
    useEffect(() => { runtimeRef.current?.setPlayback(paused, staticMode); }, [paused, staticMode]);
    // 暫停時迴圈停著，拖動進度要手動補一幀
    useEffect(() => currentTime.on('change', () => {
        if (paused) runtimeRef.current?.requestFrame();
    }), [currentTime, paused]);

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime, currentLineIndex, lines, getLineEndTime: getLineRenderEndTime,
    });
    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);

    return (
        <VisualizerShell theme={theme} audioPower={audioPower} audioBands={audioBands} sharedProps={props} renderBackground={seeThrough}>
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" style={{ background: seeThrough ? undefined : '#05070a' }}>
                <div ref={hostRef} className="absolute inset-0" aria-hidden="true" {...(drawn ? {} : { [ARRIVING_MARK]: '' })} />
                {failed && (
                    <div
                        className="absolute inset-0 flex items-center justify-center px-10 text-center"
                        style={{
                            color: theme.primaryColor,
                            fontFamily: resolveThemeFontStack(theme),
                            fontWeight: resolveThemeFontWeight(theme, 600),
                            fontSize: `clamp(2rem, ${5.4 * lyricsFontScale}vw, 5.6rem)`,
                        }}
                    >
                        {showText && !committed.isInstrumental ? (activeLine?.fullText || t('ui.waitingForMusic')) : null}
                    </div>
                )}
            </div>
            <VisualizerSubtitleOverlay
                showText={showText}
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

export default VisualizerNebbia;
