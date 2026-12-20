import * as THREE from 'three';

// src/components/visualizer/machi/engine/programWarmup.ts
// 町景的著色器預編：起步和換場景時先把這一幀要用的著色器程式都交給 GPU 去編，等它們編好再畫第一幀，
// 編譯不再卡在第一幀的 render 裡（冷啟動一秒多、熱快取也要兩三百毫秒，樣式切換的動畫會停在半路）。
// three 的程式按“材質 + 畫進哪種目標”區分：畫進 HDR 目標的是線性輸出、不做色調對映，直接上屏的才帶 sRGB 和色調對映，
// 所以每組都要在它真正畫進的那個目標下編（compileInto），不然編出來的變體一個也用不上。
// 有 KHR_parallel_shader_compile 時編譯在 GPU 程序的後臺跑，這裡只隔一會兒問一次好了沒有（waitForPrograms），不佔主執行緒；
// 沒有這個擴充套件時 three 把程式當作已經編好，第一幀照舊同步等，和以前一樣。

/** 問一次程式好了沒有的間隔。 */
const POLL_MS = 12;
/** 最多等這麼久（驅動卡住之類）：到點照樣往下走，剩下的由第一幀同步編完。 */
const GIVE_UP_MS = 8000;

/** 讓出主執行緒一次：其它任務（選擇框的動畫、輸入）先跑。 */
export const yieldToMain = (): Promise<void> => {
    const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (typeof scheduler?.yield === 'function') return scheduler.yield();
    return new Promise(resolve => setTimeout(resolve, 0));
};

/**
 * 在 target 這個渲染目標下，為 root 裡 only 選中的網格發起編譯（不等結果）。燈取自 lightsFrom（按鏡頭的圖層），
 * 霧、環境也按它；only 用來跳過這個鏡頭畫不到的東西（倒影只畫 REFLECT 圖層）。
 */
export const compileInto = (
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null,
    root: THREE.Object3D,
    camera: THREE.Camera,
    lightsFrom: THREE.Scene,
    only?: (object: THREE.Object3D) => boolean,
) => {
    // renderer.compile 只用 traverse 找材質；要篩選時給它一個只遍歷選中網格的殼，燈另從 lightsFrom 取。
    const subject = only
        ? ({ traverse: (visit: (object: THREE.Object3D) => void) => root.traverse(object => { if (only(object)) visit(object); }), traverseVisible: () => {} } as unknown as THREE.Object3D)
        : root;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
        renderer.compile(subject, camera, lightsFrom);
    } finally {
        renderer.setRenderTarget(previous);
    }
};

interface ThreeProgram {
    name: string;
    /** 材質的著色器型別（MeshToonMaterial、ShaderMaterial 之類），沒起名字的材質靠它認。 */
    type: string;
    program: WebGLProgram;
    isReady: () => boolean;
}

/** 渲染器裡的程式（three 的 WebGLProgram，型別裡寫成了 DOM 的 WebGLProgram）。 */
const programsOf = (renderer: THREE.WebGLRenderer) => (renderer.info.programs ?? []) as unknown as ThreeProgram[];

const checkedPrograms = new WeakSet<ThreeProgram>();

/**
 * 查一遍新編好的程式有沒有連結失敗，失敗的才取日誌報出來。three 自己的檢查（debug.checkShaderErrors）在每個程式第一次用時
 * 同步取編譯日誌，幾十個程式要幾十毫秒，全落在第一幀裡；生產建置關掉它，換成這裡只問一次連結狀態（便宜）。
 */
export const reportBrokenPrograms = (renderer: THREE.WebGLRenderer) => {
    if (renderer.debug.checkShaderErrors) return;
    const gl = renderer.getContext();
    programsOf(renderer).forEach(entry => {
        if (checkedPrograms.has(entry) || !entry.isReady()) return;
        checkedPrograms.add(entry);
        if (gl.getProgramParameter(entry.program, gl.LINK_STATUS)) return;
        // 連結日誌常常只說“著色器沒編過”，真正的報錯和行號在各個著色器自己的編譯日誌裡。
        const shaderLogs = (gl.getAttachedShaders(entry.program) ?? [])
            .filter(shader => !gl.getShaderParameter(shader, gl.COMPILE_STATUS))
            .map(shader => gl.getShaderInfoLog(shader));
        console.error(`[Machi] shader program ${entry.name || entry.type} failed to link`, { link: gl.getProgramInfoLog(entry.program), shaders: shaderLogs });
    });
};

/** 等渲染器裡所有程式都編好（或中止、超時）。 */
export const waitForPrograms = (renderer: THREE.WebGLRenderer, signal?: AbortSignal): Promise<void> => new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const check = () => {
        if (signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
            return;
        }
        // isReady 用並行編譯擴充套件問，不阻塞。
        if (programsOf(renderer).every(program => program.isReady())) {
            resolve();
            return;
        }
        if (performance.now() - startedAt > GIVE_UP_MS) {
            console.warn(`[Machi] shader programs still compiling after ${GIVE_UP_MS} ms, drawing anyway`);
            resolve();
            return;
        }
        setTimeout(check, POLL_MS);
    };
    check();
});
