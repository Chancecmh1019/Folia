import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MachiCameraView } from '../types';

// src/components/visualizer/machi/engine/camera.ts
// 町景的鏡頭：正交投影的斜俯視。縮放 1 時按視口把場景給的構圖點（底座、最高的招牌……）都框進去，並給底部字幕讓出一點；
// 預設構圖再拉近到場景給的縮放，目標點往上挪，保住畫面上沿的招牌，裁掉的是畫面下沿離鏡頭最近的底座角。
// 可以拖拽旋轉、滾輪 / 雙指縮放、右鍵 / 雙指沿地面平移（OrbitControls，限方位角預設視角 ±75°、俯角 20°–70°，
// 平移不出底座太遠）。預設視角下鬆手約 8 秒後緩回預設構圖；自定義視角（相對預設構圖的轉角、俯仰、縮放倍數、平移）
// 是鏡頭的靜止位置：鬆手就停在那裡，等鏡頭停穩後報給外面存起來。開著運鏡時，鏡頭在靜止位置附近緩慢地轉、推拉、平移
// （幾道週期互不成倍數的慢正弦，按氛圍時間走，隨歌曲暫停）；一拖就停，鏡頭回到靜止位置後再慢慢接著走。

const DEG = Math.PI / 180;

/** 拖拽的範圍與閒置回正（三個場景一樣）。 */
export const MACHI_CAMERA_LIMITS = {
    azimuthRange: 75 * DEG,
    minElevation: 20 * DEG,
    maxElevation: 70 * DEG,
    minZoom: 0.75,
    maxZoom: 3.6,
    /** 目標點沿地面平移的上限（米，按預設朝向的左右、前後各算）。 */
    pan: 5,
    idleReturnSeconds: 8,
} as const;

/** 運鏡從靜止到全幅（或關掉後回到靜止位置）用的秒數（真即時間）。 */
const DRIFT_RAMP_SECONDS = 4;

/** 運鏡在 time 秒（氛圍時間）時相對靜止位置的偏移：轉角、俯仰（度）、縮放倍數、左右與前後平移（米）。 */
export const resolveMachiDrift = (time: number): MachiCameraView => {
    const wave = (period: number, phase: number) => Math.sin((time / period) * Math.PI * 2 + phase);
    return {
        azimuth: 15 * wave(67, 0) + 5 * wave(29, 1.3),
        elevation: 4 * wave(47, 0.7),
        zoom: Math.exp(0.08 * wave(41, 2.1)),
        panX: 0.45 * wave(53, 0.4),
        panZ: 0.3 * wave(71, 2.6),
    };
};

export interface MachiView {
    azimuth: number;
    elevation: number;
    zoom: number;
}

/** 場景給的取景：要框進去的點與預設視角（方位角按 three 的球座標，從 +z 轉向 +x）。 */
export interface MachiCameraFraming {
    points: THREE.Vector3[];
    view: MachiView;
}

/** 構圖留白（佔畫面的比例）與給字幕讓出的下沿。 */
const MARGIN = 0.02;
const SUBTITLE_RESERVE = 0.05;
const CAMERA_DISTANCE = 60;
/** 預設縮放下裝不下時，多出來的高度這麼多從下沿裁（其餘從上沿）。 */
const CROP_FROM_BOTTOM = 0.85;

const orbitDirection = (azimuth: number, elevation: number) => new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const sameView = (a: MachiCameraView | null, b: MachiCameraView | null) => (
    a === b || (!!a && !!b && Math.abs(a.azimuth - b.azimuth) < 1e-4 && Math.abs(a.elevation - b.elevation) < 1e-4
        && Math.abs(a.zoom - b.zoom) < 1e-5 && Math.abs(a.panX - b.panX) < 1e-4 && Math.abs(a.panZ - b.panZ) < 1e-4)
);

