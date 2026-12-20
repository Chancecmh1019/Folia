// Shared progressive-grid state helpers for GridView and ArtistGridView.

export const deriveProgressiveLoadingState = (
    itemCount: number,
    initialSourcesLoading: boolean,
    backgroundSourceLoading: boolean
) => ({
    initialLoading: itemCount === 0 && initialSourcesLoading,
    backgroundLoading: itemCount > 0 && (initialSourcesLoading || backgroundSourceLoading),
});

// 分頁去重屬於集合資料本身，搬到了 library/core/collection/collectionPaging；呼叫方直接引用 core 的實現。
