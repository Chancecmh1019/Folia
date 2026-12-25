import type { Analysis, Section } from './analysis';

export const templates = ['quiet', 'split', 'vertical', 'slam', 'stack'] as const;
export interface Shot extends Section { template: typeof templates[number]; seed: number }
export function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function planShots(data: Analysis, seed: number) {
    const random = rng(seed);
    const shots: Shot[] = [];
    let bag: Shot['template'][] = [];
    for (const s of data.sections) {
        const beats = data.beats.filter(b => b > s.startMs && b < s.endMs);
        const per = s.role === 'chorus' ? 4 : 8;
        const cuts = [s.startMs];
        for (let i = per - 1; i < beats.length; i += per) {
            if (s.endMs - beats[i] >= 1200 && beats[i] - cuts[cuts.length - 1] >= 1200) cuts.push(beats[i]);
        }
        cuts.push(s.endMs);
        cuts.slice(1).forEach((endMs, i) => {
            if (!bag.length) bag = [...templates];
            const pool = bag.filter(name => name !== shots.at(-1)?.template);
            const template = pool[Math.floor(random() * pool.length)];
            bag.splice(bag.indexOf(template), 1);
            shots.push({ startMs: cuts[i], endMs, role: s.role, template, seed: Math.floor(random() * 4294967296) });
        });
    }
    return shots;
}

export const ease = (v: number) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3;
export function camera(shot: Shot, ms: number, beats: number[]) {
    const p = Math.max(0, Math.min(1, (ms - shot.startMs) / (shot.endMs - shot.startMs)));
    let low = 0;
    let high = beats.length;
    while (low < high) {
        const i = (low + high) >>> 1;
        if (beats[i] <= ms) low = i + 1;
        else high = i;
    }
    const kick = low ? Math.exp(-(ms - beats[low - 1]) / 145) : 0;
    const dir = shot.seed % 2 ? 1 : -1;
    return { p, kick, x: dir * (p - 0.5) * 0.12, y: Math.sin(ms / 920 + dir) * 0.016,
        zoom: 1.03 + 0.1 * ease(p) + (shot.role === 'chorus' ? 0.04 : 0.012) * kick, roll: dir * 0.045 * (p - 0.5) };
}
