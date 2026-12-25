import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/components/visualizer/director/analysis';
import { camera, planShots } from '../../src/components/visualizer/director/core';

describe('Director motion', () => {
    it('makes the same continuous, varied shot timeline on a cold seek', () => {
        const analysis = analyse([], 30000, [], []);
        const shots = planShots(analysis, 19);
        expect(shots).toEqual(planShots(analysis, 19));
        expect(shots[0].startMs).toBe(0);
        expect(shots.at(-1)?.endMs).toBe(30000);
        for (const [i, shot] of shots.entries()) {
            expect(shot.endMs - shot.startMs).toBeGreaterThanOrEqual(1200);
            if (i) {
                expect(shots[i - 1].endMs).toBe(shot.startMs);
                expect(shots[i - 1].template).not.toBe(shot.template);
            }
            expect(camera(shot, shot.startMs, analysis.beats)).not.toEqual(camera(shot, shot.startMs + 500, analysis.beats));
        }
    });
    it('honors source ranges, real beat times, gaps and word provenance', () => {
        const words = [{ text: 'one', startTime: 1, endTime: 2 }];
        const line = { startTime: 1, endTime: 4, words, fullText: 'one' };
        const data = analyse([line, { ...line, wordTimingEstimated: true, startTime: 13, endTime: 17 }],
            20000, Array.from({ length: 40 }, (_, i) => 250 + 500 * i), [{ startTime: 13, endTime: 17 }]);
        expect(data.lines[0].words[0].startMs).toBe(1000);
        expect(data.lines[1].words).toEqual([]);
        expect(data.sections.map(s => s.role)).toContain('chorus');
        expect(data.sections.map(s => s.role)).toContain('interlude');
        expect(planShots(data, 2).some(s => s.startMs % 500 === 250)).toBe(true);
    });
});
