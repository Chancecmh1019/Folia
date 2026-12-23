export const packs = ['Orbit', 'Fold', 'Tide', 'Halo', 'Prism', 'Ribbon'] as const;
type Pack = typeof packs[number];
const layouts = ['interlinear', 'echo', 'split', 'vertical', 'reveal'] as const;
const roles = ['intro', 'verse', 'chorus', 'bridge', 'interlude', 'outro'] as const;
type Section = {
    startMs: number;
    endMs: number;
    role: typeof roles[number];
    layout: typeof layouts[number];
    camera: 'near' | 'wide';
    transition: 'drift' | 'rise';
    paletteRole: 'accent' | 'primary';
};
export interface SongPlan {
    songId: string;
    seed: number;
    stylePack: Pack;
    sections: Section[];
}
interface Input {
    songId: string;
    seed: number;
    durationMs: number;
    pack?: Pack;
    previous?: Pack;
    lines?: readonly number[];
    beats?: readonly number[];
    choruses?: readonly (readonly [number, number])[];
}

export function planSong({ songId, seed, durationMs, pack, previous, lines = [], beats = [], choruses = [] }: Input): SongPlan {
    const duration = Math.max(1, Math.round(durationMs) || 1);
    const index = (seed >>> 0) % packs.length;
    const stylePack = pack ?? (packs[index] === previous ? packs[(index + 1) % packs.length] : packs[index]);
    const points = new Set([0, duration]);
    const marks = beats.length ? beats : lines;
    for (let t = 16000; t < duration - 2500; t += 16000) {
        const nearest = marks.reduce((best, x) => Math.abs(t - x) < Math.abs(t - best) ? x : best, t + 1800);
        const cut = nearest === t + 1800 ? t : nearest;
        if (choruses.some(([start, end]) => cut >= start - 2500 && cut <= end + 2500)) continue;
        points.add(cut);
    }
    if (lines.length && lines[0] > 1500) points.add(lines[0]);
    for (const [start, end] of choruses) {
        points.add(start);
        points.add(end);
    }
    const cuts = [...points].filter(x => x >= 0 && x <= duration).sort((a, b) => a - b);
    const sections = cuts.slice(0, -1).map((startMs, i): Section => {
        const endMs = cuts[i + 1];
        const chorus = choruses.some(([a, b]) => a <= startMs && startMs < b);
        const role = chorus ? 'chorus' : !i ? 'intro' : endMs === duration ? 'outro'
            : lines.length && !lines.some(x => x >= startMs && x < endMs) ? 'interlude'
                : i % 4 === 3 ? 'bridge' : 'verse';
        return {
            startMs, endMs, role,
            layout: layouts[((seed >>> 0) + i + packs.indexOf(stylePack)) % layouts.length],
            camera: chorus || i % 2 ? 'near' : 'wide',
            transition: i % 2 ? 'rise' : 'drift',
            paletteRole: chorus || i % 3 === 0 ? 'accent' : 'primary',
        };
    });
    return { songId, seed, stylePack, sections };
}

export function sectionAt(plan: SongPlan, ms: number): Section {
    return plan.sections.find(s => s.endMs > ms) ?? plan.sections[plan.sections.length - 1];
}

export function parsePlan(raw: string, songId: string, durationMs: number): SongPlan | null {
    if (raw.length > 256000) return null;
    try {
        const plan = JSON.parse(raw) as SongPlan;
        if (plan.songId !== songId || !Number.isSafeInteger(plan.seed) || !packs.includes(plan.stylePack)
            || !Array.isArray(plan.sections) || !plan.sections.length || plan.sections.length > 2000) return null;
        let end = 0;
        for (const s of plan.sections) {
            if (s.startMs !== end || !Number.isFinite(s.endMs) || s.endMs <= end || !roles.includes(s.role)
                || !layouts.includes(s.layout) || !['wide', 'near'].includes(s.camera)
                || !['rise', 'drift'].includes(s.transition) || !['primary', 'accent'].includes(s.paletteRole)) return null;
            end = s.endMs;
        }
        return end === durationMs ? plan : null;
    } catch {
        return null;
    }
}
