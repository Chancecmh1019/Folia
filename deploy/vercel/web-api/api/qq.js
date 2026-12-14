// Vercel detects the runtime on this entry point; the provider stays shared.
export const config = { runtime: 'edge' };
export { default } from '../../../../api/qq.js';
