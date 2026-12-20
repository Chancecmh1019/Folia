import comments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
// dev/dedicatus/lint/plugins.mjs
// 從隔離的 lint 環境（本目錄的 node_modules）取出 ESLint 外掛，交給儲存庫根目錄的 eslint.config.mjs。
// 根目錄沒有裝 ESLint：從這裡 import，Node 才會在本目錄的 node_modules 裡解析，typescript-eslint 也就用上這裡釘的 TypeScript 6.0。

export { comments, globals, js, reactHooks, stylistic, tseslint };
