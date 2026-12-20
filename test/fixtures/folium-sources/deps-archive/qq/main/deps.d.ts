// test/fixtures/folium-sources/deps-archive/qq/main/deps.d.ts
// 樣例只用到上游包匯出的 server；包自帶的型別在樣例的 tsconfig 下讀不到這個成員，這裡寫最小的形狀。

declare module '@yakult-green-tea/qq-music-api' {
    export const server: {
        listening: boolean;
        once(event: string, listener: (...args: unknown[]) => void): unknown;
        close(): unknown;
    } | undefined;
}
