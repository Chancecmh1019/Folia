import type { VisualizerSharedProps } from '../definition';
import { packs, sectionAt, type SongPlan } from './plan';

type Pen = CanvasRenderingContext2D;
const tau = Math.PI * 2;

function wrap(ctx: Pen, text: string, width: number) {
    const lines: string[] = [];
    let line = '';
    for (const part of Array.from(text)) {
        if (line && ctx.measureText(line + part).width > width && !/^[、。，！？）」』]/u.test(part) && !/[（「『]$/u.test(line)) {
            lines.push(line);
            line = '';
        }
        line += part;
    }
    if (line) lines.push(line);
    return lines;
}

export function draw(ctx: Pen, props: VisualizerSharedProps, plan: SongPlan, time: number, calm: boolean, coarse: boolean) {
    const { width: w, height: h } = ctx.canvas;
    const unit = Math.min(w, h);
    const section = sectionAt(plan, time * 1000);
    const theme = props.theme;
    const ink = section.paletteRole === 'accent' ? theme.accentColor : theme.primaryColor;
    const style = packs.indexOf(plan.stylePack);
    const phase = calm ? 0 : time * 0.19;
    const depth = section.camera === 'near' ? 1.12 : 0.92;
    const shade = ctx.createRadialGradient(w * 0.38, h * 0.35, 0, w / 2, h / 2, Math.max(w, h) * 0.8);
    shade.addColorStop(0, theme.backgroundColor);
    shade.addColorStop(1, '#080915');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 7, 22, .62)';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.sin(phase * 0.5 + style) * 0.22);
    ctx.lineWidth = Math.max(1, unit / 900);
    for (let j = 0; j < 24; j += coarse ? 2 : 1) {
        const r = j / 24;
        const a = phase + r * 1.8 + plan.seed % 17;
        ctx.strokeStyle = j % 6 ? ink : '#fff';
        ctx.globalAlpha = 0.10 + r * 0.22;
        ctx.beginPath();
        for (let k = 0; k <= 160; k += coarse ? 2 : 1) {
            const t = k / 160 * tau;
            const u = k / 80 - 1;
            let x = Math.cos(t) * (0.59 + r * 0.21);
            let y = Math.sin(t) * 0.54;
            let z = y * Math.sin(a);
            if (style === 0) y *= Math.cos(a);
            if (style === 1) { x = (r - 0.5) * 1.3 + Math.sin(t + a) * 0.18; y = u; z = Math.cos(t + a) * 0.32; }
            if (style === 2) { x = u * w / h; y = 0.18 * Math.sin(t * 2 + a) + r * 0.3 + 0.18; }
            if (style === 3) { x *= 0.7; y *= 0.82 + r * 0.38; z = Math.sin(3 * t + a) * 0.2; }
            if (style === 4) { x = Math.cos(t) ** 3 * 0.8; y = Math.sin(t) ** 3 * (0.55 + r * 0.3); z = Math.cos(a + t) * 0.48; }
            if (style === 5) { x = Math.sin(t) * 0.85; y = Math.sin(2 * t + a) * 0.38; z = Math.cos(t) * 0.36; }
            const perspective = unit * depth / (1.5 - z);
            ctx.lineTo(x * perspective, y * perspective);
        }
        ctx.stroke();
    }
    ctx.restore();
    if (props.showText === false) return;
    let index = props.lines.length - 1;
    while (index >= 0 && props.lines[index].startTime > time) index--;
    const line = props.lines[index];
    const active = line && time <= line.endTime + 0.4 ? line : null;
    const title = active?.fullText || props.songTitle || '';
    const translation = active ? (props.hideTranslationSubtitle || props.showSubtitleTranslation === false ? '' : active.translation || '') : props.songArtist || '';
    const reading = active?.romanization || '';
    const progress = active ? Math.min(1, Math.max(0, (time - active.startTime) / Math.max(0.1, active.endTime - active.startTime))) : 1;
    const split = translation && w > h * 1.25 && section.layout === 'split';
    const vertical = section.layout === 'vertical' && w >= h && Array.from(title).length <= 12 && /[ぁ-ヿ一-龯]/u.test(title);
    const width = w * (split ? 0.39 : 0.83);
    const font = Math.max(10, Math.min(unit * 0.078 * (props.lyricsFontScale || 1), h * 0.12));
    const family = theme.fontFamily || 'sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = unit * 0.012;
    ctx.font = '600 ' + font + 'px ' + family;
    const primary = vertical ? Array.from(title) : wrap(ctx, title, width);
    const small = font * (section.layout === 'echo' ? 0.62 : 0.49);
    ctx.font = '400 ' + small + 'px ' + family;
    const secondary = wrap(ctx, translation, width);
    const top = primary.length * font * 1.24 + (reading ? small * 1.5 : 0);
    const bottom = secondary.length * small * 1.42;
    const block = split ? Math.max(top, bottom) : top + bottom;
    const scale = Math.min(1, h * 0.70 / Math.max(1, block));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    const x = split ? -w * 0.225 : 0;
    let y = -(split ? top : block) / 2;
    ctx.fillStyle = '#e2e8f0';
    if (reading) {
        ctx.fillText(reading, x, y + small / 2, width);
        y += small * 1.5;
    }
    ctx.font = '600 ' + font + 'px ' + family;
    ctx.fillStyle = '#fff';
    for (const row of primary) {
        ctx.fillText(row, x, y + font * 0.6, width);
        y += font * 1.24;
    }
    if (split) y = -bottom / 2;
    ctx.font = '400 ' + small + 'px ' + family;
    ctx.fillStyle = '#ecf4ff';
    for (const row of secondary) {
        ctx.globalAlpha = calm ? 1 : 0.62 + progress * 0.38;
        ctx.fillText(row, -x, y + small * 0.65, width);
        y += small * 1.42;
    }
    if (!calm && active && section.layout === 'reveal') {
        ctx.fillStyle = ink;
        ctx.fillRect(-width * 0.16, y + small * 0.4, width * 0.32 * progress, Math.max(1, unit / 400));
    }
    ctx.restore();
    ctx.shadowBlur = 0;
}
