import { NEBBIA_AQUA_GLSL } from './nebbiaAquaGlsl';
import { NEBBIA_SCENE_GLSL } from './nebbiaSceneGlsl';
import type { NebbiaGlass, NebbiaWindowScene } from './types';

// src/components/visualizer/nebbia/nebbiaShaders.ts
// 霧箋的著色器：霧的預渲染（兩層模糊的窗外各畫一次，寫進 1/4、1/8 解析度的兩張浮點紋理）、主畫面（霧、擦痕、水珠折射合成，
// 照搬 raindrop-fx 的 compose.glsl；不支援浮點渲染目標時用自己算霧的那一版）、往樓群快取裡補畫（nebbiaBuildingCache.ts）、
// 算靜態噪聲紋理（nebbiaNoiseTex.ts），和畫水珠精靈的例項化著色器。
// 窗外選了水族箱時，霧的預渲染和主畫面換成水族箱的場景（nebbiaAquaGlsl.ts）編，見 nebbiaSceneShaders；街景的原始碼不變。
// 預渲染和主畫面分成兩個程式、各只有一個輸出：合在一個程式裡（帶回退分支、兩個輸出）時，D3D11 上鍊接要 3 秒、
// 第一次畫進兩張紋理時還要再編 3 秒多；分開後連結不到 1 秒，第一次畫不再重編（nebbiaPrograms.ts 在後臺編）。

