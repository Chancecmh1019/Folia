// Copyright (c) 2026 chthollyphile
import type { Container, Texture, TilingSprite } from 'pixi.js';
import { createRng } from '../hanabiRandom';
import type { PixiModule } from '../types';
import type { CollageTextureCache } from './collagePainters';
import { CANDY } from './collagePlan';

// src/components/visualizer/hanabi/collage/unitCollage.ts
// 整個場景單元一份的拼貼層（螢幕座標，不放進上升的世界裡）：
//   - back：滿屏的網點底紋，按世界上升量的 0.35 倍視差往下流——畫面空著的地方也看得出一直在往上走；
//   - front：畫面左緣一條豎著的電影膠片（齒孔 + 一格格粉彩畫面，不帶字），跟著世界的上升一起往下走，像攝影機沿著它往上爬。
// 兩層的位置只由 t 與 rise(t) 決定。

export interface UnitCollageView {
    back: Container;
    front: Container;
    update: (time: number, rise: number) => void;
    destroy: () => void;
}

/** 網點底紋的小格（白點，靠 tint 上色）。 */
const paintDotTile = (scale: number) => {
    const tile = 26;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(tile * scale);
    canvas.height = Math.ceil(tile * scale);
    const context = canvas.getContext('2d')!;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(tile / 4, tile / 4, 1.6, 0, Math.PI * 2);
    context.arc((tile * 3) / 4, (tile * 3) / 4, 1.6, 0, Math.PI * 2);
    context.fill();
    return canvas;
};

export const createUnitCollage = (pixi: PixiModule, options: {
    width: number;
    height: number;
    resolution: number;
    seed: string;
    cache: CollageTextureCache;
    paper: number;
    /** tuning.collage（0..2）。 */
    amount: number;
    startTime: number;
}): UnitCollageView => {
    const { width, height, amount } = options;
    const unit = Math.min(width, height);
    const random = createRng(`${options.seed}:unit-collage`);
    const back = new pixi.Container();
    const front = new pixi.Container();
    const scale = Math.max(1, Math.min(2, options.resolution || 1));

    const dotTexture: Texture = new pixi.Texture({ source: new pixi.CanvasSource({ resource: paintDotTile(scale), resolution: scale }) });
    const dots: TilingSprite = new pixi.TilingSprite({ texture: dotTexture, width: width * 1.2, height: height * 1.2 });
    dots.position.set(-width * 0.1, -height * 0.1);
    dots.tint = options.paper;
    dots.alpha = 0.05 + 0.03 * Math.min(1, amount);
    back.addChild(dots);

    const thickness = Math.max(20, unit * 0.055);
    const rail: TilingSprite = new pixi.TilingSprite({
        texture: options.cache.strip('film', CANDY[Math.floor(random() * CANDY.length)]!, thickness),
        width: height * 1.3,
        height: thickness,
    });
    // 轉成豎條：本地 +x 指向畫面上方。
    rail.anchor.set(0.5);
    rail.rotation = -Math.PI / 2;
    rail.position.set(Math.max(thickness * 0.9, width * 0.022), height / 2);
    rail.alpha = 0.92;
    front.addChild(rail);
    const tile = rail.texture.width || 1;
    const drift = unit * 0.03;

    return {
        back,
        front,
        update: (time, rise) => {
            dots.tilePosition.y = rise * 0.35;
            // 膠片跟著世界往下走（本地 −x 是畫面下方），外加一點自己的慢速走片。段落之間由執行時的轉場交叉漸變接上。
            rail.tilePosition.x = (((-(rise + drift * (time - options.startTime))) % tile) + tile) % tile;
        },
        destroy: () => {
            back.destroy({ children: true });
            front.destroy({ children: true });
            dotTexture.destroy(true);
        },
    };
};
