import type { VisualizerSharedProps } from '../definition';
import { loadPixi } from '../pixi/loadPixi';
import { makePixiContext } from '../pixi/pixiWebGLContext';
import { getBeatFxEvents, isBeatEffectPlaying } from '../../../services/beatFx/beatFxLive';
import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import { analyse } from './analysis';
import { planShots } from './core';
import type { SongPlan } from './plan';
import { themes } from './themes';
import { makeScene } from './scene';

export interface Song {
    plan: SongPlan;
    lines: VisualizerSharedProps['lines'];
    ranges: VisualizerSharedProps['sourceChorusRanges'];
    title: string;
    durationMs: number;
    preview: boolean;
}

export async function createDirector(host: HTMLDivElement, initial: Song, signal: AbortSignal, read: () => VisualizerSharedProps) {
    const pixi = await loadPixi();
    const options = { backgroundAlpha: 1, antialias: true, powerPreference: 'high-performance' } as const;
    const context = await makePixiContext(pixi, options, signal);
    const app = new pixi.Application();
    await app.init({ width: host.clientWidth || 1280, height: host.clientHeight || 720,
        ...options, ...context, autoStart: false, sharedTicker: false, preference: 'webgl',
        resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true });
    if (signal.aborted) {
        app.destroy(true, { children: true });
        throw new DOMException('Cancelled', 'AbortError');
    }
    host.appendChild(app.canvas);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scene: ReturnType<typeof makeScene> | undefined;
    let active = '';
    let song = initial;
    let installed = false;
    let boundary = Infinity;
    let pending: number[] | undefined;
    function timeline(beats: number[]) {
        const data = analyse(song.lines, song.durationMs, beats, song.ranges);
        const shots = planShots(data, song.plan.seed);
        return { data, shots };
    }
    let schedule = timeline([]);
    function paint() {
        if (document.hidden || signal.aborted) return;
        const props = read();
        const ms = Math.max(0, props.currentTime.get() * 1000);
        if (!installed && !pending && !song.preview && isBeatEffectPlaying(BEAT_EFFECT_IDS.directorCuts)) {
            const events = getBeatFxEvents();
            if (events.length > 8) {
                pending = events.map(e => Math.round(e.t * 1000));
                boundary = !active ? 0 : schedule.shots.find(s => s.endMs > ms)?.endMs ?? Infinity;
            }
        }
        if (pending && ms >= boundary) {
            schedule = timeline(pending);
            installed = true;
            pending = undefined;
            active = '';
        }
        const { data, shots } = schedule;
        const shot = shots.find(s => s.endMs > ms) ?? shots.at(-1);
        if (!shot) return;
        const index = data.lines.findIndex(l => l.startMs <= ms && ms < l.endMs);
        const calm = reduced.matches || !!props.staticMode;
        const translation = !props.hideTranslationSubtitle && props.showSubtitleTranslation !== false;
        const key = [shot.startMs, index, calm, translation, props.showText, props.lyricsFontScale].join(':');
        if (!scene || key !== active) {
            scene?.destroy();
            scene = makeScene(pixi, data, shot, index, app.screen.width, app.screen.height, song.title,
                themes[song.plan.stylePack], calm, props.showText !== false, translation, props.lyricsFontScale || 1);
            app.stage.addChild(scene.root);
            active = key;
        }
        scene.update(ms, props.audioPower.get(), props.audioBands.bass.get());
        app.render();
    }
    const resize = () => {
        if (!host.clientWidth || !host.clientHeight) return;
        app.renderer.resize(host.clientWidth, host.clientHeight);
        active = '';
        paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const unsubscribe = read().currentTime.on('change', paint);
    document.addEventListener('visibilitychange', paint);
    reduced.addEventListener('change', paint);
    paint();
    return {
        swap(next: Song) {
            song = next;
            schedule = timeline([]);
            installed = false;
            pending = undefined;
            active = '';
            paint();
        },
        paint,
        poster(callback: BlobCallback) {
            paint();
            app.canvas.toBlob(callback);
        },
        destroy() {
            unsubscribe();
            observer.disconnect();
            document.removeEventListener('visibilitychange', paint);
            reduced.removeEventListener('change', paint);
            scene?.destroy();
            app.destroy(true, { children: true });
        },
    };
}
