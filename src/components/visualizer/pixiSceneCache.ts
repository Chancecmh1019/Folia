// Copyright (c) 2026 chthollyphile
// src/components/visualizer/pixiSceneCache.ts
// 段落場景快取（sonnet、tempera、lumiere 共用）：按段落下標快取當前段 ±1 的場景，換歌時整批換下（retire），
// 換下的場景由呼叫方在空閒幀一幀銷燬一個。快取只管存取與銷燬；哪一幀建什麼、按什麼優先順序預建鄰段，
// 仍由各執行時自己的 renderFrame 決定。

export interface PixiSceneCacheHooks<TScene> {
    /** 當前歌的段落數，ensure 越界時不建。 */
    count: () => number;
    /** 按當前歌建一個段落場景並掛到場景層上。 */
    build: (index: number) => TScene;
    /** 銷燬一個場景（含從場景層摘下）。 */
    destroy: (scene: TScene) => void;
    /** 只從場景層摘下、暫不銷燬；retireAll 用。 */
    detach?: (scene: TScene) => void;
}

export class PixiSceneCache<TScene> {
    private readonly scenes = new Map<number, TScene>();
    /**
     * Scenes the song handover replaced, waiting to be freed. Destroying a scene walks every
     * shot and every glyph's Text, and doing that for the whole cache on the frame the swap
     * lands is exactly the stall the wipe was supposed to hide. They are dropped one per frame
     * once the sweep is over instead.
     *
     * 換歌時換下來的場景，之後一幀銷燬一個，免得交接那一幀卡住。
     */
    private readonly retired: TScene[] = [];

    constructor(private readonly hooks: PixiSceneCacheHooks<TScene>) { }

    get size() {
        return this.scenes.size;
    }

    /** 還有等著銷燬的換下場景。 */
    get hasRetired() {
        return this.retired.length > 0;
    }

    has(index: number) {
        return this.scenes.has(index);
    }

    get(index: number) {
        return this.scenes.get(index);
    }

    forEach(callback: (scene: TScene, index: number) => void) {
        this.scenes.forEach(callback);
    }

    /** 取快取裡的場景，沒有就建；越界返回 null。 */
    ensure(index: number) {
        if (index < 0 || index >= this.hooks.count()) return null;
        const cached = this.scenes.get(index);
        if (cached) return cached;
        const scene = this.hooks.build(index);
        this.scenes.set(index, scene);
        return scene;
    }

    /** 收下一個在快取外建好的場景（換歌交接的 staged）。 */
    adopt(index: number, scene: TScene) {
        this.scenes.set(index, scene);
    }

    /** 銷燬離 index 超過一段、且不在 keep 裡的場景。 */
    prune(index: number, keep?: ReadonlySet<number>) {
        this.scenes.forEach((scene, sceneIndex) => {
            if (Math.abs(sceneIndex - index) <= 1 || keep?.has(sceneIndex)) return;
            this.hooks.destroy(scene);
            this.scenes.delete(sceneIndex);
        });
    }

    /** 立即銷燬全部快取場景（不含已換下的）。 */
    clear() {
        this.scenes.forEach(scene => this.hooks.destroy(scene));
        this.scenes.clear();
    }

    /** 整批換下：摘離場景層但不銷燬，留給 drainRetired 一幀一個地釋放。 */
    retireAll() {
        this.scenes.forEach(scene => {
            this.hooks.detach?.(scene);
            this.retired.push(scene);
        });
        this.scenes.clear();
    }

    /**
     * 銷燬一個換下的場景；沒有可銷燬的返回 false。
     *
     * Frees one retired scene. Called on frames that are not doing anything else expensive.
     */
    drainRetired() {
        const scene = this.retired.shift();
        if (scene === undefined) return false;
        // Already detached by retireScenes; destroyScene's removeChild is a no-op here.
        this.hooks.destroy(scene);
        return true;
    }

    /** 執行時銷燬：快取與換下的場景全部釋放。 */
    destroyAll() {
        this.clear();
        this.retired.forEach(scene => this.hooks.destroy(scene));
        this.retired.length = 0;
    }
}