export class MachiCamera {
    readonly camera: THREE.OrthographicCamera;
    private controls: OrbitControls | null = null;
    /** 預設構圖的目標點，與鏡頭此刻繞著轉的目標點（預設目標點 + 平移）。 */
    private readonly base = new THREE.Vector3();
    private readonly target = new THREE.Vector3();
    private framing: MachiCameraFraming = { points: [new THREE.Vector3()], view: { azimuth: 45 * DEG, elevation: 31 * DEG, zoom: 1 } };
    /** 構圖點投影包圍盒的中心（縮放 1 時的目標點）與鏡頭平面的“上”方向。 */
    private readonly fitCenter = new THREE.Vector3();
    private readonly fitUp = new THREE.Vector3();
    /** 預設構圖：半高（縮放 1 時）。 */
    private halfHeight = 8;
    /** 構圖點投影的半寬、半高（縮放 1 時）。 */
    private fitHalf = { width: 9, height: 7 };
    private aspect = 16 / 9;
    /** 自定義視角（相對預設構圖）；null 是預設視角。 */
    private custom: MachiCameraView | null = null;
    private interacting = false;
    private idleSince = 0;
    private returning = false;
    /** 自定義視角下鬆了手：等阻尼停穩再報。 */
    private commitPending = false;
    private readonly spherical = new THREE.Spherical();
    /** 運鏡：開沒開、走到哪了（氛圍時間）、此刻的幅度（0 靜止位置，1 全幅）。 */
    private motion = false;
    private motionSpeed = 1;
    private motionTime = 0;
    private motionWeight = 0;
    /** 鏡頭有變化、需要補一幀（暫停時按需渲染用）。 */
    needsRender = true;
    /** 自定義視角下拖動停穩了：新視角（相對預設構圖）交給外面存。 */
    onCommit: ((view: MachiCameraView) => void) | null = null;
    /** 鏡頭被拖動了：暫停時渲染迴圈睡著，要叫醒它。 */
    onWake: (() => void) | null = null;

