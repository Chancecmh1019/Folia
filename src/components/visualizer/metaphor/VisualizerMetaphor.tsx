import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Line } from '../../../types';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixi/pixiRuntimeHost';
import { useLyricRenderQuality } from '../renderQuality/useLyricRenderQuality';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import type { MetaphorRuntime, MetaphorSong } from './createMetaphorRuntime';
import type { MetaphorTuning } from './types';

// src/components/visualizer/metaphor/VisualizerMetaphor.tsx
// 隱喻的 React 外殼：掛共享 shell 與底部字幕層，把按需載入的 three.js 執行時建一次（useVisualizerPixiHost 託管，
// 它與渲染器無關），換歌、換主題、換設定、暫停、靜態模式都就地推給執行時。WebGL 上下文丟了就換一個 epoch 重建；
// 播放頁透明與否切換時也重建（畫布帶不帶 alpha 只能在建上下文時定）。每幀的時間只在執行時的迴圈裡讀 currentTime，不進 React state。

const EMPTY_LINES: Line[] = [];

interface VisualizerMetaphorProps extends VisualizerSharedProps {
    metaphorTuning: MetaphorTuning;
}

const VisualizerMetaphor: React.FC<VisualizerMetaphorProps> = (props) => {
    const {
        metaphorTuning,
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
        seed = 'metaphor',
        songTitle,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        subtitleOverlayLayout,
        subtitleTheme,
        subtitleFontScale,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
    } = props;
    // 播放頁透明：紙不畫，只留墨、強調色和網點。樣式小圖也把背景標成透明，那只是「不畫共用背景」，小圖照樣畫紙。
    const seeThrough = !isPreviewMode && (props.background?.transparent ?? false);
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const [runtimeFailed, setRuntimeFailed] = useState(false);
    const [contextEpoch, setContextEpoch] = useState(0);
    // 全屏著色器沒有 MSAA，只跟解析度倍數；預覽的小圖保持原來的畫素密度
    const renderQuality = useLyricRenderQuality(metaphorTuning.render);
    const renderScale = isPreviewMode ? 1 : renderQuality.scale;

    // 執行時建立期間這些輸入可能已經變了；create 完成後按最新值補一次。
    const latestRef = useRef({ theme, paused, showText, staticMode, metaphorTuning, renderScale });
    latestRef.current = { theme, paused, showText, staticMode, metaphorTuning, renderScale };

    // 真正在畫的歌：切歌時滯後於 props，免得對著還沒到的歌詞編分鏡（songHandover.ts）。
    const committedSong = useVisualizerSongCommit({ seed, lines, currentTime, readyGraceMs: 3000 });
    const committedLines = committedSong.isInstrumental ? EMPTY_LINES : committedSong.lines;

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    const song = useMemo<MetaphorSong>(() => ({
        seed: committedSong.seed ?? 'metaphor',
        lines: committedLines,
        title: songTitle ?? '',
    }), [committedLines, committedSong.seed, songTitle]);

    const runtimeRef = useVisualizerPixiHost<MetaphorRuntime, MetaphorSong>({
        hostRef,
        label: 'Metaphor',
        // 只有真正需要新 WebGL 上下文的輸入；歌、主題、暫停、靜態模式都就地推給執行時。
        rebuildKey: [currentTime, audioPower, seeThrough, contextEpoch],
        song,
        create: async (host, initialSong, signal) => {
            const { MetaphorRuntime: Runtime } = await import('./createMetaphorRuntime');
            const latest = latestRef.current;
            const runtime = await Runtime.create({
                host,
                song: initialSong,
                theme: latest.theme,
                tuning: latest.metaphorTuning,
                renderScale: latest.renderScale,
                currentTime,
                audioPower,
                paused: latest.paused,
                staticMode: latest.staticMode,
                showText: latest.showText,
                seeThrough,
                onContextLost: () => setContextEpoch(epoch => epoch + 1),
                signal,
            });
            const current = latestRef.current;
            runtime.setTheme(current.theme);
            runtime.setTuning(current.metaphorTuning);
            runtime.setRenderScale(current.renderScale);
            runtime.setShowText(current.showText);
            runtime.setPlayback(current.paused, current.staticMode);
            return runtime;
        },
        swap: (runtime, nextSong) => runtime.swapSong(nextSong),
        destroy: runtime => runtime.destroy(),
        onFailedChange: setRuntimeFailed,
    });

    useEffect(() => { runtimeRef.current?.setTheme(theme); }, [theme, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setTuning(metaphorTuning); }, [metaphorTuning, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setRenderScale(renderScale); }, [renderScale, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setShowText(showText); }, [showText, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setPlayback(paused, staticMode); }, [paused, staticMode, runtimeRef]);

    // 暫停時迴圈停著，拖動進度要手動補一幀。
    useEffect(() => currentTime.on('change', () => {
        if (paused) runtimeRef.current?.requestFrame();
    }), [currentTime, paused, runtimeRef]);

    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);
    // 執行時建不起來時的退路：直接寫當前這一句（還沒唱到第一句時 currentLineIndex 是 -1）
    const fallbackText = currentLineIndex >= 0 && currentLineIndex < lines.length ? lines[currentLineIndex].fullText : '';

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
            renderBackground={false}
        >
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />
                {runtimeFailed && (
                    <div
                        className="absolute inset-0 flex items-center justify-center px-10 text-center"
                        style={{
                            color: theme.primaryColor,
                            fontFamily: resolveThemeFontStack(theme),
                            fontWeight: resolveThemeFontWeight(theme, 800),
                            fontSize: `clamp(2rem, ${5.4 * lyricsFontScale}vw, 5.6rem)`,
                        }}
                    >
                        {showText && !committedSong.isInstrumental ? (fallbackText || t('ui.waitingForMusic')) : null}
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

export default VisualizerMetaphor;
