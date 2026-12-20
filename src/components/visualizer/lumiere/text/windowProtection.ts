// Copyright (c) 2026 chthollyphile
import type { Line } from '../../../../types';
import { createProtectBox, PROTECT_MARGIN, protectedAlpha, protectionAt } from './lineClearance';
import type { LineView } from './windowLines';
import type { LineTransform } from './windowTypes';
import { clamp01, easeInOutSine, LEAD, lerp, SLIDE } from './windowTiming';

// src/components/visualizer/lumiere/text/windowProtection.ts
// 當前行的保護框（lineClearance）：每幀按新舊當前行的換行進度建幾個墨跡框，非當前行的字、徑跡落進去就壓暗。

export interface WindowProtectionDeps {
    lines: readonly Line[];
    heroPx: number;
    lineOf: (index: number) => LineView;
}

export type WindowProtection = ReturnType<typeof createWindowProtection>;

export const createWindowProtection = ({ lines, heroPx, lineOf }: WindowProtectionDeps) => {
    // 當前行的保護框：每幀最多幾個（換行交接時新舊當前行各一個，兩次換行捱得很近時再多一兩個），預先建好反覆用。
    const protectBoxes = [createProtectBox(), createProtectBox(), createProtectBox(), createProtectBox()];
    let protectCount = 0;

    /**
     * 這一幀的保護框：第 j 行作為當前行的權重 = 它這次換行的緩動進度 − 下一次換行的緩動進度（換行進度都是 t 的
     * 連續函式，所以權重也連續，求和為 1）。框是第 j 行此刻的墨跡框（橫豎 × 單行 / 折行按當前的朝向與折行程度混合），
     * 跟著它的位置、縮放與轉角。橫豎轉到一半時（字在飛、混合出來的框又寬又高，框邊掃得很快）框漸隱，轉完再回來。
     * 要先算好這一幀所有行的變換（frameTransforms）。
     */
    const buildProtectBoxes = (time: number, current: number, low: number, frameTransforms: readonly LineTransform[]) => {
        protectCount = 0;
        let later = 0;
        for (let j = current; j >= low && protectCount < protectBoxes.length; j -= 1) {
            const eased = easeInOutSine((time - (lines[j]!.startTime - LEAD)) / SLIDE);
            const transform = frameTransforms[j]!;
            const o = clamp01(transform.orient);
            const weight = (eased - later) * clamp01(transform.alpha) * (1 - 4 * o * (1 - o));
            later = eased;
            if (weight > 1e-4) {
                const [hSingle, hWrapped] = lineOf(j).flow[0];
                const [vSingle, vWrapped] = lineOf(j).flow[1];
                const w = transform.wrap;
                const inkW = lerp(lerp(hSingle.inkWidth, hWrapped.inkWidth, w), lerp(vSingle.inkWidth, vWrapped.inkWidth, w), transform.orient);
                const inkH = lerp(lerp(hSingle.inkHeight, hWrapped.inkHeight, w), lerp(vSingle.inkHeight, vWrapped.inkHeight, w), transform.orient);
                const box = protectBoxes[protectCount]!;
                box.line = j;
                box.x = transform.x;
                box.y = transform.y;
                box.cos = Math.cos(transform.rotation);
                box.sin = Math.sin(transform.rotation);
                box.halfW = (inkW / 2) * transform.scale;
                box.halfH = (inkH / 2) * transform.scale;
                box.margin = PROTECT_MARGIN * heroPx * transform.scale;
                box.weight = weight;
                protectCount += 1;
            }
            if (eased >= 1) break;
        }
    };

    return {
        build: buildProtectBoxes,
        /** 第 index 行一個字（畫面座標、半徑）的保護係數：落進別的行的保護框就壓暗，飛行途中按飛行強度不壓。 */
        shield: (index: number, x: number, y: number, radius: number, flying: number) => (
            protectCount > 0
                ? protectedAlpha(protectionAt(protectBoxes, protectCount, index, x, y, radius) * (1 - flying))
                : 1
        ),
    };
};
