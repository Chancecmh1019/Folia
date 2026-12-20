import * as THREE from 'three';
import { MACHI_BEAT } from '../beatFx';
import type { MachiColorBlend, MachiMaterials } from '../materials';
import { injectMachiSheen, MACHI_GLOSS } from '../sheen';
import { injectMachiSnow, type MachiSnowUniforms } from '../snow';

// src/components/visualizer/machi/engine/fx/ground.ts
// 溼路面：瀝青和人行道頂面換成注入了水窪的卡通材質。水窪位置是按 seed 平移的兩層值噪聲；水窪裡壓暗底色、
// 映出天空色與倒影貼圖（按雨點漣漪的法線擾動），水窪外只有一層弱的溼潤反光。漣漪是格子裡隨機生滅的圓環，
// 只用氛圍時鐘，暫停時定格。所有溼面共用一組 uniform。溼度（uWet）隨天氣變：乾的時候沒有水窪、沒有反光；
// 積雪時雪蓋住路面（與卡通材質同一段積雪著色），水窪也被蓋住。
// 智慧動感模式的鼓點漣漪（engine/beatFx.ts）：最多四圈從歌詞屏腳下盪開的環，彎一彎倒影、亮一道環，只在溼的地面上有。

export interface MachiGroundUniforms {
    uTime: { value: number };
    uReflection: { value: THREE.Texture | null };
    uReflectMatrix: { value: THREE.Matrix4 };
    uPuddleOffset: { value: THREE.Vector2 };
    uPuddleAmount: { value: number };
    uRain: { value: number };
    /** 路面溼度 0..1（雨停後慢慢幹）。 */
    uWet: { value: number };
    uSky: { value: THREE.Color };
    uReflectStrength: { value: number };
    /** 鼓點漣漪的圓心（xz）、四圈的年齡（秒）與幅度（0 是沒有這一圈）。 */
    uKickCenter: { value: THREE.Vector2 };
    uKickAge: { value: THREE.Vector4 };
    uKickAmp: { value: THREE.Vector4 };
}

