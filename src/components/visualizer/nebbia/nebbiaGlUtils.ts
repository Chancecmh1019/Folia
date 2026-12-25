// src/components/visualizer/nebbia/nebbiaGlUtils.ts
// 霧箋 WebGL2 的小工具：著色器編譯、程式提交和連結結果檢查、紋理建立，以及主著色器每幀的 uniform 型別（從 nebbiaGl.ts 拆出）。

export interface Tex { t: WebGLTexture; unit: number; fb?: WebGLFramebuffer }
export interface NebbiaUniforms {
    time: number; mist: number; edge: number; refract: number; bus: number; glint: number; neon: number;
    glassShift: [number, number]; sceneShift: [number, number];
    spotSrc: [number, number]; spotSrc2: [number, number]; spotTgt: [number, number]; spotR: number; spotI: number;
    /** 窗外畫哪幾樣，位和著色器的 SCN_* 對應（nebbiaFrameUniforms.ts 的 SCENERY_BITS）。 */
    scenery: number;
    /** 风雪街道：街景着色器把湿路面换成雪地、路边立个雪人（1 是风雪街道）。 */
    snowNight: number;
    /** 浅色主题下的白天街景（1 是白天）：阴天的天色、立面提亮、霓虹路灯压暗；深色主题仍是夜景。 */
    day: number;
    /** 雪地的实际光照亮度（tuning.snowGroundLight 按主题映射后）：管雪面底色和灯在雪上的光斑。 */
    snowLight: number;
    /** 凝露玻璃的冷凝水珠高光（tuning.dewGlint；雨窗的程序里没有这个 uniform）。 */
    dewGlint: number;
    /** 窗外是水族箱時：水母（nebbiaJellies.ts 每幀算好）和氣泡多少；街景時 null。 */
    aqua: NebbiaAquaUniforms | null;
}
export interface NebbiaAquaUniforms {
    /** 每隻 4 個數：x、y（scene 座標）、傘蓋半徑、收縮；長度是著色器陣列的 24 只。 */
    jelly: Float32Array;
    /** 每隻 4 個數：顏色 rgb、觸手波的相位。 */
    jellyColor: Float32Array;
    count: number;
    bubbles: number;
    /** 水草跟拍的彈簧：現在、0.05、0.1、0.15 秒前的橫向偏移（nebbiaWeedSway.ts）。 */
    sway: Float32Array;
    /** 水草自己擺動的幅度 0..1：跟拍時落到 0，只剩跟拍的推動。 */
    weedIdle: number;
    /** 跟拍冒的一排排大泡，每排 4 個數：x、冒出的時刻（窗外時鐘）、大小 0..1、種子；長度是著色器陣列的 NEBBIA_MAX_BURSTS 排。 */
    bursts: Float32Array;
    burstCount: number;
    /** 1 時不冒隨機的大泡（舞潮踏拍的氣泡一項開著，大泡只跟拍一排排冒）；0 時照常。 */
    beatRows: number;
    /** 聚光燈光斑半徑乘多少（舞潮踏拍的聚光燈一項跟拍放大，不跟拍時 1）。 */
    spotScale: number;
}

/** 提交編譯，不等結果（結果在連結時一起查，見 checkLinked）。 */
export const compileShader = (gl: WebGL2RenderingContext, type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
};

/** 提交連結，不等結果：屬性位置先綁死，VAO 不必等程式編好就能建。 */
export const startProgram = (gl: WebGL2RenderingContext, vs: WebGLShader, fs: WebGLShader, attribs: Record<string, number>) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    for (const [name, index] of Object.entries(attribs)) gl.bindAttribLocation(p, index, name);
    gl.linkProgram(p);
    return p;
};

/** 連結結果：失敗時把著色器的報錯一起丟擲。查 LINK_STATUS 會等到編完，所以先確認編好了再調。 */
export const checkLinked = (gl: WebGL2RenderingContext, p: WebGLProgram) => {
    if (gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    const shaderLogs = (gl.getAttachedShaders(p) ?? []).map(s => gl.getShaderInfoLog(s)).filter(Boolean).join('\n');
    throw new Error(`Nebbia program: ${gl.getProgramInfoLog(p)}${shaderLogs ? `\n${shaderLogs}` : ''}`);
};

/** 一张线性过滤、边缘夹紧的纹理，挂在采样单元 `unit` 上（程序编好后再把采样器指过来）。 */
/** createTexture/createBuffer/createVertexArray 的结果：只有上下文丢了才会是 null，那时直接报错。 */
export const glObject = <T>(v: T | null, what: string): T => {
    if (v === null) throw new Error(`雾笺: WebGL ${what} 建不出来（上下文丢了？）`);
    return v;
};

export const makeTex = (gl: WebGL2RenderingContext, unit: number): Tex => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t, unit };
};
