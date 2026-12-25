import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixi/pixiRuntimeHost';
import { createDirector, type Song } from './runtime';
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
    const hostRef = useRef<HTMLDivElement>(null);
    const [failed, setFailed] = useState(false);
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
            choruses: lines.filter(line => line.songPart?.toLowerCase() === 'chorus' || line.isChorus)
                .map(line => [line.startTime * 1000, line.endTime * 1000] as const),
        });
    }, [songId, durationMs, seed, variation, choice, custom, lines, locked]);
    useEffect(() => {
        setChoice({ songId, stylePack: plan.stylePack });
    }, [songId, plan.stylePack]);
    const latest = useRef(props);
    latest.current = props;
    const song = useMemo<Song>(() => ({
        plan, lines, durationMs, ranges: props.sourceChorusRanges,
        title: props.songTitle || '', preview: !!props.isPreviewMode,
    }), [plan, lines, durationMs, props.sourceChorusRanges, props.songTitle, props.isPreviewMode]);
    const runtime = useVisualizerPixiHost<Awaited<ReturnType<typeof createDirector>>, Song>({
        hostRef, label: 'Director', song, rebuildKey: [currentTime],
        create: (host, initial, signal) => createDirector(host, initial, signal, () => latest.current),
        swap: (scene, next) => scene.swap(next),
        destroy: scene => scene.destroy(),
        onFailedChange: setFailed,
    });
    useEffect(() => { runtime.current?.paint(); }, [runtime, props.showText, props.showSubtitleTranslation,
        props.hideTranslationSubtitle, props.staticMode, props.lyricsFontScale]);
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
        <div ref={hostRef} className="block h-full w-full" onClick={seek} role="button" tabIndex={0}
            aria-label={t('ui.director.seek')} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); seek(); }
            }} />
        {failed && <div role="status" className="absolute inset-0 grid place-items-center">{lines[props.currentLineIndex]?.fullText || props.songTitle}</div>}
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
                    <button onClick={() => runtime.current?.poster(blob => { if (blob) download('Folia.png', blob); })}>{t('ui.director.poster')}</button>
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
