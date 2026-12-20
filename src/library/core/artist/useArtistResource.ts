import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryArtistLocalLibrary, LibraryArtistResource } from './artist.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import { createArtistResource } from './artistResource.service';
import { createArtistResourceDeps } from './artistResourceDeps.service';
import { artistResourceRegistry } from './artistResourceRegistry.service';

// src/library/core/artist/useArtistResource.ts
// 宿主用：為當前開啟的歌手頁拿到歌手資源並持有它（與 useCollectionResource 同一套做法）。渲染期只 peek / 建立
// 物件，effect 裡 retain 與 ensure；宿主自己不訂閱快照（專輯分頁到達不會讓首頁這棵大樹重渲染），suite 經
// useArtistResourceState 訂閱。本地歌手的 catalog 與歌曲每次變化都交給資源（資源按引用去重、同步重算）。

type UseArtistResourceParams = {
    /** 資源的身份（宿主用導航棧裡那一層的 collectionKey；本地描述的 id 會在 catalog 就緒後被改寫，不能拿它算）。 */
    key: string | null;
    /** 當前的歌手描述（非歌手時傳 null）。 */
    descriptor: LibraryCollectionDescriptor | null;
    local: LibraryArtistLocalLibrary;
};

export const useArtistResource = ({ key, descriptor, local }: UseArtistResourceParams): LibraryArtistResource | null => {
    const { t } = useTranslation();
    // 資源被 registry 回收時（例如長時間只 peek 未 retain），換一代重新拿。
    const [peekEpoch, setPeekEpoch] = useState(0);
    const active = Boolean(key && descriptor);

    const resource = useMemo(() => {
        if (!key || !descriptor) return null;
        return artistResourceRegistry.peekOrCreate(key, descriptor, () => (
            createArtistResource(key, descriptor, createArtistResourceDeps(t))
        ));
        // descriptor / t 不進依賴：同一個 key 下的描述變化由 ensure 處理；翻譯函式在呼叫時讀當前語言。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, active, peekEpoch]);

    useEffect(() => {
        if (!resource) return;
        const release = artistResourceRegistry.retain(resource);
        if (!release) {
            setPeekEpoch(epoch => epoch + 1);
            return;
        }
        return release;
    }, [resource]);

    useEffect(() => {
        if (resource && descriptor) resource.ensure(descriptor, local);
    }, [descriptor, local, resource]);

    return resource;
};