    constructor() {
        this.camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 200);
        this.camera.name = 'Camera';
    }

    /** 預設視角（回正、除錯鉤子用）。 */
    get defaultView(): MachiView {
        return this.framing.view;
    }

    /** 換場景：新的構圖點與預設視角、這個場景的自定義視角（null 是預設構圖），鏡頭直接擺到靜止位置。 */
    setFraming(framing: MachiCameraFraming, custom: MachiCameraView | null) {
        this.framing = framing;
        this.custom = custom;
        this.interacting = false;
        this.returning = false;
        this.commitPending = false;
        this.idleSince = 0;
        this.fitDefault();
        this.applyLimits();
        this.settle();
    }

    /** 開關運鏡：開了從靜止位置慢慢走起來，關了慢慢回到靜止位置。speed 是快慢的倍數（只改往後走的快慢，不跳）。 */
    setMotion(motion: boolean, speed = 1) {
        this.motionSpeed = speed;
        if (motion === this.motion) return;
        this.motion = motion;
        this.needsRender = true;
    }

    /**
     * 換視角設定：自定義視角（相對預設構圖）或 null（預設構圖）。從預設切到自定義時，要是剛拖過、還沒回正，
     * 就把此刻的視角當成自定義視角（拖到想要的地方再點“固定”）。
     */
    setCustom(view: MachiCameraView | null) {
        if (sameView(view, this.custom)) return;
        const adopt = view !== null && this.custom === null && this.controls !== null && (this.idleSince > 0 || this.returning);
        this.custom = view;
        this.returning = false;
        this.idleSince = 0;
        this.commitPending = false;
        if (adopt) {
            this.custom = this.offset();
            this.onCommit?.(this.custom);
            return;
        }
        if (this.interacting) return;
        if (view === null && this.controls) {
            // 回到預設構圖：緩回去。
            this.returning = true;
            this.needsRender = true;
            return;
        }
        this.settle();
    }

    /** 按預設朝向把構圖點投到鏡頭平面上，求目標點和半高。 */
    private fitDefault() {
        const { view } = this.framing;
        const direction = orbitDirection(view.azimuth, view.elevation);
        const forward = direction.clone().negate();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        let minR = Infinity; let maxR = -Infinity; let minU = Infinity; let maxU = -Infinity;
        this.framing.points.forEach(point => {
            const r = point.dot(right);
            const u = point.dot(up);
            minR = Math.min(minR, r); maxR = Math.max(maxR, r);
            minU = Math.min(minU, u); maxU = Math.max(maxU, u);
        });
        const centerR = (minR + maxR) / 2;
        const centerU = (minU + maxU) / 2;
        // 目標點放在投影包圍盒中心（沿視線方向的位置無所謂，正交投影只看垂直於視線的平面）。
        this.fitUp.copy(up);
        this.fitCenter.copy(right.multiplyScalar(centerR)).add(up.clone().multiplyScalar(centerU));
        this.fitHalf = { width: (maxR - minR) / 2, height: (maxU - minU) / 2 };
        this.applyFrustum();
    }

    /**
     * 視口變了：按寬高比取能裝下構圖的半高，再給字幕讓出下沿。預設縮放下豎向裝不下的部分大多從下沿裁，
     * 所以目標點往上挪（只在豎向是瓶頸時；橫向是瓶頸的豎屏視口豎向本來有富餘）。平移量留著。
     */
    private applyFrustum() {
        const usable = 1 - MARGIN * 2 - SUBTITLE_RESERVE;
        const halfHeight = Math.max(this.fitHalf.height, this.fitHalf.width / this.aspect) / usable;
        this.halfHeight = halfHeight;
        const overflow = Math.max(0, this.fitHalf.height / usable - halfHeight / this.framing.view.zoom);
        const view = this.view();
        const pan = this.target.clone().sub(this.base);
        this.base.copy(this.fitCenter).addScaledVector(this.fitUp, overflow * (CROP_FROM_BOTTOM - 0.5) * 2);
        this.place(view, this.base.clone().add(pan));
        const shift = halfHeight * SUBTITLE_RESERVE;
        this.camera.left = -halfHeight * this.aspect;
        this.camera.right = halfHeight * this.aspect;
        this.camera.top = halfHeight - shift;
        this.camera.bottom = -halfHeight - shift;
        this.camera.updateProjectionMatrix();
        this.needsRender = true;
    }

    setAspect(width: number, height: number) {
        const aspect = width / Math.max(1, height);
        if (Math.abs(aspect - this.aspect) < 1e-4) return;
        this.aspect = aspect;
        this.applyFrustum();
    }

    /** 預設朝向的“右”與“往裡”（都在地面上）：平移按它們算，換了視角平移的意思不變。 */
    private axes() {
        const azimuth = this.framing.view.azimuth;
        return {
            right: new THREE.Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth)),
            back: new THREE.Vector3(-Math.sin(azimuth), 0, -Math.cos(azimuth)),
        };
    }

    /** 靜止時的視角：預設構圖，或預設構圖加上自定義的轉角、俯仰、縮放倍數。 */
    private restView(): MachiView {
        const home = this.framing.view;
        const custom = this.custom;
        if (!custom) return home;
        return {
            azimuth: home.azimuth + custom.azimuth * DEG,
            elevation: clamp(home.elevation + custom.elevation * DEG, MACHI_CAMERA_LIMITS.minElevation, MACHI_CAMERA_LIMITS.maxElevation),
            zoom: clamp(home.zoom * custom.zoom, MACHI_CAMERA_LIMITS.minZoom, MACHI_CAMERA_LIMITS.maxZoom),
        };
    }

    /** 靜止時的目標點：預設目標點加上自定義平移（再加上運鏡的平移，一起夾在平移範圍裡）。 */
    private restTarget(extraX = 0, extraZ = 0) {
        const custom = this.custom;
        if (!custom && extraX === 0 && extraZ === 0) return this.base.clone();
        const { right, back } = this.axes();
        const limit = MACHI_CAMERA_LIMITS.pan;
        const x = clamp((custom?.panX ?? 0) + extraX, -limit, limit);
        const z = clamp((custom?.panZ ?? 0) + extraZ, -limit, limit);
        return this.base.clone().addScaledVector(right, x).addScaledVector(back, z);
    }

    /** 擺到靜止位置，開著運鏡就疊上此刻的運鏡偏移（按幅度）。轉角、俯仰、縮放都夾在拖拽的範圍裡。 */
    private settle() {
        const rest = this.restView();
        // 幅度按 smoothstep 緩起緩停。
        const weight = this.motionWeight * this.motionWeight * (3 - 2 * this.motionWeight);
        if (weight <= 0) {
            this.place(rest, this.restTarget());
            return;
        }
        const drift = resolveMachiDrift(this.motionTime);
        const home = this.framing.view.azimuth;
        const range = MACHI_CAMERA_LIMITS.azimuthRange;
        // 拉得越近，平移在畫面上顯得越大：按相對預設構圖的縮放收一收。
        const panScale = weight * Math.min(1, this.framing.view.zoom / rest.zoom);
        this.place({
            azimuth: clamp(rest.azimuth + drift.azimuth * DEG * weight, home - range, home + range),
            elevation: clamp(rest.elevation + drift.elevation * DEG * weight, MACHI_CAMERA_LIMITS.minElevation, MACHI_CAMERA_LIMITS.maxElevation),
            zoom: clamp(rest.zoom * drift.zoom ** weight, MACHI_CAMERA_LIMITS.minZoom, MACHI_CAMERA_LIMITS.maxZoom),
        }, this.restTarget(drift.panX * panScale, drift.panZ * panScale));
    }

    /** 此刻的視角，相對預設構圖（自定義視角存的就是它）。 */
    offset(): MachiCameraView {
        const home = this.framing.view;
        const view = this.view();
        const pan = this.target.clone().sub(this.base);
        const { right, back } = this.axes();
        return {
            azimuth: (view.azimuth - home.azimuth) / DEG,
            elevation: (view.elevation - home.elevation) / DEG,
            zoom: view.zoom / home.zoom,
            panX: pan.dot(right),
            panZ: pan.dot(back),
        };
    }

    /** 擺到某個視角、繞某個目標點。 */
    private place(view: MachiView, target: THREE.Vector3) {
        this.target.copy(target);
        this.controls?.target.copy(target);
        this.camera.position.copy(target).addScaledVector(orbitDirection(view.azimuth, view.elevation), CAMERA_DISTANCE);
        this.camera.zoom = view.zoom;
        this.camera.lookAt(target);
        this.camera.updateProjectionMatrix();
        this.controls?.update();
        this.needsRender = true;
    }

    /** 直接擺到某個視角，目標點不變（除錯鉤子用）。 */
    placeAt(view: MachiView) {
        this.place(view, this.target);
    }

    /** 回到靜止位置（除錯鉤子用）。 */
    placeAtRest() {
        this.settle();
    }

    /** 當前視角。 */
    view(): MachiView {
        this.spherical.setFromVector3(this.camera.position.clone().sub(this.target));
        return { azimuth: this.spherical.theta, elevation: Math.PI / 2 - this.spherical.phi, zoom: this.camera.zoom };
    }

    /** 接上拖拽：限角、阻尼、縮放上下限；右鍵 / 雙指沿地面平移。 */
    attach(element: HTMLElement) {
        if (this.controls) return;
        const controls = new OrbitControls(this.camera, element);
        // 放在場景裡（影廳的熒幕上）時，在這裡拖動只轉町景的鏡頭，不轉場景的（scenes/engine/sceneSignals.ts）。
        element.setAttribute('data-takes-drag', '');
        controls.target.copy(this.target);
        controls.enablePan = true;
        controls.screenSpacePanning = false;
        controls.panSpeed = 0.8;
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.rotateSpeed = 0.55;
        controls.zoomSpeed = 0.8;
        controls.minPolarAngle = Math.PI / 2 - MACHI_CAMERA_LIMITS.maxElevation;
        controls.maxPolarAngle = Math.PI / 2 - MACHI_CAMERA_LIMITS.minElevation;
        controls.minZoom = MACHI_CAMERA_LIMITS.minZoom;
        controls.maxZoom = MACHI_CAMERA_LIMITS.maxZoom;
        controls.addEventListener('start', this.onStart);
        controls.addEventListener('end', this.onEnd);
        controls.addEventListener('change', this.onChange);
        this.controls = controls;
        this.applyLimits();
        controls.update();
    }

    /** 方位角限在預設視角兩側。 */
    private applyLimits() {
        if (!this.controls) return;
        this.controls.minAzimuthAngle = this.framing.view.azimuth - MACHI_CAMERA_LIMITS.azimuthRange;
        this.controls.maxAzimuthAngle = this.framing.view.azimuth + MACHI_CAMERA_LIMITS.azimuthRange;
    }

    private readonly onStart = () => {
        this.interacting = true;
        // 鏡頭交給拖拽：運鏡停在這裡，回到靜止位置後從 0 幅度重新走起來。
        this.motionWeight = 0;
        this.returning = false;
        this.commitPending = false;
        this.onWake?.();
    };

    private readonly onEnd = () => {
        this.interacting = false;
        if (this.custom) this.commitPending = true;
        else this.idleSince = performance.now();
    };

    private readonly onChange = () => {
        this.target.copy(this.controls!.target);
        this.needsRender = true;
        this.onWake?.();
    };

    /** 平移不出範圍：目標點按預設朝向的左右、前後各夾在 ±pan 米里，鏡頭跟著挪同樣的量。 */
    private clampPan() {
        const controls = this.controls!;
        const pan = controls.target.clone().sub(this.base);
        const { right, back } = this.axes();
        const limit = MACHI_CAMERA_LIMITS.pan;
        const x = pan.dot(right);
        const z = pan.dot(back);
        if (Math.abs(x) <= limit && Math.abs(z) <= limit && Math.abs(pan.y) < 1e-6) return;
        const next = this.base.clone().addScaledVector(right, clamp(x, -limit, limit)).addScaledVector(back, clamp(z, -limit, limit));
        this.camera.position.add(next.clone().sub(controls.target));
        controls.target.copy(next);
        this.target.copy(next);
    }

    /** 鏡頭停在靜止位置上（沒在拖、沒在回正、沒在等報新視角、也沒在等閒置回正）：運鏡只在這時走。 */
    private get still() {
        return !this.interacting && !this.returning && !this.commitPending && this.idleSince === 0;
    }

    /** 運鏡的幅度還在升降（開了正在走起來，或關了正在回去）。 */
    private get ramping() {
        return this.motion ? this.still && this.motionWeight < 1 : this.motionWeight > 0;
    }

    /** 鏡頭還在動（阻尼、回正、等著報新視角、運鏡幅度在升降）：暫停時也要繼續出幀。 */
    get busy() {
        return this.interacting || this.returning || this.commitPending || this.needsRender || this.ramping;
    }

    /**
     * 每幀推進：阻尼、閒置回正（只在預設視角下）、運鏡、自定義視角下停穩後報新視角。realDelta 是真即時間（鏡頭屬於介面，
     * 不隨歌曲暫停，運鏡幅度的升降也按它）；ambientDelta 是氛圍時間，運鏡按它走，歌曲暫停時停住。
     */
    update(realDelta: number, ambientDelta: number) {
        const controls = this.controls;
        // 預覽不接拖拽，只有運鏡。
        if (!controls) {
            this.stepMotion(realDelta, ambientDelta);
            return;
        }
        const home = this.framing.view;
        if (!this.custom && !this.interacting && !this.returning && this.idleSince > 0 && performance.now() - this.idleSince > MACHI_CAMERA_LIMITS.idleReturnSeconds * 1000) {
            const view = this.view();
            const off = Math.abs(view.azimuth - home.azimuth) + Math.abs(view.elevation - home.elevation) + Math.abs(view.zoom - home.zoom) + this.target.distanceTo(this.base);
            this.returning = off > 1e-3;
            this.idleSince = 0;
        }
        if (this.returning) {
            const view = this.view();
            const rest = this.restView();
            const k = 1 - Math.exp(-realDelta * 1.6);
            const next = {
                azimuth: view.azimuth + (rest.azimuth - view.azimuth) * k,
                elevation: view.elevation + (rest.elevation - view.elevation) * k,
                zoom: view.zoom + (rest.zoom - view.zoom) * k,
            };
            const restTarget = this.restTarget();
            const target = this.target.clone().lerp(restTarget, k);
            const done = Math.abs(next.azimuth - rest.azimuth) < 2e-4 && Math.abs(next.elevation - rest.elevation) < 2e-4
                && Math.abs(next.zoom - rest.zoom) < 2e-4 && target.distanceTo(restTarget) < 2e-3;
            this.place(done ? rest : next, done ? restTarget : target);
            if (done) this.returning = false;
        }
        this.stepMotion(realDelta, ambientDelta);
        this.clampPan();
        const moved = controls.update();
        if (moved) this.target.copy(controls.target);
        if (this.commitPending && !this.interacting && !moved) {
            this.commitPending = false;
            this.custom = this.offset();
            this.onCommit?.(this.custom);
        }
    }

    /** 運鏡：鏡頭停在靜止位置上時，幅度慢慢升到 1（關了就降回 0），按氛圍時間走；別的時候幅度歸零，交給拖拽和回正。 */
    private stepMotion(realDelta: number, ambientDelta: number) {
        if (!this.still) {
            this.motionWeight = 0;
            return;
        }
        if (this.motion) this.motionTime += ambientDelta * this.motionSpeed;
        const weight = this.motionWeight;
        const step = realDelta / DRIFT_RAMP_SECONDS;
        this.motionWeight = this.motion ? Math.min(1, weight + step) : Math.max(0, weight - step);
        // 幅度在 0 上不動就不用擺（預設視角的閒置、自定義視角都不受打擾）；從有到無那一幀還要擺回靜止位置。
        if (weight > 0 || this.motionWeight > 0) {
            if (this.motionWeight !== weight || (this.motion && ambientDelta > 0)) this.settle();
        }
    }

    /** 渲染後清掉“要補幀”的標記。 */
    rendered() {
        this.needsRender = false;
    }

    /** 鏡頭到目標點的距離（畫面中心的深度）。 */
    get focusDistance() {
        return this.camera.position.distanceTo(this.target);
    }

    /** 某一點沿視線的深度（對焦在場景裡某個東西上時用）。 */
    depthOf(point: THREE.Vector3) {
        const forward = this.target.clone().sub(this.camera.position).normalize();
        return point.clone().sub(this.camera.position).dot(forward);
    }

    get frustumHalfHeight() {
        return this.halfHeight / this.camera.zoom;
    }

    dispose() {
        if (!this.controls) return;
        this.controls.removeEventListener('start', this.onStart);
        this.controls.removeEventListener('end', this.onEnd);
        this.controls.removeEventListener('change', this.onChange);
        this.controls.domElement?.removeAttribute('data-takes-drag');
        this.controls.dispose();
        this.controls = null;
    }
}