const PARS = /* glsl */ `
uniform float uTime;
uniform sampler2D uReflection;
uniform mat4 uReflectMatrix;
uniform vec2 uPuddleOffset;
uniform float uPuddleAmount;
uniform float uRain;
uniform float uWet;
uniform vec3 uSky;
uniform float uReflectStrength;
uniform float uPuddleBias;
uniform vec2 uKickCenter;
uniform vec4 uKickAge;
uniform vec4 uKickAmp;
varying vec3 vKWorld;

float kHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(kHash(i), kHash(i + vec2(1.0, 0.0)), u.x), mix(kHash(i + vec2(0.0, 1.0)), kHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float kPuddle(vec2 p) {
    float n = kNoise(p * 0.62 + uPuddleOffset) * 0.62 + kNoise(p * 1.7 - uPuddleOffset * 1.3) * 0.38;
    float threshold = mix(0.78, 0.46, uPuddleAmount) + uPuddleBias;
    return smoothstep(threshold, threshold + 0.05, n);
}
// 一層漣漪：每格一個隨機中心的擴散圓環，返回 xz 方向的法線擾動與環的亮度。
vec3 kRippleLayer(vec2 p, float scale, float t, float salt) {
    vec2 q = p * scale;
    vec2 cell = floor(q);
    vec2 center = cell + 0.22 + 0.56 * vec2(kHash(cell + salt), kHash(cell + salt + 7.13));
    float period = 0.75 + 0.9 * kHash(cell + salt + 3.31);
    float phase = fract(t / period + kHash(cell + salt + 11.7));
    float alive = step(kHash(cell + salt + floor(t / period + kHash(cell + salt + 11.7)) * 0.37), uRain);
    vec2 d = q - center;
    float dist = length(d);
    float radius = phase * 0.46;
    float band = 1.0 - smoothstep(0.0, 0.07, abs(dist - radius));
    float fade = (1.0 - phase) * alive;
    float wave = sin((dist - radius) * 48.0) * band * fade;
    return vec3(normalize(d + 1e-4) * wave, band * fade);
}
// 鼓點漣漪的一圈：從 uKickCenter 盪開、越走越寬越淡的環（按剩餘壽命的平方淡），返回 xz 方向的法線擾動與環的亮度。
// 空的一圈年齡是 -1：先夾到 0，smoothstep 的兩端不會倒過來。
vec3 kKick(vec2 p, float age, float amp) {
    float a = max(age, 0.0);
    vec2 d = p - uKickCenter;
    float dist = length(d);
    float radius = a * ${MACHI_BEAT.ripple.speed.toFixed(2)};
    float band = 1.0 - smoothstep(0.0, 0.18 + 0.3 * a, abs(dist - radius));
    float left = clamp(1.0 - a / ${MACHI_BEAT.ripple.life.toFixed(2)}, 0.0, 1.0);
    float fade = amp * left * left * step(0.0, age);
    float wave = sin((dist - radius) * 7.0) * band * fade;
    return vec3(normalize(d + 1e-4) * wave, band * fade);
}
// 倒影取樣：溼路面不是鏡子。燈和字在溼路面上拉成豎著的一道道光（倒影貼圖和畫面同一個朝向，豎向就是 v），
// 橫向只糊一點。rough 0 是水窪（短一點、清楚一點），1 是水窪外的溼膜（長、糊）。
vec3 kReflect(vec2 uv, float rough) {
    float bias = mix(0.6, 1.8, rough);
    float reach = mix(10.0, 26.0, rough) / float(textureSize(uReflection, 0).y);
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = -4; i <= 4; i++) {
        float t = float(i) / 4.0;
        float w = 1.0 - abs(t) * 0.75;
        sum += texture2D(uReflection, uv + vec2(0.0, t * reach), bias).rgb * w;
        total += w;
    }
    // 一盞燈攤成一道光以後不該暗那麼多：按 0.6 倍的權重和歸一，光帶比平均更亮一點。
    return sum / (total * 0.6);
}
// 雨點打在路面上的閃光：約 7cm 一格，格里隨機一點，每隔一陣（雨點打下來）亮一下再暗下去。
float kGlint(vec2 p, float t) {
    vec2 q = p * 14.0;
    vec2 cell = floor(q);
    float h = kHash(cell + 3.7);
    float period = 0.5 + h * 1.1;
    float beat = t / period + h * 7.0;
    float drop = floor(beat);
    vec2 center = cell + 0.2 + 0.6 * vec2(kHash(cell + drop * 0.71), kHash(cell + drop * 1.37 + 9.1));
    float d = length(q - center);
    float aa = fwidth(d) + 1e-4;
    return (1.0 - smoothstep(0.16 - aa, 0.16 + aa, d)) * (1.0 - fract(beat)) * step(0.45, h);
}
`;

const OUTPUT = /* glsl */ `
// 幹且沒下雨時下面整段（水窪、漣漪、倒影取樣、雨點閃光、鼓點漣漪）都乘成 0：直接跳過，路面照常是 outgoingLight。
if (uWet > 0.0 || uRain > 0.0) {
    vec2 kp = vKWorld.xz;
    // 乾的時候沒有水窪；積雪蓋住水窪。
    float puddle = kPuddle(kp) * smoothstep(0.15, 0.85, uWet) * (1.0 - min(1.0, uMachiSnow * 1.5));
    vec3 ripple = kRippleLayer(kp, 2.3, uTime, 0.0) + kRippleLayer(kp, 3.9, uTime * 1.13, 19.0) * 0.7;
    // 鼓點漣漪：溼的地方才有，積雪蓋住就沒有。
    vec3 kick = vec3(0.0);
    if (any(greaterThan(uKickAmp, vec4(0.0)))) {
        kick = kKick(kp, uKickAge.x, uKickAmp.x) + kKick(kp, uKickAge.y, uKickAmp.y)
            + kKick(kp, uKickAge.z, uKickAmp.z) + kKick(kp, uKickAge.w, uKickAmp.w);
        kick *= smoothstep(${MACHI_BEAT.ripple.wet[0].toFixed(2)}, ${MACHI_BEAT.ripple.wet[1].toFixed(2)}, uWet) * (1.0 - min(1.0, uMachiSnow * 1.5));
    }
    vec4 rc = uReflectMatrix * vec4(vKWorld, 1.0);
    // 路面不平：一層低頻的擾動讓倒影的輪廓彎一彎，水窪裡彎得少。
    vec2 wobble = vec2(kNoise(kp * 2.7 + 3.1), kNoise(kp * 2.7 - 11.4)) - 0.5;
    vec2 ruv = rc.xy / rc.w + ripple.xy * mix(0.004, 0.018, puddle) + wobble * mix(0.012, 0.005, puddle) + kick.xy * mix(0.09, 0.15, puddle);
    vec3 reflection = kReflect(ruv, 1.0 - puddle);
    // 燈底下才閃：按這一點受的直射光（含高光）亮度。
    float lit = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
    float glint = kGlint(kp, uTime) * uRain * smoothstep(0.03, 0.4, lit) * (1.0 - min(1.0, uMachiSnow * 1.5));
    // 水窪：壓暗、映天空、映倒影；水窪外：一層溼膜，整片都映得出燈（拉長、糊開）。
    vec3 wet = outgoingLight * mix(1.0, 0.62, uWet) + reflection * uReflectStrength * 0.7 * uWet;
    vec3 pool = outgoingLight * 0.36 + uSky * 0.16 + reflection * uReflectStrength * 1.35 + ripple.z * uSky * 0.6;
    outgoingLight = mix(wet, pool, puddle) + glint * (vec3(lit) * 3.0 + reflection);
    outgoingLight += kick.z * (reflection * uReflectStrength * 3.6 + uSky * 2.4 + 0.24) * mix(0.6, 1.0, puddle);
}
`;

