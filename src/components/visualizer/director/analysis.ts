import type { Line, LyricData } from '../../../types';

export type Role = 'intro' | 'verse' | 'chorus' | 'bridge' | 'interlude' | 'outro';
export interface Section { startMs: number; endMs: number; role: Role }

export function analyse(lines: Line[], durationMs: number, beatsMs: number[], ranges: LyricData['sourceChorusRanges']) {
    const real = beatsMs.filter(t => Number.isFinite(t) && t >= 0 && t < durationMs);
    const beats = real.length > 8 ? real : Array.from({ length: Math.ceil(durationMs / 500) }, (_, i) => i * 500);
    const rows = lines.map(line => ({
        startMs: line.startTime * 1000, endMs: line.endTime * 1000,
        original: line.fullText, translation: line.translation,
        words: line.wordTimingEstimated ? [] : line.words.map(w => ({
            text: w.text, startMs: w.startTime * 1000, endMs: w.endTime * 1000,
        })),
    }));
    const sections: Section[] = [];
    function add(end: number, role: Role) {
        const last = sections.at(-1);
        const startMs = last?.endMs ?? 0;
        const endMs = Math.min(durationMs, end);
        if (endMs <= startMs) return;
        if (last && last.role === role) last.endMs = endMs;
        else sections.push({ startMs, endMs, role });
    }
    lines.forEach((line, i) => {
        const { startMs, endMs } = rows[i];
        const next = rows[i + 1]?.startMs ?? durationMs;
        if (!i) add(startMs, 'intro');
        const part = line.songPart?.toLowerCase().trim();
        const source = ranges?.some(r => r.startTime < line.endTime && r.endTime > line.startTime);
        const role = part === 'verse' || part === 'bridge' || part === 'intro' || part === 'outro' || part === 'interlude'
            ? part : part === 'chorus' || source || line.isChorus ? 'chorus' : 'verse';
        add(Math.min(endMs, next), role);
        if (next > endMs) add(next, i === rows.length - 1 ? 'outro' : next - endMs > 6000 ? 'interlude' : role);
    });
    add(durationMs, rows.length ? 'outro' : 'interlude');
    // Merge short fragments before cutting on bars. Avoid a one-beat shot.
    for (let i = sections.length - 1; i >= 0 && sections.length > 1; i--) {
        const s = sections[i];
        if (s.endMs - s.startMs >= 1200) continue;
        if (i) sections[i - 1].endMs = s.endMs;
        else sections[1].startMs = 0;
        sections.splice(i, 1);
    }
    return { lines: rows, sections, beats };
}
export type Analysis = ReturnType<typeof analyse>;
