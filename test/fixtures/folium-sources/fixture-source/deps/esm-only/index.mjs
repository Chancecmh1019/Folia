// 夾具：只有 ESM 的依賴，進 vendor.mjs。有預設匯出也有具名匯出。
export const greet = (name) => `vendor:${name}`;
export default { kind: 'esm-only' };
