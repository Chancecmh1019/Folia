import { useEffect } from 'react';

// src/components/remote/useRemoteCoverArt.ts
// 遙控視窗的封面預讀：提前把佇列鄰居的封面解碼進瀏覽器快取，
// 真正切歌時封面（以及用同一張圖做的卡片底色）同幀到位，過渡不會先空一拍再補圖。

type UseRemoteCoverArtParams = {
    prevTrackCoverUrl: string | null;
    nextTrackCoverUrl: string | null;
};

export const useRemoteCoverArt = ({ prevTrackCoverUrl, nextTrackCoverUrl }: UseRemoteCoverArtParams): void => {
    useEffect(() => {
        [nextTrackCoverUrl, prevTrackCoverUrl].forEach(url => {
            if (url) {
                const warmup = new Image();
                warmup.src = url;
            }
        });
    }, [nextTrackCoverUrl, prevTrackCoverUrl]);
};
