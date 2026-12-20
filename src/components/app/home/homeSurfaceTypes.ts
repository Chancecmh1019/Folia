import type { LibraryHomeData, LibraryHomeLocalMusicState } from '../../../library/core/home/home.contract';

// src/components/app/home/homeSurfaceTypes.ts
// 首頁模型的形狀。R3 起定義在 Library Core 的首頁契約（library/core/home/home.contract），任何一套 suite 的首頁
// surface 都按它接收；這裡保留應用側一直在用的名字。

export type HomeLocalMusicState = LibraryHomeLocalMusicState;

export type HomeSurfaceProps = LibraryHomeData;
