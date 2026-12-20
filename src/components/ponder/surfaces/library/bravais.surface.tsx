import PonderBravaisHomeSeamSurface from '../PonderBravaisHomeSeamSurface';
import PonderBravaisStripSurface from '../PonderBravaisStripSurface';
import PonderBravaisWallSurface from '../PonderBravaisWallSurface';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/library/bravais.surface.tsx
// bravais 資料庫的三張合成介面報上名字：牆（bravais-wall），首頁那道窄縫與集合 / 歌手頁的完整資訊條
// （bravais-seam-home / bravais-seam-strip）。畫它們的檔案和幾何表還在 surfaces/ 根上
// （PonderBravais*.tsx、ponderBravais*Geometry.ts），測試按那個路徑引用幾何表。

export default {
    'bravais-wall': PonderBravaisWallSurface,
    'bravais-seam-home': PonderBravaisHomeSeamSurface,
    'bravais-seam-strip': PonderBravaisStripSurface,
} satisfies PonderSurfaceDeclarations;
