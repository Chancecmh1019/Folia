import type { ComponentType } from 'react';
import type { PonderSurfaceKind } from '../../../types/ponder';
import type { PonderSurfaceStateRegistrar } from './PonderSurfaceStateLayer';

// src/components/ponder/surfaces/surfaceDeclarations.ts
// 一張合成介面怎麼報上自己的名字。
//
// 每個 *.surface.tsx 預設匯出一張「kind → 畫它的元件」的表，PonderSurfaceContents 用 glob 收齊。
// 新增一種 kind：在 types/ponder.ts 的 PonderSurfaceKind 裡登記名字，再寫它的 *.surface.tsx
// （或者加進畫同一屏的那個檔案）。它的尺寸放在旁邊的 *.geometry.ts 裡，教程從那裡引用 ——
// 尺寸不和元件寫在同一個檔案：教程檔案隨登入檔在啟動時載入，不能把元件一起拖進來。

export type PonderSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

export type PonderSurfaceDeclarations = Partial<Record<PonderSurfaceKind, ComponentType<PonderSurfaceProps>>>;
