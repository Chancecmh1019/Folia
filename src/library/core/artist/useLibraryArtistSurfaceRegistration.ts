import { useEffect, useRef } from 'react';
import type { LibraryArtistSurfaceHandle, LibraryArtistSurfaceState } from './artist.contract';
import { registerLibraryArtistSurface } from './useLibraryArtistSurfaceStore';

// src/library/core/artist/useLibraryArtistSurfaceRegistration.ts
// 把螢幕上的歌手頁交給命令面板，做法與 useLibraryDirectorySurfaceRegistration 相同：只在可互動時註冊；
// 面板拿到的控制程式碼經 latest-ref 讀最近一次渲染的狀態與動作，不讀註冊那一刻的閉包。

export const useLibraryArtistSurfaceRegistration = ({
    isInteractive,
    getState,
    run,
}: {
    /** 只有使用者正看著的那個歌手頁釋出動作。 */
    isInteractive: boolean;
    getState: () => LibraryArtistSurfaceState;
    run: LibraryArtistSurfaceHandle['run'];
}) => {
    // 渲染時賦值而不是在 effect 裡：effect 之前的窗口裡面板會讀到上一次渲染的狀態、調到上一次渲染的動作。
    const latestRef = useRef({ getState, run });
    latestRef.current = { getState, run };

    useEffect(() => {
        if (!isInteractive) return;
        return registerLibraryArtistSurface({
            getState: () => latestRef.current.getState(),
            run: action => latestRef.current.run(action),
        });
    }, [isInteractive]);
};