/** 倒影的強度（畫質裡關了倒影時是 0）。 */
const REFLECT_STRENGTH = 0.75;

export class MachiGround {
    readonly uniforms: MachiGroundUniforms = {
        uTime: { value: 0 },
        uReflection: { value: null },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uPuddleOffset: { value: new THREE.Vector2() },
        uPuddleAmount: { value: 0.6 },
        uRain: { value: 0.75 },
        uWet: { value: 1 },
        uSky: { value: new THREE.Color() },
        uReflectStrength: { value: REFLECT_STRENGTH },
        uKickCenter: { value: new THREE.Vector2() },
        uKickAge: { value: new THREE.Vector4(-1, -1, -1, -1) },
        uKickAmp: { value: new THREE.Vector4() },
    };
    readonly asphalt: THREE.MeshToonMaterial;
    readonly concrete: THREE.MeshToonMaterial;

    private readonly gradient: THREE.Texture;

    constructor(materials: MachiMaterials, private readonly blend: MachiColorBlend, private readonly snow: MachiSnowUniforms) {
        this.gradient = materials.gradient;
        this.asphalt = materials.track(this.create('asphalt', 0));
        this.concrete = materials.track(this.create('concrete', 0.08));
    }

    private create(key: 'asphalt' | 'concrete', puddleBias: number) {
        const material = new THREE.MeshToonMaterial({ color: this.blend.get(key), gradientMap: this.gradient });
        material.name = `machi:wet:${key}`;
        material.onBeforeCompile = shader => {
            injectMachiSnow(shader, this.snow);
            injectMachiSheen(shader, this.snow, MACHI_GLOSS.ground);
            Object.assign(shader.uniforms, this.uniforms, { uPuddleBias: { value: puddleBias } });
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vKWorld;')
                .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvKWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>\n${PARS}`)
                .replace('#include <opaque_fragment>', `${OUTPUT}\n#include <opaque_fragment>`);
        };
        material.customProgramCacheKey = () => `machi-wet-${puddleBias}`;
        return material;
    }

    /** 鼓點漣漪：圓心與 rings（[年齡, 幅度] × 4，engine/beatFx.ts 的 resolveMachiDrumRipples）。 */
    setKicks(centerX: number, centerZ: number, rings: Float32Array) {
        this.uniforms.uKickCenter.value.set(centerX, centerZ);
        this.uniforms.uKickAge.value.set(rings[0]!, rings[2]!, rings[4]!, rings[6]!);
        this.uniforms.uKickAmp.value.set(rings[1]!, rings[3]!, rings[5]!, rings[7]!);
    }

    /** 畫質裡關了倒影：倒影貼圖不再更新，路面也不取它（只留溼潤的暗色和天空色）。 */
    setReflections(enabled: boolean) {
        this.uniforms.uReflectStrength.value = enabled ? REFLECT_STRENGTH : 0;
    }

    syncColors() {
        this.asphalt.color.copy(this.blend.get('asphalt'));
        this.concrete.color.copy(this.blend.get('concrete'));
        this.uniforms.uSky.value.copy(this.blend.get('skyBottom'));
    }
}
