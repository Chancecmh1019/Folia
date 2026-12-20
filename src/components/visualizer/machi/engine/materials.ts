import * as THREE from 'three';
import type { MachiPalette } from './palette';
import { injectMachiSheen, MACHI_GLOSS, machiGlossFor, type MachiGloss } from './sheen';
import { injectMachiSnow, type MachiSnowUniforms } from './snow';

// src/components/visualizer/machi/engine/materials.ts
// 町景的材質：剋制的卡通著色（MeshToonMaterial + 4 階漸變圖），自發光件（招牌、燈頭、冰櫃內光）用 MeshBasicMaterial
// 輸出高於 1 的線性色給 bloom 一點餘量。顏色都從調色盤來，換主題時由 MachiColorBlend 插值過去再寫回材質。
// 引擎一份 MachiMaterials（地面、天氣、後處理用的），每個場景建自己的一份（場景拆掉時一起銷燬），共用一個 ColorBlend。
// 卡通材質都注入了積雪（snow.ts），共用一組積雪 uniform。

/** 調色盤攤平後的鍵：調色盤裡的單色鍵、三色條、8 個商品色，加上場景自己的顏色（art）。 */
export type MachiColorKey = string;

export const flattenMachiPalette = (palette: MachiPalette): Record<MachiColorKey, string> => {
    const flat: Record<string, string> = {};
    (Object.keys(palette) as (keyof MachiPalette)[]).forEach(key => {
        const value = palette[key];
        if (typeof value === 'string') flat[key] = value;
    });
    palette.brand.forEach((color, index) => { flat[`brand${index}`] = color; });
    palette.products.forEach((color, index) => { flat[`product${index}`] = color; });
    Object.entries(palette.art).forEach(([key, color]) => { flat[key] = color; });
    return flat;
};

/** 換主題時顏色的插值：每個鍵一對當前 / 目標色，按指數阻尼追過去（與鏡臺的 COLOR_DAMP_RATE 同一個做法）。 */
export class MachiColorBlend {
    private readonly current = new Map<MachiColorKey, THREE.Color>();
    private readonly target = new Map<MachiColorKey, THREE.Color>();
    private settled = true;

    constructor(palette: MachiPalette) {
        Object.entries(flattenMachiPalette(palette)).forEach(([key, value]) => {
            this.current.set(key, new THREE.Color(value));
            this.target.set(key, new THREE.Color(value));
        });
    }

    /** 新目標（換主題、換歌、換場景）。新出現的鍵（換了場景）直接取目標色，不從別處插值過來。 */
    setTarget(palette: MachiPalette, immediate = false) {
        Object.entries(flattenMachiPalette(palette)).forEach(([key, value]) => {
            const target = this.target.get(key) ?? new THREE.Color();
            target.set(value);
            this.target.set(key, target);
            if (immediate || !this.current.has(key)) this.current.set(key, target.clone());
        });
        this.settled = immediate;
    }

    /** 推進插值；返回這一步顏色有沒有變。 */
    step(deltaSeconds: number, rate = 2.4): boolean {
        if (this.settled) return false;
        const k = 1 - Math.exp(-rate * deltaSeconds);
        let moving = false;
        this.current.forEach((color, key) => {
            const target = this.target.get(key)!;
            color.lerp(target, k);
            if (Math.abs(color.r - target.r) + Math.abs(color.g - target.g) + Math.abs(color.b - target.b) > 0.002) moving = true;
            else color.copy(target);
        });
        this.settled = !moving;
        return true;
    }

    /** 由環境推出來的顏色（天空、天光隨時間與天氣變）蓋在調色盤的同名鍵上；raw 讀調色盤本身的值。 */
    private readonly derived = new Map<MachiColorKey, THREE.Color>();

    setDerived(key: MachiColorKey, color: THREE.Color) {
        const held = this.derived.get(key);
        if (held) held.copy(color);
        else this.derived.set(key, color.clone());
    }

    raw(key: MachiColorKey): THREE.Color {
        return this.current.get(key) ?? this.current.get('concrete')!;
    }

    get(key: MachiColorKey): THREE.Color {
        return this.derived.get(key) ?? this.raw(key);
    }
}

/** 自發光件的規格：顏色鍵與亮度倍數（線性空間，> 1 才會被 bloom 輕輕帶出光暈）。 */
export interface MachiGlowSpec {
    key: MachiColorKey;
    level: number;
}

/** 4 階的卡通漸變：暗部不壓死，亮部一刀切，避免塑膠感的連續高光。 */
const createToonGradient = () => {
    const data = new Uint8Array([86, 146, 206, 255]);
    const texture = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
};

