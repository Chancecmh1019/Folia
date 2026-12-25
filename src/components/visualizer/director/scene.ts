import type { Container, Text } from 'pixi.js';
import type { Analysis } from './analysis';
import { camera, ease, rng, type Shot } from './core';
import type { loadPixi } from '../pixi/loadPixi';
import { quiet } from './templates/quiet';
import { split } from './templates/split';
import { vertical } from './templates/vertical';
import { slam } from './templates/slam';
import { stack } from './templates/stack';

type Pixi = Awaited<ReturnType<typeof loadPixi>>;
const compositions = { quiet, split, vertical, slam, stack };

export function makeScene(pixi: Pixi, data: Analysis, shot: Shot, lineIndex: number, width: number, height: number,
    track: string, colors: readonly number[], calm: boolean, showText: boolean, translated: boolean, fontScale: number) {
    const root = new pixi.Container();
    const line = data.lines[lineIndex];
    const W = 1600;
    const H = W * height / width;
    const k = Math.min(H / 900, 1);
    root.scale.set(width / W);
    const [paper, ink, accent, secondary] = colors;
    const random = rng(shot.seed);
    const mode = shot.template;
    const layout = compositions[mode];
    const portrait = H > 1300;
    const text = showText ? line?.original || (lineIndex < 0 ? track : '') : '';
    const translation = showText && translated ? line?.translation ?? '' : '';
    const column = !portrait && mode === 'vertical' && /[ぁ-ヿ一-龯]/u.test(text) && Array.from(text).length <= 12;
    const x = portrait ? 800 : column ? 1150 : layout.x;
    const y = H * (portrait ? 0.52 : layout.y);
    const base = new pixi.Graphics().rect(0, 0, W, H).fill(paper);
    root.addChild(base);
    const rear = new pixi.Container();
    const orbit = new pixi.Container();
    const front = new pixi.Container();
    const type = new pixi.Container();
    const dust = new pixi.Container();
    root.addChild(rear, orbit, front, type, dust);
    const ring = new pixi.Graphics();
    orbit.addChild(ring);
    const R = Math.min(H * 0.39, 480);
    for (let n = 0; n < 54; n++) {
        const r = R * (0.22 + n * 0.018);
        ring.ellipse(0, 0, r, r * (0.73 + 0.24 * Math.cos(n * 0.09)))
            .stroke({ color: n % 5 === 0 ? ink : accent, width: 1.5, alpha: 0.14 + n / 130 });
    }
    for (let i = 0; i < 96; i++) {
        const theta = i * Math.PI / 48;
        const radius = R * (1.31 + (i % 8 === 0 ? 0.054 : 0.012));
        ring.moveTo(Math.cos(theta) * R * 1.28, Math.sin(theta) * R * 1.28)
            .lineTo(Math.cos(theta) * radius, Math.sin(theta) * radius).stroke({ width: 2, color: ink, alpha: 0.65 });
    }
    ring.circle(0, 0, R * 0.2).fill(accent).circle(0, 0, R * 0.05).fill(paper);
    const panels = [-1, 1].map(side => {
        const g = new pixi.Graphics();
        if (mode === 'split') {
            g.rect(-175, -H, 350, H * 2).fill({ color: side < 0 ? secondary : accent, alpha: side < 0 ? 0.57 : 0.27 });
            for (let i = -20; i <= 20; i++) g.moveTo(-175, i * 42).lineTo(175, i * 42 - 100).stroke({ width: 2, color: paper, alpha: 0.28 });
        } else {
            g.rect(-3, -H, 6, H * 2).fill({ color: accent, alpha: 0.52 });
        }
        g.rotation = mode === 'split' ? 0.24 : -0.4;
        rear.addChild(g);
        return g;
    });
    const stars = new pixi.Graphics();
    for (let i = 0; i < 140; i++) stars.circle((random() - 0.5) * W * 1.35, (random() - 0.5) * H * 1.5,
        random() * 2.2 + 0.4).fill({ color: ink, alpha: random() * 0.55 + 0.1 });
    dust.addChild(stars);
    const family = mode === 'quiet' || mode === 'vertical' ? 'Georgia, Yu Mincho, serif' : 'Arial, Yu Gothic, sans-serif';
    function label(parent: Container, value: string, size: number, color: number, font = family, bold = true) {
        const obj = new pixi.Text({ text: value, style: {
            fontFamily: font.split(', '), fontWeight: bold ? '900' : '500', fill: color, fontSize: size,
            padding: 8, letterSpacing: font === 'monospace' ? 3 : 0,
        } });
        obj.anchor.set(0.5);
        parent.addChild(obj);
        return obj;
    }
    const border = new pixi.Graphics();
    front.addChild(border);
    border.moveTo(100, H * 0.13).lineTo(1500, H * 0.13).moveTo(100, H * 0.87).lineTo(1500, H * 0.87)
        .stroke({ color: ink, alpha: 0.35, width: 1 });
    const print = (value: string, right: boolean, bottom: boolean) => {
        const l = label(front, value, Math.max(10, 20 * k), ink, 'monospace', false);
        l.anchor.x = right ? 1 : 0;
        l.position.set(right ? 1495 : 105, H * (bottom ? 0.91 : 0.09));
        if (l.width > 640) l.scale.set(640 / l.width);
    };
    print('FOLIA    /    DIRECTION', false, false);
    print(shot.role.toUpperCase() + '    +    ' + String(Math.floor(shot.startMs / 1000)).padStart(2, '0'), true, false);
    print('SOUND   —   IN   MOTION', false, true);
    print(mode.toUpperCase(), true, true);
    const echoes: Text[] = [];
    if (mode === 'stack' && text && text.length <= 18 && !portrait) {
        for (let i = 0; i < 2; i++) {
            const echo = label(rear, text, 180 * k, secondary, family);
            echo.scale.set(Math.min(1, 1340 / echo.width));
            echoes.push(echo);
        }
    }
    const size = Math.max(30, Math.round(layout.size * k * fontScale));
    const timed = !!line?.words.length && line.words.map(w => w.text).join('') === text;
    const units = timed && !column ? line.words.map(w => w.text) : Array.from(text);
    const glyphs = units.map(value => label(type, value, size, 0xffffff));
    const limit = column ? H * 0.58 : portrait ? 1320 : Math.min(x, W - x) * 1.72;
    const total = glyphs.reduce((sum, g) => sum + (column ? size * 1.11 : g.width), 0);
    const fit = Math.min(1, limit / Math.max(1, total), H * 0.27 / size);
    const caption = label(type, translation, Math.round(48 * k + 10), accent, 'Arial, sans-serif', false);
    caption.scale.set(Math.min(1, (column ? 650 : limit) / Math.max(1, caption.width)));
    const ribbon = new pixi.Graphics();
    if (column && translation) ribbon.roundRect(-caption.width / 2 - 26, -caption.height / 2 - 12, caption.width + 52, caption.height + 24, 5).fill(paper);
    type.addChildAt(ribbon, type.getChildIndex(caption));
    const bar = new pixi.Graphics().rect(0, -2, 136, 4).fill(accent);
    type.addChild(bar);
    const start = line?.startMs ?? shot.startMs;
    const positions = glyphs.map((g, i) => {
        const extent = column ? size * 1.11 : g.width;
        const offset = (glyphs.slice(0, i).reduce((sum, v) => sum + (column ? size * 1.11 : v.width), 0) + extent / 2 - total / 2) * fit;
        const word = timed ? column
            ? line.words.find((_, j) => line.words.slice(0, j + 1).map(w => Array.from(w.text).length).reduce((a, b) => a + b, 0) > i)
            : line.words[i] : undefined;
        return { x: x + (column ? 0 : offset), y: y + (column ? offset : 0), word };
    });
    function update(ms: number, power: number, bass: number) {
        const c = camera(shot, ms, data.beats);
        const kick = calm ? 0 : c.kick;
        const travel = calm ? Math.sin(ms / 2100) * 0.05 : c.p - 0.5;
        const scale = calm ? 1 : c.zoom;
        orbit.position.set((portrait ? 800 : layout.orbit) + travel * 180, H * (portrait ? 0.30 : 0.5) + c.y * H);
        orbit.scale.set(scale * (1 + (calm ? 0 : bass * 0.035)));
        orbit.rotation = ms * (calm ? 0.000015 : 0.00022) + shot.seed % 9;
        orbit.alpha = mode === 'slam' || mode === 'stack' ? 0.37 : 0.87;
        dust.position.set(800 - travel * 190, H / 2 + Math.sin(ms / 1700) * 31);
        dust.scale.set(1 + (calm ? 0 : power * 0.04));
        panels.forEach((panel, i) => panel.position.set(800 + (i ? 1 : -1) * (560 + travel * 280), H / 2 + (i ? 1 : -1) * travel * H));
        echoes.forEach((obj, i) => {
            obj.position.set(800 + (i ? 1 : -1) * travel * 230, H * (i ? 0.74 : 0.26));
            obj.alpha = 0.26 + 0.04 * kick;
        });
        const elapsed = ms - start;
        glyphs.forEach((obj, i) => {
            const pos = positions[i];
            const word = pos.word;
            const enter = ease((elapsed - (calm ? 0 : i * Math.min(35, 260 / units.length))) / 300);
            const active = word && ms >= word.startMs && ms < word.endMs;
            const hit = word && active ? Math.exp(-(ms - word.startMs) / 125) : 0;
            const d = calm ? 0 : 1 - enter;
            const amount = calm ? 1 : 1 + layout.depth * d + 0.045 * hit + layout.kick * kick;
            obj.position.set(pos.x + layout.slide * d + travel * 18, pos.y + d * layout.rise * k - hit * (calm ? 0 : 12) * k);
            obj.scale.set(fit * Math.min(1.02, amount), fit * amount);
            obj.alpha = enter * (word && ms < word.startMs ? 0.6 : 1);
            obj.tint = active ? accent : ink;
        });
        const appear = ease((elapsed - 140) / 340);
        caption.position.set((column ? 480 : x) + (calm ? 0 : (1 - appear) * 78), column ? H / 2 : y + size * fit * 0.69 + caption.height * 0.66 + 18);
        ribbon.position.copyFrom(caption.position);
        ribbon.alpha = appear;
        caption.alpha = appear;
        bar.position.set(column ? 412 : x - 68, column ? H * 0.4 : y - size * fit * 0.69 - 26);
        bar.scale.x = ease(elapsed / 450);
        type.rotation = calm ? 0 : c.roll * 0.26;
    }
    return { root, update, destroy: () => root.destroy({ children: true }) };
}
