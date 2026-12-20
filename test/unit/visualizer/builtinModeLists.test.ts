import { describe, expect, it } from 'vitest';
import { VISUALIZER_REGISTRY } from '@/components/visualizer/registry';
import { VISUALIZER_BACKGROUND_REGISTRY } from '@/components/visualizer/backgrounds/registry';
import {
    BUILTIN_VISUALIZER_BACKGROUND_MODES,
    BUILTIN_VISUALIZER_MODES,
} from '@/types/visualizerModes';

// types/visualizerModes.ts 靜態宣告模式 id，好讓 store / 同步 schema / OBS 短碼只為校驗一個字串
// 就不必 import 整個 visualizer 層。清單本身由 registry 在初始化時斷言（漂移直接拋錯），這裡再
// 顯式測一遍，是為了讓「清單必須和 entry 目錄一致」這條約束在測試列表裡看得見。
describe('内建模式清单与 entry 目录一致', () => {
    it('visualizer 模式', () => {
        expect([...BUILTIN_VISUALIZER_MODES].sort())
            .toEqual(VISUALIZER_REGISTRY.map(entry => entry.mode).sort());
    });

    it('background 模式', () => {
        expect([...BUILTIN_VISUALIZER_BACKGROUND_MODES].sort())
            .toEqual(VISUALIZER_BACKGROUND_REGISTRY.map(entry => entry.mode).sort());
    });
});
