// dev/mcp/ts-code-map/libraryLayers.mjs
// src/library/core 按功能分資料夾（account/、collection/、home/……），每個檔案屬於哪一層由檔名說：
// - `*.contract.ts`：契約，只有型別與介面（引用別的契約與 src/types）；
// - `*.service.ts`：資源與動作層，持有狀態、調 omni 或別的 service；
// - `use*Store.ts`：狀態（zustand store）；
// - 其餘 `use*.ts(x)`：React 繫結（hook，和 React 自己「use 開頭是 hook」的約定一致）；
// - 其它檔案：純變換（model），是葉子。
// 沒寫字尾的檔案按 model 查：它要是去調 service、讀狀態，分層檢查當場失敗，改名或挪走就好，不會悄悄放過。
// test/unit/library/layerBoundaries.test.ts 與 dev/dedicatus/rules.mjs 的 BOUNDARY_RULES 都用這裡的判斷。

export const LIBRARY_CORE = 'src/library/core/';

/** @typedef {'contract' | 'service' | 'state' | 'binding' | 'model'} LibraryLayer */

/**
 * core 裡一個檔案的層（儲存庫內路徑，帶不帶副檔名都行）；不在 core 裡是 null。
 * @param {string} file
 * @returns {LibraryLayer | null}
 */
export const libraryLayerOf = (file) => {
    if (!file.startsWith(LIBRARY_CORE)) return null;
    const name = file.slice(file.lastIndexOf('/') + 1).replace(/\.tsx?$/, '');
    if (name.endsWith('.contract')) return 'contract';
    if (name.endsWith('.service')) return 'service';
    if (/^use[A-Z]\w*Store$/.test(name)) return 'state';
    if (/^use[A-Z]/.test(name)) return 'binding';
    return 'model';
};
