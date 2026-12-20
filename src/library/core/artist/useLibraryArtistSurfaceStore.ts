import { create } from 'zustand';
import type { LibraryArtistSurfaceHandle } from './artist.contract';

// src/library/core/artist/useLibraryArtistSurfaceStore.ts
// 命令面板此刻能操作的歌手頁（P4.2）。與集合的 grid surface、首頁的 directory surface 分開：歌手頁的動作是
// 熱門歌曲的播放 / 入隊、重新載入、續專輯分頁與編輯本地歌手，各自判斷，互不摻和。
// 只有正在互動的那個歌手頁註冊；舊例項晚一步解除安裝時不會登出已經接手的新例項（換 suite、巢狀開啟都會發生）。

type LibraryArtistSurfaceState = {
    artistSurface: LibraryArtistSurfaceHandle | null;
    /** 返回登出函式。註冊會頂替之前的持有者。 */
    registerArtistSurface: (handle: LibraryArtistSurfaceHandle) => () => void;
};

export const useLibraryArtistSurfaceStore = create<LibraryArtistSurfaceState>((set, get) => ({
    artistSurface: null,
    registerArtistSurface: (handle) => {
        set({ artistSurface: handle });
        return () => {
            if (get().artistSurface === handle) {
                set({ artistSurface: null });
            }
        };
    },
}));

/** 註冊歌手頁 surface（動作，不需要訂閱）。 */
export const registerLibraryArtistSurface: LibraryArtistSurfaceState['registerArtistSurface'] = (handle) => (
    useLibraryArtistSurfaceStore.getState().registerArtistSurface(handle)
);
