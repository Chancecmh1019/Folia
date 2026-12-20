import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { libraryLayerOf } from '../../../dev/mcp/ts-code-map/libraryLayers.mjs';

// test/unit/library/layerBoundaries.test.ts
// src/library 分層裡 Dedicatus 查不到的那一小部分。誰能 import 誰（core 不依賴 UI、契約只引用契約、model 是葉子、
// service / state 不碰繫結、suite 之間互不依賴、suite 只經 registry 使用、registry 和賬戶宿主只認什麼、網格檢視不直接調
// 資料 service、可注入的 service 不自己裝配）都在 Dedicatus 裡：dev/dedicatus/rules.mjs 的 D201–D207 和
// dev/dedicatus/importPins.mjs 的 D201、D208–D211。這裡只留一類：
// core 每一層都有檔案、舊位置不留轉發檔案（看檔案在不在，不讀內容）。

const ROOT = path.resolve(__dirname, '../../..');
const listSources = (dir: string): string[] => {
    if (!existsSync(path.join(ROOT, dir))) return [];
    return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
        const relative = path.posix.join(dir, entry.name);
        if (entry.isDirectory()) return listSources(relative);
        return /\.tsx?$/.test(entry.name) ? [relative] : [];
    });
};

const CORE = 'src/library/core';
const CORE_FILES = listSources(CORE);
const inLayer = (layer: string) => CORE_FILES.filter(file => libraryLayerOf(file) === layer);

describe('library core layout', () => {
    it('finds every core sublayer where the rules expect it', () => {
        for (const layer of ['contract', 'model', 'service', 'state', 'binding']) expect(inLayer(layer).length, layer).toBeGreaterThan(0);
        // 按層分的舊資料夾不再出現：新檔案放進它所屬功能的資料夾，層寫在檔名裡。
        expect(['contracts', 'model', 'services', 'state', 'bindings'].filter(dir => existsSync(path.join(ROOT, CORE, dir)))).toEqual([]);
        // 舊位置不留轉發檔案。
        expect([
            ...listSources('src/utils/libraryUi'),
            ...listSources('src/services/libraryUi'),
            ...listSources('src/hooks/libraryUi'),
        ]).toEqual([]);
        expect(existsSync(path.join(ROOT, 'src/types/libraryUi.ts'))).toBe(false);
        expect(existsSync(path.join(ROOT, 'src/types/libraryCollection.ts'))).toBe(false);
    });

    it('keeps the directory rules and the home orchestration in core, with no copy left in the grid', () => {
        expect(inLayer('model')).toEqual(expect.arrayContaining([
            `${CORE}/directory/directoryBatch.ts`,
            `${CORE}/directory/directorySearch.ts`,
            `${CORE}/directory/directoryVisibility.ts`,
        ]));
        // 舊位置不留轉發檔案：網格直接用 core 的純規則（契約舊名 GridMapItem / GridMapBatch* 在 GridMap.tsx 裡是別名）。
        expect(listSources('src/library/suites/grid/directory').filter(file => (
            /\/(gridMapBatch|gridMapSearch|gridItemVisibility)\.ts$/.test(file)
        ))).toEqual([]);
        expect(listSources('src/library/suites/grid/home').filter(file => /\/(localGrid3DModel|useNavidromeGridLibrary)\.ts$/.test(file))).toEqual([]);
    });
});
