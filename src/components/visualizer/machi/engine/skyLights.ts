import * as THREE from 'three';
import { MACHI_DAYLIGHT } from './environment';
import type { MachiColorBlend } from './materials';

// src/components/visualizer/machi/engine/skyLights.ts
// 三個場景共用的天光：半球光（天、地兩色）與一盞平行光（夜裡是月光，黃昏是低低的橙色太陽，白天是高處的太陽），
// 平行光投柔和陰影。方向與強度隨環境走；陰影圖只在需要時重畫（建場景、開關門、太陽轉過了一點）。
// 場景自己的燈（店內、路燈、罩棚燈……）由場景掛。

/** 夜、黃昏、白天三個方向（指向光源）。黃昏的太陽從左前方低低地照過來，正面被染成暖色、影子往後右拉長。 */
const DIRECTIONS = {
    night: new THREE.Vector3(-6.5, 14, -5).normalize(),
    dusk: new THREE.Vector3(-11, 5.5, 6).normalize(),
    day: new THREE.Vector3(-6, 16, 8).normalize(),
};
const LIGHT_DISTANCE = 17;
/** 太陽方向變過這麼多（單位向量的差）就重畫一次陰影圖。 */
const SHADOW_REDRAW_STEP = 0.012;

export interface MachiSkyLightFrame {
    daylight: number;
    sunIntensity: number;
    hemiIntensity: number;
    /** 閃電：天光和月光一下子亮起來（0..1）。 */
    flash: number;
}

export class MachiSkyLights {
    readonly group = new THREE.Group();
    readonly moon: THREE.DirectionalLight;
    private readonly hemi: THREE.HemisphereLight;
    private readonly direction = new THREE.Vector3().copy(DIRECTIONS.night);
    private readonly shadowDirection = new THREE.Vector3().copy(DIRECTIONS.night);

    constructor(private readonly blend: MachiColorBlend, shadowMapSize: number) {
        this.group.name = 'SkyLights';
        this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 2.1);
        this.hemi.name = 'Lights/hemi';

        this.moon = new THREE.DirectionalLight(0xffffff, 1.35);
        this.moon.name = 'Lights/moon';
        this.moon.position.copy(this.direction).multiplyScalar(LIGHT_DISTANCE);
        this.moon.target.position.set(0, 0, 0);
        // shadowMapSize 為 0 是不投陰影（畫質）。
        this.moon.castShadow = shadowMapSize > 0;
        this.moon.shadow.mapSize.setScalar(shadowMapSize > 0 ? shadowMapSize : 1024);
        const shadowCamera = this.moon.shadow.camera;
        shadowCamera.left = -9.5;
        shadowCamera.right = 9.5;
        shadowCamera.top = 9.5;
        shadowCamera.bottom = -9.5;
        shadowCamera.near = 1;
        shadowCamera.far = 40;
        this.moon.shadow.bias = -0.0006;
        this.moon.shadow.normalBias = 0.025;
        this.moon.shadow.radius = 3;
        this.moon.shadow.autoUpdate = false;
        this.group.add(this.hemi, this.moon, this.moon.target);
        this.sync();
    }

    /** 顏色（插值後的、按環境推出來的）寫回。 */
    sync() {
        this.hemi.color.copy(this.blend.get('hemiSky'));
        this.hemi.groundColor.copy(this.blend.get('hemiGround'));
        this.moon.color.copy(this.blend.get('moon'));
    }

    /** 每幀：方向在夜、黃昏、白天之間插值，強度乘上閃電。太陽轉過了一點就重畫陰影圖。 */
    update(frame: MachiSkyLightFrame) {
        const d = frame.daylight;
        if (d <= MACHI_DAYLIGHT.dusk) this.direction.lerpVectors(DIRECTIONS.night, DIRECTIONS.dusk, d / MACHI_DAYLIGHT.dusk);
        else this.direction.lerpVectors(DIRECTIONS.dusk, DIRECTIONS.day, (d - MACHI_DAYLIGHT.dusk) / (1 - MACHI_DAYLIGHT.dusk));
        this.direction.normalize();
        this.moon.position.copy(this.direction).multiplyScalar(LIGHT_DISTANCE);
        if (this.direction.distanceTo(this.shadowDirection) > SHADOW_REDRAW_STEP) {
            this.shadowDirection.copy(this.direction);
            this.invalidateShadows();
        }
        this.hemi.intensity = frame.hemiIntensity * (1 + 1.5 * frame.flash);
        this.moon.intensity = frame.sunIntensity * (1 + 1.2 * frame.flash);
    }

    /** 下一幀重畫陰影圖。 */
    invalidateShadows() {
        this.moon.shadow.needsUpdate = true;
    }

    /** 太陽方向停在中間值上時，補一次精確的陰影。 */
    settleShadows() {
        if (this.direction.equals(this.shadowDirection)) return;
        this.shadowDirection.copy(this.direction);
        this.invalidateShadows();
    }

    /** 0 是不投陰影（畫質裡關了陰影；會重編一次著色器，只在改設定時發生）。 */
    setShadowMapSize(size: number) {
        const cast = size > 0;
        if (this.moon.castShadow !== cast) {
            this.moon.castShadow = cast;
            this.invalidateShadows();
        }
        if (!cast || this.moon.shadow.mapSize.x === size) return;
        this.moon.shadow.mapSize.set(size, size);
        this.moon.shadow.map?.dispose();
        this.moon.shadow.map = null;
        this.invalidateShadows();
    }

    dispose() {
        this.moon.shadow.map?.dispose();
    }
}
