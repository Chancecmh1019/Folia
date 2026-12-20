// Copyright (c) 2026 chthollyphile
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Line, Theme } from '../../../types';
import { loadLucideIcons } from '../../../services/lucideIconResolver';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { resolveLyricAntialias } from '../../../utils/lyricRenderQuality';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixi/pixiRuntimeHost';
import { useLyricRenderQuality } from '../renderQuality/useLyricRenderQuality';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import type { HanabiPixiRuntime, HanabiSongContext } from './createHanabiPixiRuntime';
import type { HanabiCreditsMetadata } from './hanabiCreditsLayer';
import { compileHanabiProgram } from './hanabiProgram';
import { HANABI_FALLBACK_ICON } from './collage/collagePlan';
import type { HanabiTuning } from './types';

// src/components/visualizer/hanabi/VisualizerHanabi.tsx
// 花火的 React 外殼：掛共享 shell / 字幕層，把按需載入的 Pixi 執行時建一次，換歌、tuning、暫停都就地推給它。
// 每幀的時間只在執行時的 draw loop 裡讀 currentTime，不進 React state。
const EMPTY_HANABI_LINES: Line[] = [];

/** 場景同步建，拼貼裡的圖示貼紙只畫已載入的圖示：建執行時與換歌 / 換主題前先把主題圖示和花載入好。 */
const loadHanabiIcons = (theme: Theme) => loadLucideIcons([...(theme.lyricsIcons ?? []), HANABI_FALLBACK_ICON]);

const VisualizerHanabi: React.FC<VisualizerSharedProps & { hanabiTuning: HanabiTuning }> = (props) => {
    const {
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
        seed = 'hanabi',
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
        isPreviewMode = false,
        hanabiTuning,
    } = props;
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const [runtimeFailed, setRuntimeFailed] = useState(false);

    // 解析度與抗鋸齒（#929）：全域性擋位疊上本樣式的覆蓋。預覽（樣式架小圖、主題樂園）保持原來的密度、不開 MSAA。
    // 抗鋸齒原來寫死關著，「自動」就是關。
    const renderQuality = useLyricRenderQuality(hanabiTuning.render);
    const renderScale = isPreviewMode ? 1 : renderQuality.scale;
    const antialias = isPreviewMode ? false : resolveLyricAntialias(renderQuality.antialias, false);

    // 執行時建立期間這些輸入可能已經變了；create 完成後按最新值補一次。
    const latestRef = useRef({ tuning: hanabiTuning, paused, showText, staticMode, renderScale });
    latestRef.current = { tuning: hanabiTuning, paused, showText, staticMode, renderScale };
    const metadataRef = useRef<HanabiCreditsMetadata>({ title: songTitle, artist: songArtist, album: songAlbum });
    metadataRef.current = { title: songTitle, artist: songArtist, album: songAlbum };

    // 真正在畫的歌：切歌時滯後於 props，免得對著還沒到的歌詞重建場景（songHandover.ts）。
    const committedSong = useVisualizerSongCommit({
        seed,
        lines,
        currentTime,
        readyGraceMs: 3000,
    });
    const committedSeed = committedSong.seed;
    const committedLines = committedSong.isInstrumental ? EMPTY_HANABI_LINES : committedSong.lines;

    // 純音樂 / 歌詞還沒到：編譯成只有間奏鏡頭的程式（煙花照常一路升空）。showText 關掉時仍按真實歌詞編譯，
    // 鏡頭節奏跟著歌走，只是不畫字。
    const program = useMemo(
        () => compileHanabiProgram(committedLines, committedSeed),
        [committedLines, committedSeed],
    );
    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    const songContext = useMemo<HanabiSongContext>(
        () => ({ seed: committedSeed, program, theme }),
        [committedSeed, program, theme],
    );

    const runtimeRef = useVisualizerPixiHost<HanabiPixiRuntime, HanabiSongContext>({
        hostRef,
        label: 'Hanabi',
        // 只有真正需要新 WebGL 上下文的輸入（抗鋸齒只能建上下文時定）；歌、tuning、解析度、暫停、靜態模式都就地推給執行時。
        rebuildKey: [currentTime, antialias],
        song: songContext,
        create: async (host, song, signal) => {
            const [{ HanabiPixiRuntime }] = await Promise.all([
                import('./createHanabiPixiRuntime'),
                loadHanabiIcons(song.theme),
            ]);
            const latest = latestRef.current;
            const runtime = await HanabiPixiRuntime.create({
                host,
                song,
                tuning: latest.tuning,
                currentTime,
                staticMode: latest.staticMode,
                showText: latest.showText,
                paused: latest.paused,
                metadata: metadataRef.current,
                renderScale: latest.renderScale,
                antialias,
                signal,
            });
            const current = latestRef.current;
            runtime.setSongMetadata(metadataRef.current);
            runtime.setTuning(current.tuning);
            runtime.setRenderScale(current.renderScale);
            runtime.setShowText(current.showText);
            runtime.setStaticMode(current.staticMode);
            runtime.setPaused(current.paused);
            return runtime;
        },
        swap: async (runtime, song, signal) => {
            await loadHanabiIcons(song.theme);
            return runtime.swapSong(song, signal);
        },
        destroy: runtime => runtime.destroy(),
        onFailedChange: setRuntimeFailed,
    });

    useEffect(() => {
        runtimeRef.current?.setTuning(hanabiTuning);
    }, [hanabiTuning, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setRenderScale(renderScale);
    }, [renderScale, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setShowText(showText);
    }, [showText, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setStaticMode(staticMode);
    }, [staticMode, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setSongMetadata(metadataRef.current);
    }, [songAlbum, songArtist, songTitle, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setPaused(paused);
    }, [paused, runtimeRef]);

    // 暫停時 ticker 停著，拖動進度要手動補一幀。
    useEffect(() => currentTime.on('change', () => {
        if (paused) runtimeRef.current?.renderOnce();
    }), [currentTime, paused, runtimeRef]);

    const fallbackFontFamily = resolveThemeFontStack(theme);
    const fallbackFontWeight = resolveThemeFontWeight(theme, 700);
    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);
    const finalLine = lines.at(-1);
    // 片尾卡出來以後不再在字幕裡重複最後一句。
    const creditsRecentCompletedLine = recentCompletedLine === finalLine ? null : recentCompletedLine;

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
        >
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                <div ref={hostRef} className="absolute inset-0 z-10" aria-hidden="true" />
                {runtimeFailed && (
                    <div
                        className="absolute inset-0 flex items-center justify-center px-10 text-center transition-opacity duration-300"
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

            <VisualizerSubtitleOverlay
                showText={showText}
                activeLine={activeLine}
                recentCompletedLine={creditsRecentCompletedLine}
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

export default VisualizerHanabi;
