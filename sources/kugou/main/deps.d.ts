// sources/kugou/main/deps.d.ts
// KuGouMusicApi 不帶型別：它匯出的是一張「模組檔名 → 函式」的表。

declare module 'kugoumusicapi' {
    const api: Record<string, unknown>;
    export default api;
}
