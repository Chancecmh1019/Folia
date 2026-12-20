// sources/lxmusic/main/sandbox/constants.ts
// 沙箱頁面和 main 入口兩邊都要認的兩個地址。單獨一個檔案，main 入口引它時不把頁面裡的執行環境也打進去。

/** 頁面的地址；分割槽的 http(s) 全由 main 入口本地應答，這個主機名不會被解析。 */
export const SANDBOX_ORIGIN = 'https://lx-sandbox.invalid';
/** `lx.request` 發往的地址：main 入口接住，交給受控出口。 */
export const REQUEST_PATH = '/__lx/request';
