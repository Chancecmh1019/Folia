// Copyright (c) 2026 chthollyphile
import type { Container, Sprite, Texture } from 'pixi.js';
import type { BurstEvent, CreateFireworks, LaunchEvent } from '../types';
import { burstActive, drawBursts, drawLaunch, launchDemand, launchEnd, planBurst, type BurstPlan, type SparkEmit, type SparkTexture } from './burstPlan';

// src/components/visualizer/hanabi/mg/fireworks.ts
// 煙花層：精靈池（上限 maxParticles）+ burstPlan 的閉式解。每幀 update(time, bursts, launches) 把池裡的精靈
// 重新分配給此刻仍在燃燒的星、尾跡、閃光與升空尾跡，多出來的隱藏。畫面只由 time 與事件決定。
// 每幀都有精靈顯隱：Pixi 裡改 visible / blendMode 會讓所在渲染組整組重排繪製指令，所以煙花層自己是一個渲染組
// （重排只排這一池），疊加的閃光另用一個池畫在上面，精靈不再來回換混合模式。

/** 方案快取上限：超過就只保留此刻還活著的。 */
const PLAN_CACHE_LIMIT = 160;

interface SpritePool {
    layer: Container;
    sprites: Sprite[];
    used: number;
    shown: number;
}

export const createFireworks: CreateFireworks = (pixi, textures, options) => {
    const view = new pixi.Container({ isRenderGroup: true });
    const unit = Math.min(options.width, options.height);
    const maxParticles = Math.max(0, Math.floor(options.maxParticles));
    const poolOf = (blendMode: 'normal' | 'add'): SpritePool => {
        const layer = new pixi.Container();
        layer.blendMode = blendMode;
        view.addChild(layer);
        return { layer, sprites: [], used: 0, shown: 0 };
    };
    const normal = poolOf('normal');
    const additive = poolOf('add');
    let used = 0;
    // 事件物件在場景裡是建好就不變的（節拍煙花按拍快取），直接按物件快取方案，不必每幀拼鍵。
    const plans = new Map<BurstEvent, BurstPlan>();
    const active: BurstPlan[] = [];

    const textureOf: Record<SparkTexture, Texture> = {
        glow: textures.glow,
        dot: textures.dot,
        star4: textures.star4,
        streak: textures.streak,
        flash: textures.glow,
    };

    // 池按需增長（兩個池合起來不超過上限），之後只複用，不再新建。
    const emit: SparkEmit = (texture, x, y, width, height, rotation, alpha, tint) => {
        if (used >= maxParticles) return false;
        const pool = texture === 'flash' ? additive : normal;
        let sprite = pool.sprites[pool.used];
        if (!sprite) {
            sprite = new pixi.Sprite(textures.glow);
            sprite.anchor.set(0.5);
            pool.layer.addChild(sprite);
            pool.sprites.push(sprite);
        }
        pool.used += 1;
        sprite.texture = textureOf[texture];
        sprite.visible = true;
        sprite.position.set(x, y);
        sprite.rotation = rotation;
        sprite.width = width;
        sprite.height = height;
        sprite.alpha = alpha > 1 ? 1 : alpha;
        sprite.tint = tint;
        used += 1;
        return true;
    };

    const planOf = (event: BurstEvent) => {
        let plan = plans.get(event);
        if (!plan) {
            plan = planBurst(event, options.palette, { unit, amount: options.amount });
            plans.set(event, plan);
        }
        return plan;
    };

    const hideRest = (pool: SpritePool) => {
        for (let i = pool.used; i < pool.shown; i += 1) pool.sprites[i]!.visible = false;
        pool.shown = pool.used;
        pool.used = 0;
    };

    const update = (time: number, bursts: readonly BurstEvent[], launches: readonly LaunchEvent[]) => {
        used = 0;
        active.length = 0;
        // 先粗篩時間窗（duration 是上限），只給可能在燃燒的事件取方案。
        for (const event of bursts) {
            if (time < event.at || time > event.at + event.spec.duration) continue;
            const plan = planOf(event);
            if (burstActive(plan, time)) active.push(plan);
        }
        if (plans.size > PLAN_CACHE_LIMIT) {
            const keep = new Set(active);
            for (const [event, plan] of plans) if (!keep.has(plan)) plans.delete(event);
        }
        // 升空尾跡在下面、先畫；它的精靈數很少，餘下的全給煙花。
        let launchBudget = 0;
        for (const launch of launches) {
            if (time < launch.at || time > launchEnd(launch)) continue;
            launchBudget += launchDemand(launch, time);
        }
        launchBudget = Math.min(launchBudget, Math.floor(maxParticles * 0.2));
        for (const launch of launches) {
            if (used >= launchBudget) break;
            if (!drawLaunch(launch, time, unit, emit)) break;
        }
        drawBursts(active, time, maxParticles - used, emit);
        hideRest(normal);
        hideRest(additive);
        view.visible = used > 0;
    };

    return {
        view,
        update,
        destroy: () => {
            plans.clear();
            view.destroy({ children: true });
        },
    };
};
