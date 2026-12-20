import { describe, expect, it, vi } from 'vitest';
import { compileLumiereProgram } from '@/components/visualizer/lumiere/lumiereProgram';
import { buildLumiereSceneShots } from '@/components/visualizer/lumiere/lumiereUnit';
import {
    applyLumiereCamera,
    createLumiereCamera,
    lumiereTypographyOfLine,
    resolveLumiereLeadShot,
} from '@/components/visualizer/lumiere/lumiereUnitLayout';
import { createLyricWindow } from '@/components/visualizer/lumiere/text/lyricWindow';
import { installFakeTextMeasure, syntheticSong } from './lumiereFixtures';
import { fakePixi, fakeSprites } from './lumiereWindowFakes';

// test/unit/visualizer/lumiere/lumiereSeamlessContinuity.test.ts
// 軌跡過渡的連續性：整首歌一個單元時，每個鏡頭邊界（含原來的段落邊界、三種排版之間的切換）前後，
// 行與字在畫面上的位置（歌詞視窗 + 場景運鏡）逐幀（1/60 秒）連續——只有平滑的運動，沒有一幀裡的跳變。
// 判據是「尖峰」：某一幀的位移比前後兩幀的位移都多出多少畫素。平滑運動（含字沿曲線飛、貼著畫框邊停住）
// 相鄰兩幀的位移只差零點幾到一兩畫素；跳變那一幀的位移等於跳的距離（實測 20–130 畫素），前後兩幀都很小。
// 視窗與運鏡按 scene.ts 的同一套函式（lumiereUnitLayout）搭。
vi.mock('@/components/visualizer/lumiere/text/glyphLine', async importOriginal => (
    (await import('./lumiereWindowFakes')).fakeGlyphLineModule(await importOriginal())
));
installFakeTextMeasure();

const WIDTH = 1600;
const HEIGHT = 900;
const DT = 1 / 60;
/** 尖峰上限（畫素）：平滑運動遠低於它，跳變遠高於它。 */
const MAX_SPIKE = 6;

const program = compileLumiereProgram(syntheticSong(3), 'jump', {}, { seamless: true });
const unit = program.paragraphs[0]!;
const shots = buildLumiereSceneShots(unit);
const lead = resolveLumiereLeadShot(shots).profile;
const aspect = WIDTH / HEIGHT;
const window = createLyricWindow(fakePixi, {
    width: WIDTH,
    height: HEIGHT,
    lines: unit.lines,
    font: 'x',
    weight: 500,
    resolution: 1,
    region: { cx: lead.region.cx * aspect, cy: lead.region.cy, w: lead.region.w * aspect, h: lead.region.h },
    heroPx: lead.heroSize * HEIGHT,
    neighbors: 2,
    typography: lead.typography,
    typographyOf: lumiereTypographyOfLine(shots),
    decay: lead.decay,
    seed: `${program.seed}:${unit.id}`,
    sprites: fakeSprites,
});
const camera = createLumiereCamera({
    width: WIDTH,
    height: HEIGHT,
    camera: lead.camera,
    startTime: unit.startTime,
    endTime: unit.endTime,
    sections: unit.sections,
});
/** 每個鏡頭邊界前 1.5 秒到後 2.5 秒（覆蓋邊界處換行的整個滑動與字的飛行）。 */
const boundaries = unit.shots.slice(1).map(shot => shot.startTime);

type Sample = (time: number) => { x: number; y: number } | null;

/** 在所有鏡頭邊界附近逐幀取樣，返回尖峰最大的那一處（某一幀的位移減去前後兩幀位移中較大的那個）。 */
const worstSpike = (sample: Sample) => {
    let worst = { spike: 0, time: 0 };
    for (const boundary of boundaries) {
        const steps = Math.round(4 / DT);
        const points = Array.from({ length: steps + 1 }, (_, k) => sample(boundary - 1.5 + k * DT));
        const step = (k: number) => {
            const [a, b] = [points[k - 1], points[k]];
            return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : null;
        };
        for (let k = 2; k < steps; k += 1) {
            const [before, here, after] = [step(k - 1), step(k), step(k + 1)];
            if (before === null || here === null || after === null) continue;
            const spike = here - Math.max(before, after);
            if (spike > worst.spike) worst = { spike, time: boundary - 1.5 + k * DT };
        }
    }
    return worst;
};

/** 看得見的時候（透明度 > 0.05）才算。 */
const visible = (lineIndex: number, time: number) => window.lineAnchor(lineIndex, time).alpha > 0.05;

describe('轨迹过渡：镜头边界前后逐帧连续', () => {
    it('节目里有三种排版之间的切换，并且确实跨过原来的段落边界', () => {
        const kinds = new Set(shots.map(shot => shot.profile.typography));
        expect(kinds).toEqual(new Set(['horizontal', 'vertical', 'crossed']));
        expect(unit.sections!.length).toBeGreaterThan(3);
        expect(boundaries.length).toBeGreaterThan(unit.sections!.length);
    });

    it('运镜连续（段落边界处往返推拉不跳）', () => {
        const corners = [[0, 0], [WIDTH, HEIGHT], [WIDTH * 0.3, HEIGHT * 0.7]] as const;
        corners.forEach(([x, y]) => {
            const { spike } = worstSpike(time => applyLumiereCamera(camera(time), x, y));
            expect(spike).toBeLessThan(0.5);
        });
    });

    it('每一行（整行的位置，含运镜）连续', () => {
        unit.lines.forEach((_, lineIndex) => {
            const { spike, time } = worstSpike(t => {
                if (!visible(lineIndex, t)) return null;
                const anchor = window.lineAnchor(lineIndex, t);
                return applyLumiereCamera(camera(t), anchor.x, anchor.y);
            });
            expect(spike, `line ${lineIndex} at ${time.toFixed(3)}s`).toBeLessThan(MAX_SPIKE);
        });
    }, 60_000);

    // 字：兩次換行的滑動重疊（行很短，約 2 秒以內）時，新一次換位從字此刻在上一條曲線上的位置起飛
    // （lyricWindow 依次疊上還在進行的換位），不會跳回起點、縮放與轉角也不跳。
    it('每个字（含运镜）连续', () => {
        unit.lines.forEach((_, lineIndex) => {
            window.glyphTimes(lineIndex).forEach(({ glyphIndex }) => {
                const { spike, time } = worstSpike(t => {
                    if (!visible(lineIndex, t)) return null;
                    const anchor = window.glyphAnchor(lineIndex, glyphIndex, t);
                    return applyLumiereCamera(camera(t), anchor.x, anchor.y);
                });
                expect(spike, `line ${lineIndex} glyph ${glyphIndex} at ${time.toFixed(3)}s`).toBeLessThan(MAX_SPIKE);
            });
        });
    }, 120_000);
});
