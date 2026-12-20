import * as THREE from 'three';
import { compileInto } from '../programWarmup';

// src/components/visualizer/machi/engine/fx/reflection.ts
// 水窪裡的倒影：把正交鏡頭按地面（y = planeY）映象，只渲染 REFLECT 圖層上的亮東西（招牌、燈箱、天花燈、
// 燈頭、販賣機、只在倒影裡出現的“櫥窗光”）到半解析度的 HDR 貼圖；溼路面的著色器按 textureMatrix 投影取樣。
// 暗的牆和地本來就映不出什麼，不畫它們，倒影一幀只多十幾個 draw call。

/** 只在倒影裡出現、或者主畫面和倒影都要出現的圖層。 */
export const MACHI_REFLECT_LAYER = 1;

export class MachiReflection {
    readonly target: THREE.WebGLRenderTarget;
    readonly textureMatrix = new THREE.Matrix4();
    private readonly mirror = new THREE.OrthographicCamera();
    private readonly up = new THREE.Vector3();
    private readonly lookTarget = new THREE.Vector3();
    private readonly forward = new THREE.Vector3();
    private scale: number;

    /** 映象平面的高度（換場景時由場景給）。 */
    planeY: number;

    constructor(planeY: number, scale: number) {
        this.planeY = planeY;
        this.scale = scale;
        // 帶 mipmap：溼路面按粗糙度取糊一點的那一級，倒影不至於像鏡子。
        this.target = new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            depthBuffer: true,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
        });
        this.target.texture.name = 'machi:reflection';
        this.mirror.layers.set(MACHI_REFLECT_LAYER);
    }

    setSize(width: number, height: number) {
        this.target.setSize(Math.max(1, Math.round(width * this.scale)), Math.max(1, Math.round(height * this.scale)));
    }

    setScale(scale: number, width: number, height: number) {
        this.scale = scale;
        this.setSize(width, height);
    }

    /**
     * 預編倒影那一遍的著色器（programWarmup.ts）：只編映象鏡頭看得到的 REFLECT 圖層，燈也只取這一層的
     * （所以是另一套變體），霧和天空像真正畫時一樣先摘掉。
     */
    compile(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
        const background = scene.background;
        const fog = scene.fog;
        scene.background = null;
        scene.fog = null;
        try {
            compileInto(renderer, this.target, scene, this.mirror, scene, object => object.layers.test(this.mirror.layers));
        } finally {
            scene.background = background;
            scene.fog = fog;
        }
    }

    /** 跟著主鏡頭更新映象鏡頭和投影矩陣，再把 REFLECT 圖層畫進貼圖。 */
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera) {
        const y = this.planeY;
        this.mirror.left = camera.left;
        this.mirror.right = camera.right;
        this.mirror.top = camera.top;
        this.mirror.bottom = camera.bottom;
        this.mirror.near = camera.near;
        this.mirror.far = camera.far;
        this.mirror.zoom = camera.zoom;
        this.mirror.updateProjectionMatrix();
        this.mirror.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z);
        camera.getWorldDirection(this.forward);
        this.lookTarget.copy(camera.position).add(this.forward);
        this.lookTarget.y = 2 * y - this.lookTarget.y;
        this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
        this.up.y = -this.up.y;
        this.mirror.up.copy(this.up);
        this.mirror.lookAt(this.lookTarget);
        this.mirror.updateMatrixWorld();
        this.textureMatrix.set(
            0.5, 0, 0, 0.5,
            0, 0.5, 0, 0.5,
            0, 0, 0.5, 0.5,
            0, 0, 0, 1,
        ).multiply(this.mirror.projectionMatrix).multiply(this.mirror.matrixWorldInverse);

        const background = scene.background;
        const fog = scene.fog;
        const previousTarget = renderer.getRenderTarget();
        const previousClear = renderer.getClearColor(new THREE.Color());
        const previousAlpha = renderer.getClearAlpha();
        const shadowAuto = renderer.shadowMap.autoUpdate;
        scene.background = null;
        scene.fog = null;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(this.target);
        renderer.setClearColor(0x000000, 1);
        renderer.clear();
        renderer.render(scene, this.mirror);
        renderer.setRenderTarget(previousTarget);
        renderer.setClearColor(previousClear, previousAlpha);
        renderer.shadowMap.autoUpdate = shadowAuto;
        scene.background = background;
        scene.fog = fog;
    }

    dispose() {
        this.target.dispose();
    }
}
