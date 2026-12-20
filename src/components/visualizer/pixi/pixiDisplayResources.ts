// src/components/visualizer/pixi/pixiDisplayResources.ts
// Releases renderer-owned data without discarding display trees that must remain seekable.
export interface PixiDisplayNode {
    children?: PixiDisplayNode[];
    visible?: boolean;
    /** Graphics 的 GraphicsContext：大號（不走合批）的 context 各自持有 batcher 與頂點 / 索引緩衝。 */
    context?: { unload?: () => void };
    unload?: () => void;
    destroy?: () => void;
}

export const unloadPixiDisplayTree = (root: PixiDisplayNode) => {
    const stack = [...(root.children ?? [])];
    while (stack.length > 0) {
        const node = stack.pop()!;
        if (node.children?.length) stack.push(...node.children);
        // Graphics.unload() 只放檢視自己的批資料，緩衝掛在 context 上，要單獨 unload；再畫到它時 Pixi 自動重建、重傳。
        // 共享的 context 也只是被迫重傳一次，不會畫錯。
        node.context?.unload?.();
        node.unload?.();
    }
};

/** Unloads descendants exactly once when a retained Pixi tree leaves the visible set. */
export const setPixiDisplayTreeVisibility = (root: PixiDisplayNode, visible: boolean) => {
    const wasVisible = root.visible !== false;
    root.visible = visible;
    if (wasVisible && !visible) unloadPixiDisplayTree(root);
};

/**
 * 銷燬整棵顯示樹，Graphics 自建的 GraphicsContext 一併銷燬，構造時傳進來的共享 context 不動。
 * 不能用 destroy({ children: true })：Container 會把這份選項原樣傳給子節點，而 Pixi 8 的 Graphics.destroy
 * 只要收到選項物件、卻沒寫 context: true，就不銷燬自建的 context，它的 GPU 批資料要等 Pixi 的 GC 空閒 60 秒才收；
 * 寫 context: true 又會把共享的 context 一起銷燬。所以逐個節點不帶引數 destroy()——Graphics 只在這時按歸屬銷燬
 * 自建的 context；其餘節點不帶引數與 { children: true } 一樣，都不動紋理。
 */
export const destroyPixiDisplayTree = (root: PixiDisplayNode) => {
    // 先序收集再倒著銷燬：子節點總在父節點之前，父節點 destroy() 時已經沒有子節點要處理。
    const order: PixiDisplayNode[] = [];
    const stack = [root];
    while (stack.length > 0) {
        const node = stack.pop()!;
        order.push(node);
        if (node.children?.length) stack.push(...node.children);
    }
    for (let index = order.length - 1; index >= 0; index -= 1) order[index]!.destroy?.();
};

// removeChildren() only detaches nodes; explicitly unload and destroy detached subtrees.
export const destroyPixiContainerChildren = (container: PixiDisplayNode & {
    removeChildren: () => PixiDisplayNode[];
}) => {
    container.removeChildren().forEach(destroyPixiDisplayTree);
};
