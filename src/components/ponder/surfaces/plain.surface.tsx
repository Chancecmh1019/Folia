import type { PonderSurfaceDeclarations } from './surfaceDeclarations';

// src/components/ponder/surfaces/plain.surface.tsx
// 只有面板外框、裡面什麼都不畫的那一種。模組的面板預設用它。

export default {
    plain: () => null,
} satisfies PonderSurfaceDeclarations;
