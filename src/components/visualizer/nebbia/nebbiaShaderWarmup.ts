import { readStoredTuning } from '../../../stores/visualizerSettingsPersistence';
import { nebbiaWindowScene } from './nebbiaBehind';
import { canRenderFogToFloat, NebbiaProgramBuild } from './nebbiaPrograms';
import nebbiaTuning from './tuning';

// src/components/visualizer/nebbia/nebbiaShaderWarmup.ts
// 啟動時預先編霧箋的著色器（entry.tsx 的 prewarm：儲存的歌詞樣式是霧箋時應用一啟動就調，否則首屏出來後空閒時調）。在一個不上屏的
// WebGL2 上下文裡按執行時同樣的編法編一遍，編好就丟掉上下文：GPU 程序留著編好的程式（記憶體裡，也寫進磁碟快取），
// 霧箋真正掛上時連結直接命中，不用再等將近 1 秒的冷編。編譯在 GPU 程序的後臺執行緒上跑，這裡只每隔一會兒問一次，不佔主執行緒。

const POLL_MS = 100;
/** 最多等這麼久：還編不完（驅動卡住之類）就放棄，執行時自己再編。 */
const GIVE_UP_MS = 30_000;

let started = false;

/** 預熱一次（同一個窗口裡只做一次）；沒有 WebGL2 或編不過時什麼都不做，執行時照常處理。 */
export const warmNebbiaShaders = (): void => {
    if (started || typeof document === 'undefined') return;
    started = true;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    // 上下文引數和執行時（nebbiaGl.ts）一樣；透明時執行時帶透明通道，程式快取按原始碼命中，不影響
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) {
        console.info('[Nebbia] shader warm-up skipped: no WebGL2');
        return;
    }
    // 沒有並行編譯擴充套件時查結果會卡住主執行緒：那就不預熱，留給執行時
    if (!gl.getExtension('KHR_parallel_shader_compile')) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        console.info('[Nebbia] shader warm-up skipped: no KHR_parallel_shader_compile');
        return;
    }
    const startedAt = performance.now();
    // 窗外是哪套場景、玻璃是哪種是著色器變體：按儲存的那套編
    const { defaults, storage } = nebbiaTuning;
    const saved = storage ? readStoredTuning({ defaults, storage }) : defaults;
    const scene = nebbiaWindowScene(saved.behind);
    const build = new NebbiaProgramBuild(gl, canRenderFogToFloat(gl), scene, saved.glass);
    const finish = (outcome: string, error?: unknown) => {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const ms = Math.round(performance.now() - startedAt);
        if (error) console.warn(`[Nebbia] shader warm-up ${outcome} after ${ms} ms`, error);
        else console.info(`[Nebbia] shader warm-up ${outcome} in ${ms} ms`);
    };
    const poll = () => {
        if (gl.isContextLost()) return finish('lost the context');
        try {
            if (build.poll()) return finish('done');
        } catch (error) {
            return finish('failed', error);
        }
        if (performance.now() - startedAt > GIVE_UP_MS) return finish('gave up');
        window.setTimeout(poll, POLL_MS);
    };
    window.setTimeout(poll, POLL_MS);
};
