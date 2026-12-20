import { omni } from '../../../../services/onlineMusic/omni';
import { getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import type { OnlineHomeFeedDeps } from './onlineHomeFeeds.service';

// src/library/core/home/online/onlineHomeFeedDeps.service.ts
// 線上首頁資源的預設裝配：上游都經 omni（按當前 provider 呼叫，provider 切換後它自己也會拒絕舊應答），
// 封面按 provider 解析。單測直接給 createFavoriteAlbumsFeed / createRadioFeed 注入假 deps，不經過這裡。

export const onlineHomeFeedDeps: OnlineHomeFeedDeps = {
    getUserAlbums: (userId, page) => omni.getUserAlbums(userId, page),
    getHomeFeed: limit => omni.getHomeFeed(limit),
    songCoverUrl: (song, providerId) => getSongCoverUrl(song, providerId),
    supportsDailySongs: providerId => omni.supportsDailySongs(providerId),
};