export const NEBBIA_VS = /* glsl */ `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; vUv.y = 1.0 - vUv.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

// 窗外場景（nebbiaSceneGlsl.ts 或 nebbiaAquaGlsl.ts）讀的 uniform，幾個程式共用
const sceneUniforms = (sceneGlsl: string) => /* glsl */ `precision highp float;
uniform vec2 uRes, uSceneShift; uniform float uTime, uBus, uNeon, uSnowNight, uDay, uSnowLight;
uniform vec3 uSky0, uSky1, uLa, uLb, uLc;
// 聚光燈：光源（遠處樓底）、照到玻璃上的點、光斑半徑，都在 scene 座標；uSpotI 強度
uniform vec2 uSpotSrc, uSpotSrc2, uSpotTgt; uniform float uSpotR, uSpotI;
// 窗外畫哪幾樣（位見 nebbiaSceneGlsl.ts 的 SCN_*）
uniform int uScenery;
// 樓群快取（nebbiaBuildingCache.ts）：三檔模糊 × 遠近兩層，預乘顏色；uBldOn 每檔畫好了沒有，uBldGeo 每檔 (y0, y1, 橫向週期)
uniform bvec3 uBldOn; uniform sampler2D uBld0, uBld1, uBld2, uBld3, uBld4, uBld5; uniform vec3 uBldGeo[3];
in vec2 vUv; layout(location = 0) out vec4 outColor;
${sceneGlsl}`;
const SCENE_UNIFORMS = sceneUniforms(NEBBIA_SCENE_GLSL);
const AQUA_UNIFORMS = sceneUniforms(NEBBIA_AQUA_GLSL);

/**
 * 霧的預渲染：霧裡的兩層窗外（模糊半徑 uFogB = 0.03、0.09 屏高）本來就很糊，在 1/4、1/8 解析度下算好、主畫面放大采樣，
 * 結果幾乎一樣，卻省掉每個畫素兩次完整的場景計算（2880×1800 下約 8 毫秒）。一層畫一次（nebbiaFogGl.ts）。
 */
const fogFs = (uniforms: string) => /* glsl */ `#version 300 es
${uniforms}
uniform float uFogB;
void main() {
  vec2 s0 = vUv + uSceneShift, q0 = vec2(s0.x * uRes.x / uRes.y, s0.y);
  outColor = vec4(scene(q0, uFogB), 1.0);
}`;
export const NEBBIA_FOG_FS = fogFs(SCENE_UNIFORMS);

/**
 * 往樓群快取裡補畫一段：快取的一格畫素對應的世界橫座標，取落在 [uFillX0, uFillX0 + 週期) 裡的那一個。
 * uFillGeo 同 uBldGeo，uFillSize 是快取的畫素尺寸。只用到 building()，街景的其餘部分（和快取的取樣器）編譯時都去掉。
 */
export const NEBBIA_BLD_FILL_FS = /* glsl */ `#version 300 es
${SCENE_UNIFORMS}
uniform float uFillB, uFillLayer, uFillX0; uniform vec3 uFillGeo; uniform vec2 uFillSize;
void main() {
  float span = uFillGeo.z;
  float xw = uFillX0 + fract((gl_FragCoord.x / uFillSize.x * span - uFillX0) / span) * span;
  vec4 r = building(vec2(xw, mix(uFillGeo.x, uFillGeo.y, gl_FragCoord.y / uFillSize.y)), uFillB, 0.0, uFillLayer);
  outColor = vec4(r.rgb * r.a, r.a);
}`;

// 主畫面裡只跟畫素位置有關的三個噪聲：R 擦痕邊細噪聲、G 起霧的大塊噪聲、B 閃點（靜態噪聲紋理裡存的也是它）
const STATIC_NOISE = /* glsl */ `
vec3 staticNoise(vec2 px) { return vec3(vnoise(px / 6.0) * 0.6 + vnoise(px / 2.2) * 0.4, vnoise(px / 55.0 + 3.1), vnoise(px / 1.6)); }`;

/** 靜態噪聲紋理（nebbiaNoiseTex.ts）：改尺寸時算一次。紋理的第 j 行存 px.y = j + 0.5，主畫面按 px / uRes 取樣，正好落在格子中心。 */
export const NEBBIA_NOISE_FS = /* glsl */ `#version 300 es
${SCENE_UNIFORMS}
${STATIC_NOISE}
void main() { outColor = vec4(staticNoise(gl_FragCoord.xy), 1.0); }`;

const MAIN_FS = (fogTex: boolean, uniforms = SCENE_UNIFORMS, dew = false) => /* glsl */ `#version 300 es
#define NEBBIA_FOG_TEX ${fogTex ? 1 : 0}
${dew ? '#define NEBBIA_DEW 1\n' : ''}${uniforms === AQUA_UNIFORMS ? '#define NEBBIA_SOFT_HIGHLIGHT 1\n' : ''}${uniforms}
uniform sampler2D uMask, uDrop, uField;
#ifdef NEBBIA_DEW
// 凝露玻璃上冷凝水珠的高光（tuning.dewGlint）；細水珠折射的窗外（nebbiaFogGl.ts 預渲染的清晰的那層）
uniform float uDewGlint;
uniform sampler2D uFogSharp;
#endif
// 哈氣的白氣遮罩（R 形狀、G 濃度，nebbiaBreath.ts）；屏上沒有哈氣時 uBreathOn 為假，不採樣
uniform sampler2D uBreath; uniform bool uBreathOn; uniform float uBreathThick;
uniform vec2 uGlassShift; uniform float uMist, uEdge, uRefract, uGlint;
// 預渲染好的兩層霧（NEBBIA_FOG_TEX 為 0 時主畫面自己算：不支援浮點渲染目標時）
uniform sampler2D uFogBlur, uFogGlow;
// 靜態噪聲紋理（nebbiaNoiseTex.ts）：按 px 取樣；uNoiseOn 為假（還沒算好、畫布超過紋理尺寸上限）時現算
uniform bool uNoiseOn; uniform sampler2D uNoise;
// 透明（窗外是共用背景或桌面）：不畫窗外，輸出預乘的透明度。霧是一層半透明的霧，擦開的地方全透明，
// 光（聚光燈、擦痕邊、水珠高光）只加顏色不加不透明度，疊在後面的東西上。霧的顏色跟主題日夜：日間乳白、夜間深色
uniform bool uSeeThrough; uniform vec3 uMistTint;
${STATIC_NOISE}
void main() {
  // 顛簸：玻璃上的東西（霧、擦痕、水珠）跟車身一起晃，窗外晃得更多
  vec2 gv = vUv + uGlassShift, sv = vUv + uSceneShift;
  vec2 px = gv * uRes;
  float aspect = uRes.x / uRes.y;
  vec2 q = vec2(sv.x * aspect, sv.y);
  // 擦痕邊緣：細噪聲讓邊緣毛糙，大塊噪聲讓重新起霧時一片片回來
  vec3 nz = uNoiseOn ? texture(uNoise, px / uRes).rgb : staticNoise(px);
  float fine = nz.r, blotch = nz.g;
  // 哈氣：就是這一片的霧一下變密（更細密的一層水汽凝上來），不是另蓋一層。邊由大塊噪聲揉散成一卷卷的、
  // 細噪聲讓它發毛，散的時候從薄的地方先透。在白氣上寫的字照樣擦開，水珠周圍照樣抹開一圈
  float breath = 0.0, melt = 0.0;
  if (uBreathOn) {
    vec3 bm = texture(uBreath, gv).rgb;
    if (bm.r > 0.003) {
      // 值噪聲直接取閾值會露出橫平豎直的格子：每層轉一個角度、疊三層，邊緣才是一卷卷的
      vec2 r1 = mat2(0.80, -0.60, 0.60, 0.80) * px, r2 = mat2(0.36, 0.93, -0.93, 0.36) * px;
      float bn = vnoise(r1 / 34.0 + 7.0) * 0.55 + vnoise(r2 / 15.0 + 2.3) * 0.3 + vnoise(px / 6.5) * 0.15;
      float bth = 0.3 + (bn - 0.5) * 0.5;
      float cover = smoothstep(bth - 0.2, bth + 0.25, bm.r);
      breath = cover * bm.g * uBreathThick;
      // 白氣漫到哪，那兒被蓋住的舊字跟著糊開（B 通道，只在鼓開的那一陣）
      melt = cover * bm.b;
    }
  }
  float m = texture(uMask, gv).r;
  // 被白氣蓋住的舊字：遮罩在周圍一圈取幾下（每個畫素轉一個角度，糊出來是顆粒的霧氣，不是幾道重影），字先糊開、邊變軟，
  // 再隨 yieldFactor 淡進霧裡
  if (melt > 0.01) {
    float rad = melt * 0.014 * uRes.y, a0 = hash(px) * 6.2832, acc = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = a0 + float(i) * 0.7854, rr = rad * ((i & 1) == 0 ? 1.0 : 0.5);
      acc += texture(uMask, gv + vec2(cos(a), sin(a)) * rr / uRes).r;
    }
    m = mix(m, acc / 8.0, melt);
  }
  float th = 0.3 + (fine - 0.5) * 0.22 * uEdge + (blotch - 0.5) * 0.12;
  float clear = smoothstep(th - 0.05 - 0.12 * melt, th + 0.06 + 0.06 * melt, m);
  // 白氣鋪開後，蓋掉的舊字在遮罩上留著 BREATH_GHOST（nebbiaScene.ts）那麼一點：比閾值低、不透出窗外，
  // 只讓那兒的白氣薄一點，糊糊的留個淺淺的印子。在周圍四下取樣糊開；新寫的字在遮罩上是滿的，取到的有一下超過 0.15
  // 就是挨着新字，不薄（不然新字外面也薄一圈）
  if (breath > 0.001) {
    // 旧字被白气糊开的这一阵（melt，B 通道）门槛放宽到字自己消失的阈值，印子和字接得上；糊开完了（新字这时才写上来）门槛收回去，新字外面不薄一圈
    float mg = smoothstep(0.0, 0.3, melt);
    float gr = 0.006 * uRes.y, ga = hash(px + 17.0) * 6.2832, gm = 0.0, gx = m;
    for (int i = 0; i < 4; i++) {
      float a = ga + float(i) * 1.5708, g = texture(uMask, gv + vec2(cos(a), sin(a)) * gr / uRes).r;
      gm += g; gx = max(gx, g);
    }
    breath *= 1.0 - 0.55 * smoothstep(0.0, 0.07, gm * 0.25) * (1.0 - smoothstep(0.1 + 0.1 * mg, 0.15 + 0.35 * mg, gx));
  }
  // 霧：模糊的窗外提亮發灰，光暈散得更開，加濃淡起伏和細顆粒，下半部分略濃
  float dens = uMist * (0.82 + 0.3 * vnoise(px / 380.0 + uTime * 0.015)) * (0.9 + 0.2 * vUv.y) + breath * 0.9;
  vec3 haze = vec3(0.70, 0.74, 0.78);
  vec3 blur = vec3(0.0), glow = vec3(0.0);
  if (!uSeeThrough) {
#if NEBBIA_FOG_TEX
  // 預渲染紋理的第 0 行是 vUv.y = 1（螢幕底部），所以縱向翻一下
  vec2 fu = vec2(vUv.x, 1.0 - vUv.y);
  blur = texture(uFogBlur, fu).rgb;
  glow = texture(uFogGlow, fu).rgb;
#else
  blur = scene(q, 0.03);
  glow = scene(q, 0.09);
#endif
  }
  // 密到普通霧的範圍以上（哈氣）時，窗外再暗一點、乳白再多一點
  vec3 fog = blur * max(0.08, 1.0 - 0.45 * dens - 0.25 * breath) + glow * 0.9 * dens + haze * (0.2 * dens + 0.25 * breath);
  // 透明時霧的濃淡就是不透明度，顏色是 uMistTint
  float alpha = 1.0;
  if (uSeeThrough) {
    // 深色的霧疊在暗桌面上不顯，比白霧濃一點
    alpha = clamp((0.62 * dens + 0.3 * breath) * mix(1.3, 1.0, dot(uMistTint, vec3(0.333))), 0.0, 0.92);
    fog = uMistTint * alpha;
  }
  // 透明時顆粒乘不透明度：霧很淡的地方不在後面的東西上撒亮點
  fog += (hash(px) - 0.5) * 0.025 * alpha;
  // 聚光燈照到玻璃上：霧裡的小水滴把光散開，字周圍一圈霧被照成強調色
  vec2 sd = q - uSpotTgt;
  fog += uLa * uSpotI * exp(-dot(sd, sd) / (uSpotR * uSpotR * 2.2)) * (0.18 + 0.4 * dens);
  fog += smoothstep(0.78, 0.98, nz.b) * 0.05 * dens;
  // 水珠紋理：擦痕邊 / 下淌的水珠 rd，霧上的凝結水珠 fd（擦開的地方沒有）
  vec4 rd = texture(uDrop, gv);
  vec4 fd = texture(uField, gv) * (1.0 - clear);
  // 和 raindrop-fx 一樣，水珠周圍一圈的霧也被抹掉
  clear = max(clear, smoothstep(0.93, 1.0, rd.a));
  vec3 col = fog;
  if (clear > 0.001) {
    // 擦開的地方：清晰的窗外，留一層很薄的水膜
    vec3 wiped = (uSeeThrough ? vec3(0.0) : scene(q, 0.0012) * 1.05) + haze * 0.02 * dens;
    float rim = clear * (1.0 - clear) * 4.0;
    col = mix(fog, wiped, clear) + rim * haze * 0.16 * dens;
    if (uSeeThrough) alpha = mix(alpha, 0.02 * dens, clear) + rim * 0.16 * dens;
  }
  // 合成方式照搬 raindrop-fx 的 compose.glsl：閾值成形、按法線折射清晰的窗外、按光照明暗
  vec4 comp = vec4(rd.rgb + fd.rgb - 2.0 * rd.rgb * fd.rgb, max(rd.a, fd.a));
  float dmask = smoothstep(0.96, 0.99, comp.a);
  if (dmask > 0.001) {
    vec2 nn = comp.rg - 0.5;
    vec2 ruv = sv + vec2(-nn.x, nn.y) * (comp.b * 0.6 + 0.4) * uRefract;
    // 霧箋 demo 用的是輕度模糊的背景、漫反射 0.2–0.5、高光指數 48
    vec3 lens;
#if defined(NEBBIA_DEW) && NEBBIA_FOG_TEX
    // 凝露的細水珠又密又小，每個畫素重算一遍窗外太貴：讀預渲染好的同樣模糊（0.006）的窗外，低解析度下放大看不出差別。
    // 擦痕邊的水珠（rd 佔上風）照舊現算
    if (!uSeeThrough && fd.a > rd.a) lens = texture(uFogSharp, vec2(ruv.x - uSceneShift.x, 1.0 - ruv.y + uSceneShift.y)).rgb;
    else
#endif
    lens = scene(vec2(ruv.x * aspect, ruv.y), 0.006);
    vec3 normal = normalize(vec3(nn * 2.0, 1.0));
    vec3 lightDir = normalize(vec3(-1.0, 1.0, 2.0));
    float lambert = clamp(dot(lightDir, normal), 0.0, 1.0);
    float spec = pow(max(dot(normal, normalize(lightDir + vec3(0.0, 0.0, 1.0))), 0.0), 48.0);
    lens += (lambert - 0.8) * vec3(0.3, 0.3, 0.32) + spec * vec3(0.3, 0.3, 0.33) * uGlint;
    if (uSeeThrough) {
      // 和 raindrop-fx 一樣，水珠是一顆透鏡，裡面是折射過來的背景。透明時拿不到窗後面的畫面，折射的還是霧箋自己的
      // 窗外（選了水族箱折射水族箱，別的折射雨夜街景）。白霧時水珠不透明：街景比霧暗，和透出後面的字一樣是暗的；
      // 深色霧時字透出的後面比霧亮，水珠也要以透出後面為主：街景留一半不到，邊上一圈折射的暗邊
      float dark = 1.0 - dot(uMistTint, vec3(0.333));
      float rimA = (1.0 - smoothstep(0.975, 0.995, comp.a)) * 0.21;
      float da = mix(1.0, 0.47 + rimA, dark);
      lens = max(lens, vec3(0.0)) * mix(1.0, 0.47, dark);
      alpha = mix(alpha, da, dmask);
    } else {
      // 車廂裡的燈照在水珠表面：比純透過去的窗外亮一點，不會在灰白的霧上顯成黑點
      lens = max(lens, fog * 0.55) + haze * 0.08 * dens;
#ifdef NEBBIA_DEW
      // 凝露玻璃上的細小冷凝水珠（nebbiaCondensation.ts）：後面暗（水族箱的水、夜裡的街）時照常畫會像一粒粒髒點；
      // 按掛在玻璃上的水珠畫，比霧亮一點、帶一點高光。擦痕邊的水珠（rd 佔上風的地方）照舊
      float fine = step(rd.a, fd.a);
      lens = mix(lens, max(lens * 1.15, fog * (1.0 + 0.051 * uDewGlint)) + (spec * 0.544 + lambert * 0.068) * dens * uDewGlint, fine);
#endif
    }
    col = mix(col, lens, dmask);
  }
