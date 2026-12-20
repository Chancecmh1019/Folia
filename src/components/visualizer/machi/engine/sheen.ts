import * as THREE from 'three';
import type { MachiSnowUniforms } from './snow';

// src/components/visualizer/machi/engine/sheen.ts
// 高光：卡通材質本來只有漫反射。這裡在每盞燈的光照里加一塊高光，亮度跟材質的光澤和溼度走：車漆、玻璃、金屬亮，
// 牆幾乎沒有；下雨時整個場景變“滑”，路面在路燈、螢幕底下照出一塊塊亮斑。不多畫任何東西，只是每盞燈多算幾步。
// 點光與聚光給一塊硬邊的亮斑加一圈柔光（卡通的高光）；平行光（月光、太陽）只給柔光：正交鏡頭下一整塊平面對平行光的
// 角度處處一樣，硬邊的亮斑會整片一起亮、一起滅。屋頂下面（積雪那份屋頂範圍）不算溼。
// 必須在 injectMachiSnow 之後注入：用到它的世界座標與屋頂判斷。

/** 光澤：乾的時候、溼透時。 */
export type MachiGloss = readonly [dry: number, wet: number];

export const MACHI_GLOSS = {
    /** 牆、木頭、布：溼了才有一點。 */
    matte: [0, 0.16],
    /** 車漆、販賣機、點唱機的烤漆。 */
    paint: [0.3, 0.65],
    glass: [0.45, 0.8],
    chrome: [0.5, 0.85],
    metal: [0.16, 0.42],
    /** 路面、白線、屋面：乾的時候幾乎沒有，溼了最亮。 */
    ground: [0.03, 0.85],
} as const satisfies Record<string, MachiGloss>;

const PAINT_KEYS = /^(car|taxiBody|truckCab|truckBox|vendingBody|pumpBody|fridgeBody|jukebox|bike|scooter|stool)/;
const GLASS_KEYS = /(glass|Glass|windowDark)/;
const CHROME_KEYS = /^(chrome|mirrorPole)/;
const METAL_KEYS = /^(metal|darkMetal|pole|motelPole|antenna|tank|canopyColumn|acUnit|ac$|pipe|wire|signBox|screenFrame|cage|drain)/;
const GROUND_KEYS = /^(asphalt|roadPaint|curb|roofTar|roof$|canopyTop|slab)/;

/** 按調色盤顏色鍵猜材質的光澤。 */
export const machiGlossFor = (key: string): MachiGloss => {
    if (PAINT_KEYS.test(key)) return MACHI_GLOSS.paint;
    if (GLASS_KEYS.test(key)) return MACHI_GLOSS.glass;
    if (CHROME_KEYS.test(key)) return MACHI_GLOSS.chrome;
    if (METAL_KEYS.test(key)) return MACHI_GLOSS.metal;
    if (GROUND_KEYS.test(key)) return MACHI_GLOSS.ground;
    return MACHI_GLOSS.matte;
};

const PARS = /* glsl */ `
uniform vec2 uMachiGloss;
uniform float uMachiWet;
// 點光、聚光在前，平行光在後：進平行光那段之前改成 0（見下面對 lights_fragment_begin 的改動）。
float machiLocalLight = 1.0;
void RE_Direct_Machi( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
    RE_Direct_Toon( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    float wet = uMachiWet * (1.0 - machiSheltered(vMachiWorld));
    float gloss = mix(uMachiGloss.x, uMachiGloss.y, wet);
    if (gloss > 0.001) {
        vec3 halfDir = normalize(directLight.direction + geometryViewDir);
        float nh = saturate(dot(geometryNormal, halfDir));
        // 越溼越亮、越集中。燈離得很近時光很強，高光按亮度壓一壓，不至於一片死白。
        float soft = pow(nh, mix(14.0, 40.0, wet)) * 0.4;
        float core = smoothstep(mix(0.955, 0.975, wet), mix(0.968, 0.985, wet), nh) * machiLocalLight;
        vec3 color = directLight.color / (1.0 + dot(directLight.color, vec3(0.3333)) * 0.8);
        reflectedLight.directDiffuse += color * gloss * (soft * mix(0.5, 1.0, machiLocalLight) + core);
    }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Machi
`;

const DIRECTIONAL = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';

/** 把高光注入一個卡通材質的著色器（在 injectMachiSnow 之後調）。 */
export const injectMachiSheen = (shader: THREE.WebGLProgramParametersWithUniforms, uniforms: MachiSnowUniforms, gloss: MachiGloss) => {
    shader.uniforms.uMachiWet = uniforms.uMachiWet;
    shader.uniforms.uMachiGloss = { value: new THREE.Vector2(gloss[0], gloss[1]) };
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_toon_pars_fragment>', `#include <lights_toon_pars_fragment>\n${PARS}`)
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(DIRECTIONAL, `machiLocalLight = 0.0;\n${DIRECTIONAL}`));
};
