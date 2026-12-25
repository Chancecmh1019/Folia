import { checkLinked, compileShader, startProgram } from './nebbiaGlUtils';
import { NEBBIA_MASK_FS, NEBBIA_MASK_VS } from './nebbiaMaskGl';
import { NEBBIA_BLD_FILL_FS, NEBBIA_NOISE_FS, NEBBIA_SPRITE_FS, NEBBIA_SPRITE_VS, NEBBIA_VS, nebbiaSceneShaders } from './nebbiaShaders';
import { NEBBIA_FLAKE_FS, NEBBIA_FLAKE_VS } from './nebbiaSnowGl';
import { NEBBIA_FIREFLY_FS, NEBBIA_FIREFLY_VS } from './nebbiaFireflyGl';
import type { NebbiaGlass, NebbiaWindowScene } from './types';

// src/components/visualizer/nebbia/nebbiaPrograms.ts
// 霧箋的著色器程式（霧的預渲染、主畫面、水珠精靈、擦痕遮罩、樓群快取的補畫、靜態噪聲紋理、雪花、螢蟲）在後臺編：有 KHR_parallel_shader_compile 時提交了不等，
// 每幀問一次編好沒有，編好才查連結結果（查結果會一直等到編完，D3D11 上冷編要將近 1 秒）；沒有這個擴充套件就當場等。
// 執行時（nebbiaGl.ts）和啟動時的預熱（nebbiaShaderWarmup.ts）都從這裡編：原始碼、屬性位置一樣，GPU 程序的程式快取才對得上。
// 霧的預渲染和主畫面按窗外場景編（街景或水族箱）；樓群快取的補畫只有街景要；雪花（nebbiaSnowGl.ts）只有雪窗要，玻璃上的螢蟲（nebbiaFireflyGl.ts）只有凝露要。

export interface NebbiaPrograms {
    /** 霧的預渲染；不能渲染到浮點紋理時沒有（主畫面自己算霧）。 */
    fog: WebGLProgram | null;
    main: WebGLProgram;
    sprite: WebGLProgram;
    /** 擦痕遮罩（nebbiaMaskGl.ts）。 */
    mask: WebGLProgram;
    /** 往樓群快取裡補畫（nebbiaBuildingCache.ts）；窗外是水族箱時沒有。 */
    bldFill: WebGLProgram | null;
    /** 算靜態噪聲紋理（nebbiaNoiseTex.ts）。 */
    noise: WebGLProgram;
    /** 雪窗的雪花（nebbiaSnowGl.ts）；別的玻璃沒有。 */
    flake: WebGLProgram | null;
    /** 凝露玻璃上的螢蟲（nebbiaFireflyGl.ts）；別的玻璃沒有。 */
    firefly: WebGLProgram | null;
}

type ParallelCompile = { COMPLETION_STATUS_KHR: number };

/** 能不能把霧預渲染到浮點紋理：有 EXT_color_buffer_float，而且 RGBA16F 的幀緩衝拼得起來。上下文剛建好時調（查狀態要等 GPU 程序一個來回）。 */
export const canRenderFogToFloat = (gl: WebGL2RenderingContext): boolean => {
    if (!gl.getExtension('EXT_color_buffer_float')) return false;
    const tex = gl.createTexture();
    const fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    // 有的驅動報了 EXT_color_buffer_float 卻拼不成 RGBA16F 的幀緩衝：退回主畫面自己算霧
    if (!ok) console.warn('[Nebbia] fog prepass framebuffer incomplete, computing the fog in the main pass');
    return ok;
};

/** 提交六個程式的編譯，`poll` 問編好沒有。 */
export class NebbiaProgramBuild {
    readonly programs: NebbiaPrograms;
    private readonly parallel: ParallelCompile | null;
    private done = false;

    constructor(private readonly gl: WebGL2RenderingContext, fogToFloat: boolean, scene: NebbiaWindowScene = 'night', glass: NebbiaGlass = 'rain') {
        this.parallel = gl.getExtension('KHR_parallel_shader_compile') as ParallelCompile | null;
        const vs = compileShader(gl, gl.VERTEX_SHADER, NEBBIA_VS);
        const frag = (src: string) => compileShader(gl, gl.FRAGMENT_SHADER, src);
        const shaders = nebbiaSceneShaders(scene, glass);
        this.programs = {
            fog: fogToFloat ? startProgram(gl, vs, frag(shaders.fog), { aPos: 0 }) : null,
            main: startProgram(gl, vs, frag(fogToFloat ? shaders.main : shaders.mainFallback), { aPos: 0 }),
            sprite: startProgram(gl, compileShader(gl, gl.VERTEX_SHADER, NEBBIA_SPRITE_VS), frag(NEBBIA_SPRITE_FS), { aCorner: 0, aRect: 1, aParam: 2 }),
            mask: startProgram(gl, compileShader(gl, gl.VERTEX_SHADER, NEBBIA_MASK_VS), frag(NEBBIA_MASK_FS), { aCorner: 0, aSeg: 1, aParam: 2 }),
            bldFill: scene !== 'aquarium' ? startProgram(gl, vs, frag(NEBBIA_BLD_FILL_FS), { aPos: 0 }) : null,
            noise: startProgram(gl, vs, frag(NEBBIA_NOISE_FS), { aPos: 0 }),
            // 雪夜街道窗外的落雪和融雪玻璃上贴窗的雪都在雪花程序里画
            flake: scene === 'snowNight' || glass === 'snow' ? startProgram(gl, compileShader(gl, gl.VERTEX_SHADER, NEBBIA_FLAKE_VS), frag(NEBBIA_FLAKE_FS), { aCorner: 0, aA: 1, aB: 2, aC: 3 }) : null,
            firefly: glass === 'dew' ? startProgram(gl, compileShader(gl, gl.VERTEX_SHADER, NEBBIA_FIREFLY_VS), frag(NEBBIA_FIREFLY_FS), { aCorner: 0, aA: 1, aB: 2, aC: 3 }) : null,
        };
    }

    /** 都編好了嗎：沒編好返回 false，不等；編好了查連結結果，失敗拋錯。 */
    poll(): boolean {
        if (this.done) return true;
        const { gl, parallel } = this;
        const list = [this.programs.fog, this.programs.main, this.programs.sprite, this.programs.mask, this.programs.bldFill, this.programs.noise, this.programs.flake, this.programs.firefly].filter((p): p is WebGLProgram => !!p);
        if (parallel && !list.every(p => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
        for (const p of list) checkLinked(gl, p);
        // 連結好了，著色器物件不再要：刪掉（掛在程式上的等程式刪了才真正釋放）
        for (const p of list) for (const s of gl.getAttachedShaders(p) ?? []) gl.deleteShader(s);
        this.done = true;
        return true;
    }
}
