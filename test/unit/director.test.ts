import { describe, expect, it } from 'vitest';
import { planSong, parsePlan, packs, sectionAt } from '../../src/components/visualizer/director/plan';

const song = { songId: 'sample', seed: 8, durationMs: 90000, lines: [10000, 20000, 30000, 40000, 60000, 65000], beats: [9000, 38000], choruses: [[30000, 47000] as const] };

describe('Director timeline', () => {
    it('uses supplied boundaries and never depends on the previous frame', () => {
        const plan = planSong(song);
        expect(plan).toEqual(planSong(song));
        expect(sectionAt(plan, 30000).role).toBe('chorus');
        expect(sectionAt(plan, 47000).role).not.toBe('chorus');
        expect(sectionAt(plan, -1).role).toBe('intro');
        expect(sectionAt(plan, 91000).endMs).toBe(90000);
        expect(sectionAt(plan, 32000)).toEqual(sectionAt(plan, 30000));
        expect(parsePlan(JSON.stringify(plan), song.songId, song.durationMs)).toEqual(plan);
    });
    it('uses six distinct packs and avoids an adjacent repeat', () => {
        expect(new Set(packs).size).toBeGreaterThanOrEqual(6);
        for (const pack of packs) {
            const plan = planSong({ ...song, pack });
            expect(new Set(plan.sections.map(s => s.layout)).size).toBeGreaterThanOrEqual(4);
            expect(planSong({ ...song, seed: packs.indexOf(pack), previous: pack }).stylePack).not.toBe(pack);
        }
    });
    it('has a complete timeline without words or beats and refuses malformed imports', () => {
        const plan = planSong({ songId: 'test', seed: 1, durationMs: 80000 });
        expect(plan.sections[0].startMs).toBe(0);
        expect(plan.sections.at(-1)?.endMs).toBe(80000);
        for (const data of ['{}', '!', JSON.stringify({ ...plan, sections: [] }), JSON.stringify({ ...plan, stylePack: 'bad' }),
            JSON.stringify({ ...plan, sections: plan.sections.slice(1) }), JSON.stringify({ ...plan, songId: 'other' })]) {
            expect(parsePlan(data, 'test', 80000)).toBeNull();
        }
    });
});