#ifdef NEBBIA_SOFT_HIGHLIGHT
  // 水族箱：聚光燈、水母、凝露的水珠疊在同一處會加過 1，燒成一塊白。最亮的那個通道過了 0.75 以後
  // 按指數慢慢逼近 1，三個通道同比例壓，顏色不變；0.75 以下不動
  if (!uSeeThrough) {
    float pk = max(col.r, max(col.g, col.b));
    if (pk > 0.75) col *= (0.75 + 0.25 * (1.0 - exp((0.75 - pk) / 0.25))) / pk;
  }
#endif
  outColor = uSeeThrough ? vec4(max(col, 0.0), alpha) : vec4(col, 1.0);
}`;

/** 主畫面：用預渲染的霧。 */
export const NEBBIA_MAIN_FS = MAIN_FS(true);
/** 主畫面：霧自己算（不支援浮點渲染目標時）。 */
export const NEBBIA_MAIN_FALLBACK_FS = MAIN_FS(false);

/**
 * 窗外場景和玻璃用的霧的預渲染和主畫面（自己算霧的那一版也在）：街景配雨窗就是上面幾個，水族箱換場景 GLSL 另拼一份；
 * 凝露玻璃的主畫面多編一段冷凝水珠的畫法（NEBBIA_DEW），霧的預渲染不看玻璃。
 */
export const nebbiaSceneShaders = (scene: NebbiaWindowScene, glass: NebbiaGlass = 'rain') => {
    const dew = glass === 'dew';
    if (scene === 'aquarium') return { fog: fogFs(AQUA_UNIFORMS), main: MAIN_FS(true, AQUA_UNIFORMS, dew), mainFallback: MAIN_FS(false, AQUA_UNIFORMS, dew) };
    if (dew) return { fog: NEBBIA_FOG_FS, main: MAIN_FS(true, SCENE_UNIFORMS, true), mainFallback: MAIN_FS(false, SCENE_UNIFORMS, true) };
    return { fog: NEBBIA_FOG_FS, main: NEBBIA_MAIN_FS, mainFallback: NEBBIA_MAIN_FALLBACK_FS };
};

// 水珠精靈：例項化四邊形畫進水珠紋理，混合方式同 raindrop-fx 的 "smoother"
export const NEBBIA_SPRITE_VS = /* glsl */ `#version 300 es
in vec2 aCorner; in vec4 aRect; in vec2 aParam;
uniform vec2 uView;
out vec2 vUV; out float vSize; out float vAlpha;
void main() {
  vec2 p = aRect.xy + (aCorner - 0.5) * aRect.zw;
  vUV = aCorner; vSize = aParam.x; vAlpha = aParam.y;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, p.y / uView.y * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NEBBIA_SPRITE_FS = /* glsl */ `#version 300 es
precision mediump float;
uniform sampler2D uSprite;
in vec2 vUV; in float vSize; in float vAlpha; out vec4 o;
void main() {
  vec4 c = texture(uSprite, vUV);
  c.a *= vAlpha;
  o = vec4(c.rg * c.a, vSize * c.a, c.a);
}`;
