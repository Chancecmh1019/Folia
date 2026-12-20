// dev/sources/sourceDeps.d.ts
// `@folia/source-deps` 的型別：建置給音源模組的 main 入口與 worker 的虛擬模組（bundle.mjs 的 SOURCE_DEPS），
// 只在聲明瞭 asar 依賴的音源裡有。

/** 綁在本模組 deps 歸檔上的 require：`depsRequire.resolve('<包>/<檔案>')` 是那個檔案在歸檔裡的路徑。 */
export declare const depsRequire: NodeJS.Require;