export class MachiMaterials {
    readonly gradient = createToonGradient();
    private readonly toons = new Map<MachiColorKey, THREE.MeshToonMaterial>();
    private readonly glows = new Map<string, THREE.MeshBasicMaterial>();
    private readonly glowSpecs = new Map<string, MachiGlowSpec>();
    private readonly glowLevels = new Map<string, number>();
    /** 透明落地玻璃：不寫深度，透過它能看到（也能描到）裡面。 */
    readonly glass: THREE.MeshToonMaterial;
    /** 商品、瓶子、車身這類例項件：白底，顏色走 InstancedMesh 的例項色。 */
    readonly product: THREE.MeshToonMaterial;
    private readonly extra: THREE.Material[] = [];

    /** prefix 是材質名字首：場景的材質帶場景 id，除錯時看得出是誰的。 */
    constructor(private readonly blend: MachiColorBlend, private readonly snow: MachiSnowUniforms, private readonly prefix = 'machi') {
        this.glass = new THREE.MeshToonMaterial({
            color: blend.get('glass'),
            gradientMap: this.gradient,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
        });
        this.glass.name = `${prefix}:glass`;
        this.snowy(this.glass, MACHI_GLOSS.glass);
        this.product = this.snowy(new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: this.gradient }), MACHI_GLOSS.metal);
        this.product.name = `${prefix}:product`;
    }

    /** 給卡通材質注入積雪與高光（外面另建的卡通材質也可以用，比如車身）。gloss 只是 uniform，不分著色器程式。 */
    snowy<T extends THREE.MeshToonMaterial>(material: T, gloss: MachiGloss = MACHI_GLOSS.matte): T {
        material.onBeforeCompile = shader => {
            injectMachiSnow(shader, this.snow);
            injectMachiSheen(shader, this.snow, gloss);
        };
        material.customProgramCacheKey = () => 'machi-snow';
        return material;
    }

    /** 按調色盤顏色鍵上色的卡通材質（'white' 是純白，不跟主題走）。 */
    toon(key: MachiColorKey): THREE.MeshToonMaterial {
        let material = this.toons.get(key);
        if (!material) {
            material = this.snowy(new THREE.MeshToonMaterial({
                color: key === 'white' ? 0xffffff : this.blend.get(key),
                gradientMap: this.gradient,
            }), machiGlossFor(key));
            material.name = `${this.prefix}:${key}`;
            this.toons.set(key, material);
        }
        return material;
    }

    /** 場景登記自己的自發光件規格（建幾何之前）。 */
    defineGlows(specs: Record<string, MachiGlowSpec>) {
        Object.entries(specs).forEach(([role, spec]) => this.glowSpecs.set(role, spec));
    }

    glow(role: string): THREE.MeshBasicMaterial {
        let material = this.glows.get(role);
        if (!material) {
            if (!this.glowSpecs.has(role)) throw new Error(`[Machi] glow role "${role}" is not defined`);
            material = new THREE.MeshBasicMaterial({ color: 0xffffff });
            material.name = `machi:glow:${role}`;
            this.glows.set(role, material);
            this.syncGlow(role, material);
        }
        return material;
    }

    /** 自發光件的亮度調變（閃爍、副歌加亮），1 是常態。 */
    setGlowLevel(role: string, level: number) {
        if (this.glowLevels.get(role) === level) return;
        this.glowLevels.set(role, level);
        const material = this.glows.get(role);
        if (material) this.syncGlow(role, material);
    }

    /** 外面另建的材質（招牌、天氣）交給這裡一起銷燬。 */
    track<T extends THREE.Material>(material: T): T {
        this.extra.push(material);
        return material;
    }

    private syncGlow(role: string, material: THREE.MeshBasicMaterial) {
        const spec = this.glowSpecs.get(role)!;
        material.color.copy(this.blend.get(spec.key)).multiplyScalar(spec.level * (this.glowLevels.get(role) ?? 1));
    }

    /** 插值後的顏色寫回所有材質。 */
    syncColors() {
        this.toons.forEach((material, key) => {
            if (key !== 'white') material.color.copy(this.blend.get(key));
        });
        this.glass.color.copy(this.blend.get('glass'));
        this.glows.forEach((material, role) => this.syncGlow(role, material));
    }

    dispose() {
        this.toons.forEach(material => material.dispose());
        this.glows.forEach(material => material.dispose());
        this.glass.dispose();
        this.product.dispose();
        this.extra.forEach(material => material.dispose());
        this.gradient.dispose();
    }
}
