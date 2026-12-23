import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VisualizerSharedProps } from '../definition';
import { draw } from './frame';
import { packs, parsePlan, planSong, type SongPlan } from './plan';

function download(filename: string, data: Blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export default function Director(props: VisualizerSharedProps) {
    const { t } = useTranslation();
    const canvas = useRef<HTMLCanvasElement>(null);
    const file = useRef<HTMLInputElement>(null);
    const [variation, setVariation] = useState(0);
    const [immersive, setImmersive] = useState(false);
    const [locked, setLocked] = useState<SongPlan['stylePack']>();
    const [custom, setCustom] = useState<SongPlan>();
    const [invalid, setInvalid] = useState(false);
    const [choice, setChoice] = useState<Pick<SongPlan, 'songId' | 'stylePack'>>();
    const seed = Array.from(String(props.seed ?? props.songTitle ?? 'Director')).reduce(
        (hash, c) => Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261,
    );
    const songId = seed.toString(36);
    const { lines, currentTime } = props;
    const durationMs = Math.round((props.duration || lines.at(-1)?.endTime || 180) * 1000);
    const plan = useMemo(() => {
        if (custom?.songId === songId && custom.sections.at(-1)?.endMs === durationMs) return custom;
        return planSong({
            songId, seed: seed + variation, durationMs,
            pack: locked ?? (choice?.songId === songId ? choice.stylePack : undefined),
            previous: choice?.songId !== songId ? choice?.stylePack : undefined,
            lines: lines.map(line => Math.round(line.startTime * 1000)),
            choruses: lines.filter(line => line.songPart?.toLowerCase() === 'chorus')
                .map(line => [line.startTime * 1000, line.endTime * 1000] as const),
        });
    }, [songId, durationMs, seed, variation, choice, custom, lines, locked]);
    useEffect(() => {
        setChoice({ songId, stylePack: plan.stylePack });
    }, [songId, plan.stylePack]);
    const latest = useRef(props);
    useEffect(() => { latest.current = props; });
    useEffect(() => {
        const surface = canvas.current;
        const ctx = surface?.getContext('2d');
        if (!surface || !ctx) return;
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let slow = 0;
        let last = -1;
        function paint() {
            if (!ctx || !surface || document.hidden) return;
            const time = currentTime.get();
            const calm = motion.matches || !!latest.current.staticMode;
            if (last >= 0 && Math.abs(time - last) < (calm ? 0.1 : slow > 6 ? 0.032 : 0.015)) return;
            last = time;
            const start = performance.now();
            draw(ctx, latest.current, plan, time, calm, slow > 6);
            if (performance.now() - start > 14) slow++;
        }
        function resize() {
            if (!surface) return;
            const ratio = Math.min(window.devicePixelRatio || 1, 2560 / Math.max(1, surface.clientWidth));
            surface.width = Math.max(1, Math.round(surface.clientWidth * ratio));
            surface.height = Math.max(1, Math.round(surface.clientHeight * ratio));
            last = -1;
            paint();
        }
        const observer = new ResizeObserver(resize);
        observer.observe(surface);
        resize();
        const stop = currentTime.on('change', paint);
        document.addEventListener('visibilitychange', resize);
        motion.addEventListener('change', resize);
        return () => {
            stop();
            observer.disconnect();
            document.removeEventListener('visibilitychange', resize);
            motion.removeEventListener('change', resize);
        };
    }, [plan, currentTime, props.theme, props.showText, props.hideTranslationSubtitle, props.showSubtitleTranslation, props.staticMode, props.lyricsFontScale]);
    const select = (stylePack: SongPlan['stylePack']) => {
        setCustom(undefined);
        setChoice({ songId, stylePack });
        if (locked) setLocked(stylePack);
    };
    const seek = () => {
        const line = lines[props.currentLineIndex];
        if (line) props.onLyricLineSeek?.(line.startTime);
    };
    return <div className="absolute inset-0 overflow-hidden" onKeyDown={e => {
        if (e.key === 'Escape') setImmersive(false);
    }}>
        <canvas ref={canvas} className="block h-full w-full" onClick={seek} role="button" tabIndex={0}
            aria-label={t('ui.director.seek')} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); seek(); }
            }} />
        {!props.isPreviewMode && !props.isPlayerChromeHidden && <div className="absolute inset-x-0 top-[8%] flex flex-wrap items-center justify-center gap-3 text-xs text-white">
            <div className="flex max-w-[92%] flex-wrap items-center justify-center gap-3 rounded-2xl bg-black/50 px-4 py-2">
                {!immersive && <>
                    <select className="bg-black/70" aria-label={t('ui.visualizerDirector')} value={plan.stylePack}
                        onChange={e => select(packs[e.currentTarget.selectedIndex])}>
                        {packs.map(pack => <option key={pack}>{pack}</option>)}
                    </select>
                    <button onClick={() => {
                        select(locked ?? packs[(packs.indexOf(plan.stylePack) + 1) % packs.length]);
                        setVariation(n => n + 1);
                    }}>{t('ui.director.another')}</button>
                    <button aria-pressed={!!locked} className={locked ? 'underline' : ''} onClick={() => setLocked(locked ? undefined : plan.stylePack)}>{t('ui.director.lock')}</button>
                    <button onClick={() => canvas.current?.toBlob(blob => { if (blob) download('Folia.png', blob); })}>{t('ui.director.poster')}</button>
                    <button onClick={() => download('Folia.json', new Blob([JSON.stringify(plan)], { type: 'application/json' }))}>{t('ui.director.save')}</button>
                    <button onClick={() => file.current?.click()}>{t('ui.director.load')}</button>
                    <input hidden ref={file} type="file" accept=".json" onChange={async event => {
                        const selected = event.target.files?.[0];
                        event.target.value = '';
                        if (!selected) return;
                        const imported = selected.size > 256000 ? null : parsePlan(await selected.text().catch(() => ''), songId, durationMs);
                        setInvalid(!imported);
                        if (imported) { select(imported.stylePack); setCustom(imported); }
                    }} />
                    {invalid && <span role="alert">{t('ui.director.invalid')}</span>}
                </>}
                <button aria-pressed={immersive} onClick={() => setImmersive(value => !value)}>{t('ui.director.immersive')}</button>
            </div>
        </div>}
    </div>;
}
